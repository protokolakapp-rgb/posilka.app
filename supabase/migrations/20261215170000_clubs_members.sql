-- Účty posiloven, fáze 4 (15. 12. 2026, `docs/ucty-posiloven.md`): členové, permanentky a vstup přes QR.
-- Členství vzniká jen se souhlasem člena: kódem / QR posilovny (hned) nebo žádostí, kterou tým schválí.
-- Posilovna vidí u člena jen jméno, přezdívku, fotku/postavu, permanentky a návštěvy – nikdy tréninky, váhu ani jídlo.
-- Permanentky zapisuje personál (placení je na recepci, aplikace nic neprodává). Vstup: personál naskenuje členskou kartu
-- (QR s tokenem členství) nebo zapíše člena ručně; časová permanentka se jen ověří, vstupová odečte jeden vstup.
-- Ukončené členství posilovna nevidí; data se smažou po roce (pg_cron), při návratu do té doby se obnoví.

alter table public.gym_profiles add column if not exists join_code text unique check (join_code is null or join_code ~ '^[A-Z2-9]{8}$');

create table if not exists public.gym_members (
  gym_id      uuid not null references public.gyms (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  status      text not null check (status in ('pending', 'active', 'ended')),
  token       text not null unique default replace(gen_random_uuid()::text, '-', ''),
  consent_at  timestamptz not null default now(),
  joined_at   timestamptz,
  ended_at    timestamptz,
  created_at  timestamptz not null default now(),
  primary key (gym_id, user_id)
);
create index if not exists gym_members_user_fk_idx on public.gym_members (user_id);
create index if not exists gym_members_gym_status_idx on public.gym_members (gym_id, status);

create table if not exists public.gym_passes (
  id             uuid primary key default gen_random_uuid(),
  gym_id         uuid not null references public.gyms (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  kind           text not null check (kind in ('entries', 'time')),
  title          text not null check (char_length(title) between 2 and 60),
  entries_total  int check (entries_total is null or entries_total between 1 and 500),
  entries_left   int check (entries_left is null or entries_left >= 0),
  valid_from     date not null default current_date,
  valid_until    date,
  note           text check (note is null or char_length(note) <= 200),
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  cancelled_at   timestamptz,
  check ((kind = 'entries' and entries_total is not null and entries_left is not null)
      or (kind = 'time' and valid_until is not null))
);
create index if not exists gym_passes_member_idx on public.gym_passes (gym_id, user_id);
create index if not exists gym_passes_user_fk_idx on public.gym_passes (user_id);
create index if not exists gym_passes_created_by_fk_idx on public.gym_passes (created_by);

create table if not exists public.gym_checkins (
  id         uuid primary key default gen_random_uuid(),
  gym_id     uuid not null references public.gyms (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  pass_id    uuid references public.gym_passes (id) on delete set null,
  at         timestamptz not null default now(),
  by_user    uuid references public.profiles (id) on delete set null
);
create index if not exists gym_checkins_gym_at_idx on public.gym_checkins (gym_id, at desc);
create index if not exists gym_checkins_user_idx on public.gym_checkins (user_id, at desc);
create index if not exists gym_checkins_pass_fk_idx on public.gym_checkins (pass_id);
create index if not exists gym_checkins_by_fk_idx on public.gym_checkins (by_user);

alter table public.gym_members enable row level security;
alter table public.gym_passes enable row level security;
alter table public.gym_checkins enable row level security;
revoke all on public.gym_members, public.gym_passes, public.gym_checkins from anon, authenticated;

-- ---------- pomocné ----------
create or replace function public._new_join_code()
returns text language plpgsql volatile set search_path = public as $$
declare c text;
begin
  loop
    c := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 8));
    exit when not exists (select 1 from public.gym_profiles where join_code = c);
  end loop;
  return c;
end $$;

-- Platné permanentky člena (časová v platnosti, vstupová se zbylými vstupy)
create or replace function public._passes_json(p_gym uuid, p_user uuid, p_all boolean default false)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'kind', x.kind, 'title', x.title, 'entries_total', x.entries_total, 'entries_left', x.entries_left,
           'valid_from', x.valid_from, 'valid_until', x.valid_until, 'note', x.note, 'created_at', x.created_at,
           'active', x.cancelled_at is null and x.valid_from <= public._today()
                     and (x.valid_until is null or x.valid_until >= public._today())
                     and (x.kind = 'time' or x.entries_left > 0),
           'cancelled', x.cancelled_at is not null)
         order by x.created_at desc), '[]'::jsonb)
    from public.gym_passes x
   where x.gym_id = p_gym and x.user_id = p_user
     and (p_all or (x.cancelled_at is null and (x.valid_until is null or x.valid_until >= public._today() - 30)));
