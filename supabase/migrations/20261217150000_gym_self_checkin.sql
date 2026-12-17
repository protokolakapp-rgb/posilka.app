-- Samoobslužný vstup (17. 12. 2026, `docs/ucty-posiloven.md`, fáze 18). Nezma: oboje.
-- 1) Kiosk: telefon/tablet u vstupu přihlášený někým z týmu trvale čte členské karty (`gym_kiosk_checkin`).
-- 2) Kód u dveří: tablet ukazuje QR posilka://vstup/<posilovna>/<kód>, kód se mění každých 30 s (z tajemství posilovny);
--    člen ho naskenuje svým telefonem (`gym_self_checkin`). Platí aktuální a předchozí kód (60 s), vyfocený kód odjinud nepomůže.
-- Samoobsluha vstup bez platné permanentky nezapíše – člověk se má zastavit na recepci.

alter table public.gym_profiles add column if not exists self_checkin boolean not null default false;
alter table public.gym_profiles add column if not exists door_secret text not null default md5(random()::text || clock_timestamp()::text);

-- Společné jádro vstupu (recepce, kiosk, samoobsluha). p_need_pass: bez platné permanentky nic nezapisovat.
create or replace function public._checkin_do(p_gym uuid, m public.gym_members, p_by uuid, p_need_pass boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  x public.gym_passes;
  recent timestamptz;
  L text;
  gname text;
begin
  if m.user_id is null or m.status <> 'active' or m.gym_id <> p_gym then raise exception 'Člen nenalezen.'; end if;
  -- dvakrát naskenovaná karta během 10 minut se nepočítá znovu
  select max(at) into recent from public.gym_checkins where gym_id = p_gym and user_id = m.user_id;
  if recent > now() - interval '10 minutes' then
    return public._member_row(p_gym, m) || jsonb_build_object('result', 'again', 'pass', null);
  end if;
  select * into x from public.gym_passes
   where gym_id = p_gym and user_id = m.user_id and cancelled_at is null and kind = 'time'
     and valid_from <= public._today() and valid_until >= public._today()
   order by valid_until desc limit 1;
  if x.id is null then
    select * into x from public.gym_passes
     where gym_id = p_gym and user_id = m.user_id and cancelled_at is null and kind = 'entries' and entries_left > 0
       and valid_from <= public._today() and (valid_until is null or valid_until >= public._today())
     order by coalesce(valid_until, '9999-12-31'), created_at limit 1 for update;
  end if;
  if x.id is null and p_need_pass then
    return public._member_row(p_gym, m) || jsonb_build_object('result', 'no_pass', 'pass', null, 'saved', false);
  end if;
  if x.id is not null and x.kind = 'entries' then
    update public.gym_passes set entries_left = entries_left - 1 where id = x.id returning * into x;
    if x.entries_left = 1 then
      select name into gname from public.gyms where id = p_gym;
      select coalesce(lang, 'cs') into L from public.profiles where id = m.user_id;
      perform public._notify(m.user_id, 'clubs',
        public._l(L, 'Zbývá poslední vstup', 'One entry left', 'Залишився останній вхід', 'Остался последний вход'),
        gname || ': ' || x.title, '/membership/' || p_gym);
    end if;
  end if;
  insert into public.gym_checkins (gym_id, user_id, pass_id, by_user) values (p_gym, m.user_id, x.id, p_by);
  return public._member_row(p_gym, m) || jsonb_build_object(
    'result', case when x.id is null then 'no_pass' else 'ok' end, 'saved', true,
    'pass', case when x.id is not null then jsonb_build_object('title', x.title, 'kind', x.kind, 'entries_left', x.entries_left, 'valid_until', x.valid_until) end);
end $$;
revoke execute on function public._checkin_do(uuid, public.gym_members, uuid, boolean) from public, anon, authenticated;

-- Recepce: jako dřív (vstup bez permanentky se zapíše, recepce to vyřeší)
create or replace function public.gym_checkin(p_gym uuid, p_token text default null, p_user uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  m public.gym_members;
begin
  if p_token is not null then
    select * into m from public.gym_members where token = regexp_replace(p_token, '^posilka://clen/', '');
    if not found or m.gym_id <> p_gym then raise exception 'Tohle není členská karta této posilovny.'; end if;
  else
    select * into m from public.gym_members where gym_id = p_gym and user_id = p_user;
  end if;
  return public._checkin_do(p_gym, m, me, false);
end $$;

-- Kiosk u vstupu (zařízení přihlášené někým z týmu): bez permanentky se nic nezapíše
create or replace function public.gym_kiosk_checkin(p_gym uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  m public.gym_members;
begin
  select * into m from public.gym_members where token = regexp_replace(coalesce(p_token, ''), '^posilka://clen/', '');
  if not found or m.gym_id <> p_gym then raise exception 'Tohle není členská karta této posilovny.'; end if;
  return public._checkin_do(p_gym, m, me, true);
end $$;

-- Kód u dveří: okno 30 s
create or replace function public._door_code(p_secret text, p_at timestamptz)
returns text language sql immutable as $$
  select substr(md5(p_secret || ':' || floor(extract(epoch from p_at) / 30)::bigint), 1, 10);
$$;
revoke execute on function public._door_code(text, timestamptz) from public, anon, authenticated;

-- Tablet u dveří (tým): aktuální kód a za kolik sekund se změní
create or replace function public.gym_door_code(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  pr public.gym_profiles;
begin
  select * into pr from public.gym_profiles where gym_id = p_gym;
  if not coalesce(pr.self_checkin, false) then raise exception 'Samoobslužný vstup kódem je vypnutý.'; end if;
  return jsonb_build_object('code', public._door_code(pr.door_secret, now()),
    'url', 'posilka://vstup/' || p_gym || '/' || public._door_code(pr.door_secret, now()),
    'valid_s', 30 - floor(extract(epoch from now()))::bigint % 30);
end $$;

-- Člen naskenuje kód u dveří
create or replace function public.gym_self_checkin(p_gym uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  pr public.gym_profiles;
  m public.gym_members;
begin
  select * into pr from public.gym_profiles where gym_id = p_gym;
  if not public._gym_verified(p_gym) or not coalesce(pr.self_checkin, false) then raise exception 'Tahle posilovna samoobslužný vstup nemá.'; end if;
  if p_code is null or p_code not in (public._door_code(pr.door_secret, now()), public._door_code(pr.door_secret, now() - interval '30 seconds')) then
    raise exception 'Kód už neplatí. Naskenuj ho znovu u vstupu.';
  end if;
  select * into m from public.gym_members where gym_id = p_gym and user_id = me;
  if not found or m.status <> 'active' then raise exception 'Vstup kódem mají jen členové posilovny.'; end if;
  return public._checkin_do(p_gym, m, me, true);
end $$;

-- Nastavení samoobsluhy (vidí tým, mění majitel a správce); vypnutí + nový kód zneplatní případné kopie
create or replace function public.gym_door_settings(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_staff(p_gym);
begin
  return jsonb_build_object('self_checkin', coalesce((select self_checkin from public.gym_profiles where gym_id = p_gym), false),
    'can_edit', public._gym_manager(p_gym, me),
    'today_self', (select count(*) from public.gym_checkins c join public.gym_members m on m.gym_id = c.gym_id and m.user_id = c.user_id
                    where c.gym_id = p_gym and c.by_user = c.user_id and (c.at at time zone 'Europe/Prague')::date = public._today()));
end $$;

create or replace function public.gym_door_set(p_gym uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Samoobsluhu nastavuje majitel nebo správce posilovny.'; end if;
  update public.gym_profiles set self_checkin = coalesce(p_on, false),
         door_secret = md5(random()::text || clock_timestamp()::text) where gym_id = p_gym;
end $$;

-- Člen: má posilovna vstup kódem? (členská karta ukáže „Naskenuj kód u vstupu“)
create or replace function public.gym_self_checkin_on(p_gym uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select self_checkin from public.gym_profiles where gym_id = p_gym), false) and public._gym_verified(p_gym)
     and auth.uid() is not null;
$$;

revoke execute on function public.gym_kiosk_checkin(uuid, text), public.gym_door_code(uuid), public.gym_self_checkin(uuid, text),
  public.gym_door_settings(uuid), public.gym_door_set(uuid, boolean), public.gym_self_checkin_on(uuid) from public, anon;
grant execute on function public.gym_kiosk_checkin(uuid, text), public.gym_door_code(uuid), public.gym_self_checkin(uuid, text),
  public.gym_door_settings(uuid), public.gym_door_set(uuid, boolean), public.gym_self_checkin_on(uuid) to authenticated;