$$;

create or replace function public._member_row(p_gym uuid, m public.gym_members)
returns jsonb language sql stable security definer set search_path = public as $$
  select public._person_mini(p) || jsonb_build_object(
    'status', m.status, 'joined_at', m.joined_at, 'created_at', m.created_at,
    'last_visit', (select max(c.at) from public.gym_checkins c where c.gym_id = p_gym and c.user_id = m.user_id),
    'passes', public._passes_json(p_gym, m.user_id))
  from public.profiles p where p.id = m.user_id;
$$;

revoke execute on function public._new_join_code(), public._passes_json(uuid, uuid, boolean), public._member_row(uuid, public.gym_members)
  from public, anon, authenticated;

-- ---------- člen ----------
-- Moje členství v posilovně: stav, token pro členskou kartu (jen aktivní), permanentky, posledních 10 návštěv
create or replace function public.gym_membership(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  m public.gym_members;
begin
  if not public.module_on('clubs', me) or not public._gym_verified(p_gym) then return null; end if;
  select * into m from public.gym_members where gym_id = p_gym and user_id = me and status <> 'ended';
  if not found then return jsonb_build_object('status', null); end if;
  return jsonb_build_object(
    'status', m.status, 'joined_at', m.joined_at,
    'token', case when m.status = 'active' then m.token end,
    'passes', public._passes_json(p_gym, me, true),
    'visits', coalesce((select jsonb_agg(jsonb_build_object('at', c.at, 'pass', x.title) order by c.at desc)
                          from (select * from public.gym_checkins where gym_id = p_gym and user_id = me order by at desc limit 10) c
                          left join public.gym_passes x on x.id = c.pass_id), '[]'::jsonb));
end $$;

create or replace function public.my_memberships()
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) or not public.module_on('social', me) then return; end if;
  return query
    select jsonb_build_object('gym', jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area)),
             'status', m.status, 'passes', public._passes_json(g.id, me))
      from public.gym_members m join public.gyms g on g.id = m.gym_id
     where m.user_id = me and m.status in ('pending', 'active') and public._gym_verified(g.id)
     order by g.name;
end $$;

create or replace function public._member_start(p_gym uuid, p_user uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.gym_members (gym_id, user_id, status, consent_at, joined_at)
  values (p_gym, p_user, p_status, now(), case when p_status = 'active' then now() end)
  on conflict (gym_id, user_id) do update
    set status = case when gym_members.status = 'active' then 'active' else excluded.status end,
        consent_at = now(), ended_at = null,
        joined_at = coalesce(gym_members.joined_at, excluded.joined_at);
end $$;
revoke execute on function public._member_start(uuid, uuid, text) from public, anon, authenticated;

-- Žádost o členství (tým ji schválí). Volání = souhlas se sdílením (aplikace ho před tím ukáže).
create or replace function public.gym_member_request(p_gym uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  r record;
  gname text;
begin
  if not public._gym_verified(p_gym) then raise exception 'Členství má jen ověřená posilovna.'; end if;
  if exists (select 1 from public.gym_members where gym_id = p_gym and user_id = me and status = 'active') then return 'active'; end if;
  if (select count(*) from public.gym_members where user_id = me and status = 'pending') >= 5 then
    raise exception 'Čekat může nejvýš 5 žádostí o členství.';
  end if;
  perform public._member_start(p_gym, me, 'pending');
  select name into gname from public.gyms where id = p_gym;
  for r in select s.user_id, coalesce(p.lang, 'cs') as lang from public.gym_staff s join public.profiles p on p.id = s.user_id
            where s.gym_id = p_gym and s.role in ('owner', 'manager') loop
    perform public._notify(r.user_id, 'clubs',
      public._l(r.lang, 'Nová žádost o členství', 'New membership request', 'Новий запит на членство', 'Новый запрос на членство'),
      gname || ': ' || (select name from public.profiles where id = me), '/gym-manage/' || p_gym || '?tab=clenove');
  end loop;
  return 'pending';
end $$;

-- Kód nebo QR posilovny → členem hned
create or replace function public.gym_member_join_code(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  gid uuid;
begin
  select gym_id into gid from public.gym_profiles where join_code = upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g')) and verified_at is not null;
  if gid is null then raise exception 'Kód posilovny nesedí.'; end if;
  perform public._member_start(gid, me, 'active');
  return gid;
end $$;

create or replace function public.gym_member_leave(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.gym_members set status = 'ended', ended_at = now() where gym_id = p_gym and user_id = auth.uid() and status <> 'ended';
  if not found then raise exception 'Členství nenalezeno.'; end if;
end $$;

-- ---------- tým posilovny ----------
create or replace function public._require_staff(p_gym uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._gym_role(p_gym, me) is null then raise exception 'Členy vidí jen tým posilovny.'; end if;
  return me;
end $$;
revoke execute on function public._require_staff(uuid) from public, anon, authenticated;

create or replace function public.gym_members_list(p_gym uuid, p_q text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  q text := lower(public._clean_opt(p_q, 40));
begin
  return jsonb_build_object(
    'members', coalesce((select jsonb_agg(public._member_row(p_gym, m) order by p.name)
                           from public.gym_members m join public.profiles p on p.id = m.user_id
                          where m.gym_id = p_gym and m.status = 'active'
                            and (q is null or lower(p.name) like '%' || q || '%' or lower(coalesce(p.nick, '')) like '%' || q || '%')), '[]'::jsonb),
    'pending', coalesce((select jsonb_agg(public._member_row(p_gym, m) order by m.created_at)
                           from public.gym_members m where m.gym_id = p_gym and m.status = 'pending'), '[]'::jsonb),
    'count', (select count(*) from public.gym_members where gym_id = p_gym and status = 'active'),
    'today', (select count(*) from public.gym_checkins c where c.gym_id = p_gym and (c.at at time zone 'Europe/Prague')::date = public._today()),
    'join_code', case when public._gym_manager(p_gym, me) then (select join_code from public.gym_profiles where gym_id = p_gym) end,
    'can_sell', public._gym_manager(p_gym, me));
end $$;

create or replace function public.gym_member_get(p_gym uuid, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  m public.gym_members;
begin
  select * into m from public.gym_members where gym_id = p_gym and user_id = p_user and status in ('pending', 'active');
  if not found then raise exception 'Člen nenalezen.'; end if;
  return public._member_row(p_gym, m) || jsonb_build_object(
    'passes', public._passes_json(p_gym, p_user, true),
    'visits', coalesce((select jsonb_agg(jsonb_build_object('at', c.at, 'pass', x.title) order by c.at desc)
                          from (select * from public.gym_checkins where gym_id = p_gym and user_id = p_user order by at desc limit 30) c
                          left join public.gym_passes x on x.id = c.pass_id), '[]'::jsonb),
    'can_sell', public._gym_manager(p_gym, me));
end $$;

create or replace function public.gym_member_decide(p_gym uuid, p_user uuid, p_ok boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  gname text;
  L text;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Členy přijímá majitel nebo správce.'; end if;
  if p_ok then
    update public.gym_members set status = 'active', joined_at = coalesce(joined_at, now()) where gym_id = p_gym and user_id = p_user and status = 'pending';
  else
    delete from public.gym_members where gym_id = p_gym and user_id = p_user and status = 'pending';
  end if;
  if not found then raise exception 'Žádost nenalezena.'; end if;
  if p_ok then
    select name into gname from public.gyms where id = p_gym;
    select coalesce(lang, 'cs') into L from public.profiles where id = p_user;
    perform public._notify(p_user, 'clubs',
      public._l(L, 'Jsi členem ✓', 'You are a member ✓', 'Ти член ✓', 'Ты участник ✓'),
      public._l(L, gname || ': členskou kartu najdeš v detailu posilovny.', gname || ': your member card is on the gym page.',
                   gname || ': членську картку знайдеш на сторінці залу.', gname || ': членскую карту найдёшь на странице зала.'),
      '/membership/' || p_gym);
  end if;
end $$;

create or replace function public.gym_member_remove(p_gym uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public._gym_manager(p_gym, public._require_clubs()) then raise exception 'Členy spravuje majitel nebo správce.'; end if;
  update public.gym_members set status = 'ended', ended_at = now() where gym_id = p_gym and user_id = p_user and status = 'active';
  if not found then raise exception 'Člen nenalezen.'; end if;
end $$;

-- kód posilovny (pro QR na recepci); p_new = vygenerovat nový (starý přestane platit)
create or replace function public.gym_join_code(p_gym uuid, p_new boolean default false)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public._gym_manager(p_gym, public._require_clubs()) then raise exception 'Kód posilovny spravuje majitel nebo správce.'; end if;
  select join_code into c from public.gym_profiles where gym_id = p_gym;
  if c is null or p_new then
    c := public._new_join_code();
    update public.gym_profiles set join_code = c where gym_id = p_gym;
  end if;
  return c;
end $$;

-- ---------- permanentky ----------
-- p: {kind: 'entries'|'time', title, entries, valid_from, valid_until, note}
create or replace function public.gym_pass_add(p_gym uuid, p_user uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  k text := p ->> 'kind';
  n int;
  id_ uuid;
  L text;
  gname text;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Permanentky zapisuje majitel nebo správce.'; end if;
  if not exists (select 1 from public.gym_members where gym_id = p_gym and user_id = p_user and status = 'active') then
    raise exception 'Člen nenalezen.';
  end if;
  begin
    n := nullif(p ->> 'entries', '')::int;
    insert into public.gym_passes (gym_id, user_id, kind, title, entries_total, entries_left, valid_from, valid_until, note, created_by)
    values (p_gym, p_user, k, public._clean_opt(p ->> 'title', 60),
            case when k = 'entries' then n end, case when k = 'entries' then n end,
            coalesce(nullif(p ->> 'valid_from', '')::date, public._today()), nullif(p ->> 'valid_until', '')::date,
            public._clean_opt(p ->> 'note', 200), me)
    returning id into id_;
  exception when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception 'Zkontroluj permanentku: název, u vstupové počet vstupů 1–500, u časové datum konce.';
  end;
  select name into gname from public.gyms where id = p_gym;
  select coalesce(lang, 'cs') into L from public.profiles where id = p_user;
  perform public._notify(p_user, 'clubs',
    public._l(L, 'Nová permanentka', 'New pass', 'Новий абонемент', 'Новый абонемент'),
    gname || ': ' || public._clean_opt(p ->> 'title', 60), '/membership/' || p_gym);
  return id_;
end $$;

create or replace function public.gym_pass_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.gym_passes x set cancelled_at = now()
   where x.id = p_id and x.cancelled_at is null and public._gym_manager(x.gym_id, auth.uid());
  if not found then raise exception 'Permanentka nenalezena.'; end if;
end $$;

-- ---------- vstup ----------
-- Personál naskenuje členskou kartu (p_token) nebo vybere člena (p_user). Platná časová permanentka má přednost,
-- jinak se odečte vstup z nejstarší vstupové. Bez platné permanentky se vstup zapíše s upozorněním.
create or replace function public.gym_checkin(p_gym uuid, p_token text default null, p_user uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  m public.gym_members;
  x public.gym_passes;
  recent timestamptz;
  L text;
  gname text;
begin
  if p_token is not null then
    select * into m from public.gym_members where token = regexp_replace(p_token, '^posilka://clen/', '');
    if not found or m.gym_id <> p_gym then raise exception 'Tohle není členská karta této posilovny.'; end if;
  else
    select * into m from public.gym_members where gym_id = p_gym and user_id = p_user;
  end if;
  if m.user_id is null or m.status <> 'active' then raise exception 'Člen nenalezen.'; end if;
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
    if x.id is not null then
      update public.gym_passes set entries_left = entries_left - 1 where id = x.id returning * into x;
      if x.entries_left = 1 then
        select name into gname from public.gyms where id = p_gym;
        select coalesce(lang, 'cs') into L from public.profiles where id = m.user_id;
        perform public._notify(m.user_id, 'clubs',
          public._l(L, 'Zbývá poslední vstup', 'One entry left', 'Залишився останній вхід', 'Остался последний вход'),
          gname || ': ' || x.title, '/membership/' || p_gym);
      end if;
    end if;
  end if;
  insert into public.gym_checkins (gym_id, user_id, pass_id, by_user) values (p_gym, m.user_id, x.id, me);
  return public._member_row(p_gym, m) || jsonb_build_object(
    'result', case when x.id is null then 'no_pass' else 'ok' end,
    'pass', case when x.id is not null then jsonb_build_object('title', x.title, 'kind', x.kind, 'entries_left', x.entries_left, 'valid_until', x.valid_until) end);
end $$;

-- Dnešní návštěvy (recepce)
create or replace function public.gym_visits_today(p_gym uuid)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_staff(p_gym);
  return query
    select public._person_mini(p) || jsonb_build_object('at', c.at, 'pass', x.title)
      from public.gym_checkins c join public.profiles p on p.id = c.user_id left join public.gym_passes x on x.id = c.pass_id
     where c.gym_id = p_gym and (c.at at time zone 'Europe/Prague')::date = public._today()
     order by c.at desc limit 200;
end $$;

-- ---------- úklid ----------
create or replace function public.gym_members_purge()
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select gym_id, user_id from public.gym_members where status = 'ended' and ended_at < now() - interval '365 days' loop
    delete from public.gym_checkins where gym_id = r.gym_id and user_id = r.user_id;
    delete from public.gym_passes where gym_id = r.gym_id and user_id = r.user_id;
    delete from public.gym_members where gym_id = r.gym_id and user_id = r.user_id;
  end loop;
end $$;
revoke execute on function public.gym_members_purge() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('posilka-members-purge', '37 4 * * *', 'select public.gym_members_purge()');
exception when others then
  raise notice 'pg_cron není k dispozici – ukončená členství se nebudou mazat (%).', sqlerrm;
end $$;

revoke execute on function public.gym_membership(uuid), public.my_memberships(), public.gym_member_request(uuid), public.gym_member_join_code(text),
  public.gym_member_leave(uuid), public.gym_members_list(uuid, text), public.gym_member_get(uuid, uuid), public.gym_member_decide(uuid, uuid, boolean),
  public.gym_member_remove(uuid, uuid), public.gym_join_code(uuid, boolean), public.gym_pass_add(uuid, uuid, jsonb), public.gym_pass_cancel(uuid),
  public.gym_checkin(uuid, text, uuid), public.gym_visits_today(uuid) from public, anon;
grant execute on function public.gym_membership(uuid), public.my_memberships(), public.gym_member_request(uuid), public.gym_member_join_code(text),
  public.gym_member_leave(uuid), public.gym_members_list(uuid, text), public.gym_member_get(uuid, uuid), public.gym_member_decide(uuid, uuid, boolean),
  public.gym_member_remove(uuid, uuid), public.gym_join_code(uuid, boolean), public.gym_pass_add(uuid, uuid, jsonb), public.gym_pass_cancel(uuid),
  public.gym_checkin(uuid, text, uuid), public.gym_visits_today(uuid) to authenticated;
