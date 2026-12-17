-- Víc poboček (17. 12. 2026, `docs/ucty-posiloven.md` fáze 20). Nezma: majitel propojí pobočky sám; společné jsou
-- permanentka do všech poboček a souhrn / statistiky / export za celou síť. Tým, rozvrh a novinky zůstávají po pobočkách.
--  * `gym_networks` + `gym_profiles.network_id`: síť = ověřené posilovny se stejným majitelem (propojí je ten, kdo je
--    majitelem obou; testovací jen s testovacími). Nejvýš 20 poboček. Odpojit může majitel pobočky; síť s jednou pobočkou zanikne.
--  * `gym_passes.network`: permanentka platí ve všech pobočkách sítě. `_checkin_do` ji použije v kterékoli z nich;
--    kdo s ní přijde do jiné pobočky, stane se i jejím členem (`_network_member`, stejný provozovatel, upozornění).
--  * Statistiky, docházka, měsíční souhrn a export mají `p_network`: celá síť, jen pro toho, kdo spravuje všechny pobočky
--    (`_stats_gyms`). Lidé se v síti počítají jednou (noví = první členství v síti, odešlí = už nikde aktivní).

create table if not exists public.gym_networks (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 60),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists gym_networks_created_by_fk_idx on public.gym_networks (created_by);
alter table public.gym_networks enable row level security;
revoke all on public.gym_networks from anon, authenticated;

alter table public.gym_profiles add column if not exists network_id uuid references public.gym_networks (id) on delete set null;
create index if not exists gym_profiles_network_idx on public.gym_profiles (network_id) where network_id is not null;
alter table public.gym_passes add column if not exists network boolean not null default false;
alter table public.gym_export_links add column if not exists network boolean not null default false;

-- ---------- pomocné ----------
create or replace function public._same_network(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select a = b or exists (select 1 from public.gym_profiles x join public.gym_profiles y on y.network_id = x.network_id
                           where x.gym_id = a and y.gym_id = b and x.network_id is not null);
$$;
-- pobočky sítě (včetně té dané); bez sítě jen ona sama
create or replace function public._network_gyms(p_gym uuid)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce((select array_agg(y.gym_id order by y.gym_id) from public.gym_profiles x
                     join public.gym_profiles y on y.network_id = x.network_id
                    where x.gym_id = p_gym and x.network_id is not null), array[p_gym]);
$$;
-- dá se permanentka z posilovny p_pass_gym použít v posilovně p_gym?
create or replace function public._pass_usable(p_pass_gym uuid, p_network boolean, p_gym uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_pass_gym = p_gym or (p_network and public._same_network(p_pass_gym, p_gym));
$$;
-- posilovny pro statistiky: jedna, nebo celá síť (jen kdo spravuje všechny pobočky)
create or replace function public._stats_gyms(p_gym uuid, p_me uuid, p_network boolean)
returns uuid[] language plpgsql stable security definer set search_path = public as $$
declare gs uuid[];
begin
  if not coalesce(p_network, false) then return array[p_gym]; end if;
  gs := public._network_gyms(p_gym);
  if array_length(gs, 1) < 2 then raise exception 'Posilovna nepatří do sítě poboček.'; end if;
  if exists (select 1 from unnest(gs) g where not public._gym_manager(g, p_me)) then
    raise exception 'Čísla za celou síť vidí jen ten, kdo spravuje všechny pobočky.';
  end if;
  return gs;
end $$;
-- člen pobočky, nebo člen jiné pobočky sítě s permanentkou do všech poboček (pak se stane členem i tady)
create or replace function public._network_member(p_gym uuid, p_user uuid)
returns public.gym_members language plpgsql security definer set search_path = public as $$
declare
  m public.gym_members;
  L text;
begin
  select * into m from public.gym_members where gym_id = p_gym and user_id = p_user;
  if found and m.status = 'active' then return m; end if;
  if exists (select 1 from public.gym_passes x where x.user_id = p_user and x.network and x.gym_id <> p_gym and x.cancelled_at is null
               and public._same_network(x.gym_id, p_gym) and x.valid_from <= public._today()
               and ((x.kind = 'time' and x.valid_until >= public._today())
                 or (x.kind = 'entries' and x.entries_left > 0 and (x.valid_until is null or x.valid_until >= public._today()))))
     and exists (select 1 from public.gym_members o where o.user_id = p_user and o.status = 'active' and o.gym_id <> p_gym
                   and public._same_network(o.gym_id, p_gym)) then
    perform public._member_start(p_gym, p_user, 'active');
    select * into m from public.gym_members where gym_id = p_gym and user_id = p_user;
    select coalesce(lang, 'cs') into L from public.profiles where id = p_user;
    perform public._notify(p_user, 'clubs',
      (select name from public.gyms where id = p_gym) || ': ' || public._l(L, 'jsi členem i této pobočky', 'you are a member of this branch too',
        'ти учасник і цієї філії', 'ты участник и этого филиала'),
      public._l(L, 'Permanentka do všech poboček tu platí. Členství můžeš kdykoli ukončit.',
        'Your all-branches pass works here. You can end the membership any time.',
        'Абонемент на всі філії тут діє. Членство можна будь-коли завершити.',
        'Абонемент на все филиалы здесь действует. Членство можно в любой момент завершить.'),
      '/membership/' || p_gym);
  end if;
  return m;
end $$;
-- karta podle tokenu v pobočce (i karta jiné pobočky sítě)
create or replace function public._member_for_token(p_gym uuid, p_token text)
returns public.gym_members language plpgsql security definer set search_path = public as $$
declare m public.gym_members;
begin
  select * into m from public.gym_members where token = regexp_replace(coalesce(p_token, ''), '^posilka://clen/', '');
  if not found then raise exception 'Tohle není členská karta této posilovny.'; end if;
  if m.gym_id = p_gym then return m; end if;
  if m.status <> 'active' or not public._same_network(m.gym_id, p_gym) then raise exception 'Tohle není členská karta této posilovny.'; end if;
  m := public._network_member(p_gym, m.user_id);
  if m.user_id is null or m.status <> 'active' then raise exception 'Člen jiné pobočky nemá permanentku do všech poboček.'; end if;
  return m;
end $$;
-- odpojení pobočky (majitel, konec testu); síť s jednou pobočkou zanikne
create or replace function public._network_leave(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
declare n uuid;
begin
  select network_id into n from public.gym_profiles where gym_id = p_gym;
  if n is null then return; end if;
  update public.gym_profiles set network_id = null where gym_id = p_gym;
  if (select count(*) from public.gym_profiles where network_id = n) <= 1 then
    update public.gym_profiles set network_id = null where network_id = n;
    delete from public.gym_networks where id = n;
  end if;
end $$;
revoke execute on function public._same_network(uuid, uuid), public._network_gyms(uuid), public._pass_usable(uuid, boolean, uuid),
  public._stats_gyms(uuid, uuid, boolean), public._network_member(uuid, uuid), public._member_for_token(uuid, text),
  public._network_leave(uuid) from public, anon, authenticated;

-- ---------- správa sítě ----------
create or replace function public.gym_network(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  n public.gym_networks;
  owner_ boolean := public._gym_role(p_gym, me) = 'owner';
  t boolean := coalesce((select test from public.gym_profiles where gym_id = p_gym), false);
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Pobočky spravuje majitel nebo správce posilovny.'; end if;
  select w.* into n from public.gym_networks w join public.gym_profiles gp on gp.network_id = w.id where gp.gym_id = p_gym;
  return jsonb_build_object(
    'id', n.id, 'name', n.name,
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area),
                    'test', gp.test, 'manager', public._gym_manager(g.id, me), 'here', g.id = p_gym) order by g.id <> p_gym, g.name)
                  from public.gym_profiles gp join public.gyms g on g.id = gp.gym_id where gp.network_id = n.id), '[]'::jsonb),
    'all_mine', n.id is not null and not exists (select 1 from public.gym_profiles gp where gp.network_id = n.id
                                                   and not public._gym_manager(gp.gym_id, me)),
    'can_edit', owner_,
    'candidates', case when owner_ then coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area),
                        'network', w.name) order by g.name)
                   from public.gym_staff st
                   join public.gym_profiles gp on gp.gym_id = st.gym_id and gp.verified_at is not null and coalesce(gp.test, false) = t
                   join public.gyms g on g.id = st.gym_id
                   left join public.gym_networks w on w.id = gp.network_id
                  where st.user_id = me and st.role = 'owner' and st.gym_id <> p_gym
                    and gp.network_id is distinct from n.id), '[]'::jsonb) end);
end $$;

create or replace function public.gym_network_link(p_gym uuid, p_other uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  a public.gym_profiles;
  b public.gym_profiles;
  n uuid;
begin
  if p_gym = p_other then raise exception 'Vyber jinou posilovnu.'; end if;
  if public._gym_role(p_gym, me) is distinct from 'owner' or public._gym_role(p_other, me) is distinct from 'owner' then
    raise exception 'Pobočky propojí jen ten, kdo je majitelem obou posiloven.';
  end if;
  select * into a from public.gym_profiles where gym_id = p_gym for update;
  select * into b from public.gym_profiles where gym_id = p_other for update;
  if a.verified_at is null or b.verified_at is null or not public._gym_verified(p_gym) or not public._gym_verified(p_other) then
    raise exception 'Propojit jde jen ověřené posilovny.';
  end if;
  if coalesce(a.test, false) <> coalesce(b.test, false) then raise exception 'Testovací posilovnu jde propojit jen s testovací.'; end if;
  if a.network_id is not null and a.network_id = b.network_id then raise exception 'Pobočky už jsou propojené.'; end if;
  if a.network_id is not null and b.network_id is not null then
    raise exception 'Druhá posilovna už patří do jiné sítě. Nejdřív ji z ní odpoj.';
  end if;
  n := coalesce(a.network_id, b.network_id);
  if n is null then
    insert into public.gym_networks (name, created_by) values ((select left(name, 60) from public.gyms where id = p_gym), me) returning id into n;
  elsif (select count(*) from public.gym_profiles where network_id = n) >= 20 then
    raise exception 'Síť má nejvýš 20 poboček.';
  end if;
  update public.gym_profiles set network_id = n where gym_id in (p_gym, p_other);
  return n;
end $$;

create or replace function public.gym_network_leave(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._gym_role(p_gym, me) is distinct from 'owner' then raise exception 'Pobočku ze sítě odpojí její majitel.'; end if;
  perform public._network_leave(p_gym);
end $$;

create or replace function public.gym_network_rename(p_gym uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  v text := public._clean_opt(p_name, 60);
begin
  if public._gym_role(p_gym, me) is distinct from 'owner' then raise exception 'Síť přejmenuje majitel.'; end if;
  if v is null or char_length(v) < 2 then raise exception 'Název sítě má 2–60 znaků.'; end if;
  update public.gym_networks w set name = v from public.gym_profiles gp where gp.gym_id = p_gym and gp.network_id = w.id;
  if not found then raise exception 'Posilovna nepatří do sítě poboček.'; end if;
end $$;

-- veřejně: další pobočky (detail posilovny, členská karta)
create or replace function public.gym_branches(p_gym uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null or not public.module_on('clubs', auth.uid()) then '[]'::jsonb else
    coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area)) order by g.name)
                from public.gym_profiles x join public.gym_profiles y on y.network_id = x.network_id and y.gym_id <> x.gym_id
                join public.gyms g on g.id = y.gym_id
               where x.gym_id = p_gym and x.network_id is not null and public._gym_verified(y.gym_id)), '[]'::jsonb) end;
$$;

revoke execute on function public.gym_network(uuid), public.gym_network_link(uuid, uuid), public.gym_network_leave(uuid),
  public.gym_network_rename(uuid, text), public.gym_branches(uuid) from public, anon;
grant execute on function public.gym_network(uuid), public.gym_network_link(uuid, uuid), public.gym_network_leave(uuid),
  public.gym_network_rename(uuid, text), public.gym_branches(uuid) to authenticated;

-- ---------- permanentky do všech poboček ----------
create or replace function public._passes_json(p_gym uuid, p_user uuid, p_all boolean default false)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'kind', x.kind, 'title', x.title, 'entries_total', x.entries_total, 'entries_left', x.entries_left,
           'valid_from', x.valid_from, 'valid_until', x.valid_until, 'note', x.note, 'created_at', x.created_at,
           'active', x.cancelled_at is null and x.valid_from <= public._today()
                     and (x.valid_until is null or x.valid_until >= public._today())
                     and (x.kind = 'time' or x.entries_left > 0),
           'cancelled', x.cancelled_at is not null,
           'network', x.network and public._same_network(x.gym_id, p_gym) and array_length(public._network_gyms(p_gym), 1) > 1,
           'from_gym', case when x.gym_id <> p_gym then (select name from public.gyms where id = x.gym_id) end)
         order by x.created_at desc), '[]'::jsonb)
    from public.gym_passes x
   where x.user_id = p_user and public._pass_usable(x.gym_id, x.network, p_gym)
     and (p_all or (x.cancelled_at is null and (x.valid_until is null or x.valid_until >= public._today() - 30)));
$$;

create or replace function public.gym_pass_add(p_gym uuid, p_user uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  k text := p ->> 'kind';
  n int;
  id_ uuid;
  L text;
  gname text;
  net boolean := coalesce((p ->> 'network')::boolean, false) and array_length(public._network_gyms(p_gym), 1) > 1;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Permanentky zapisuje majitel nebo správce.'; end if;
  if not exists (select 1 from public.gym_members where gym_id = p_gym and user_id = p_user and status = 'active') then
    raise exception 'Člen nenalezen.';
  end if;
  begin
    n := nullif(p ->> 'entries', '')::int;
    insert into public.gym_passes (gym_id, user_id, kind, title, entries_total, entries_left, valid_from, valid_until, note, created_by, network)
    values (p_gym, p_user, k, public._clean_opt(p ->> 'title', 60),
            case when k = 'entries' then n end, case when k = 'entries' then n end,
            coalesce(nullif(p ->> 'valid_from', '')::date, public._today()), nullif(p ->> 'valid_until', '')::date,
            public._clean_opt(p ->> 'note', 200), me, net)
    returning id into id_;
  exception when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception 'Zkontroluj permanentku: název, u vstupové počet vstupů 1–500, u časové datum konce.';
  end;
  select name into gname from public.gyms where id = p_gym;
  select coalesce(lang, 'cs') into L from public.profiles where id = p_user;
  perform public._notify(p_user, 'clubs',
    public._l(L, 'Nová permanentka', 'New pass', 'Новий абонемент', 'Новый абонемент'),
    gname || ': ' || public._clean_opt(p ->> 'title', 60)
      || case when net then public._l(L, ' · platí ve všech pobočkách', ' · valid in all branches', ' · діє в усіх філіях', ' · действует во всех филиалах') else '' end,
    '/membership/' || p_gym);
  return id_;
end $$;

-- Společné jádro vstupu: permanentka z této pobočky nebo „do všech poboček“ z jiné pobočky sítě
create or replace function public._checkin_do(p_gym uuid, m public.gym_members, p_by uuid, p_need_pass boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  x public.gym_passes;
  recent timestamptz;
  L text;
  gname text;
begin
  if m.user_id is null or m.status <> 'active' or m.gym_id <> p_gym then raise exception 'Člen nenalezen.'; end if;
  select max(at) into recent from public.gym_checkins where gym_id = p_gym and user_id = m.user_id;
  if recent > now() - interval '10 minutes' then
    return public._member_row(p_gym, m) || jsonb_build_object('result', 'again', 'pass', null);
  end if;
  -- nejdřív vlastní pobočky, pak síťová
  select * into x from public.gym_passes
   where user_id = m.user_id and public._pass_usable(gym_id, network, p_gym) and cancelled_at is null and kind = 'time'
     and valid_from <= public._today() and valid_until >= public._today()
   order by gym_id <> p_gym, valid_until desc limit 1;
  if x.id is null then
    select * into x from public.gym_passes
     where user_id = m.user_id and public._pass_usable(gym_id, network, p_gym) and cancelled_at is null and kind = 'entries' and entries_left > 0
       and valid_from <= public._today() and (valid_until is null or valid_until >= public._today())
     order by gym_id <> p_gym, coalesce(valid_until, '9999-12-31'), created_at limit 1 for update;
  end if;
  if x.id is null and p_need_pass then
    return public._member_row(p_gym, m) || jsonb_build_object('result', 'no_pass', 'pass', null, 'saved', false);
  end if;
  if x.id is not null and x.kind = 'entries' then
    update public.gym_passes set entries_left = entries_left - 1 where id = x.id returning * into x;
    if x.entries_left = 1 then
      select name into gname from public.gyms where id = x.gym_id;
      select coalesce(lang, 'cs') into L from public.profiles where id = m.user_id;
      perform public._notify(m.user_id, 'clubs',
        public._l(L, 'Zbývá poslední vstup', 'One entry left', 'Залишився останній вхід', 'Остался последний вход'),
        gname || ': ' || x.title, '/membership/' || p_gym);
    end if;
  end if;
  insert into public.gym_checkins (gym_id, user_id, pass_id, by_user) values (p_gym, m.user_id, x.id, p_by);
  return public._member_row(p_gym, m) || jsonb_build_object(
    'result', case when x.id is null then 'no_pass' else 'ok' end, 'saved', true,
    'pass', case when x.id is not null then jsonb_build_object('title', x.title, 'kind', x.kind, 'entries_left', x.entries_left,
              'valid_until', x.valid_until, 'from_gym', case when x.gym_id <> p_gym then (select name from public.gyms where id = x.gym_id) end) end);
end $$;

create or replace function public.gym_checkin(p_gym uuid, p_token text default null, p_user uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  m public.gym_members;
begin
  if p_token is not null then
    m := public._member_for_token(p_gym, p_token);
  else
    select * into m from public.gym_members where gym_id = p_gym and user_id = p_user;
  end if;
  return public._checkin_do(p_gym, m, me, false);
end $$;

create or replace function public.gym_kiosk_checkin(p_gym uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  m public.gym_members := public._member_for_token(p_gym, p_token);
begin
  return public._checkin_do(p_gym, m, me, true);
end $$;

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
  m := public._network_member(p_gym, me);
  if m.user_id is null or m.status <> 'active' then raise exception 'Vstup kódem mají jen členové posilovny.'; end if;
  return public._checkin_do(p_gym, m, me, true);
end $$;

-- ---------- statistiky za pobočku nebo celou síť ----------
drop function if exists public.gym_stats(uuid, int);
create or replace function public.gym_stats(p_gym uuid, p_days int default 30, p_network boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  gs uuid[] := public._stats_gyms(p_gym, me, p_network);
  mgr boolean := public._gym_manager(p_gym, me);
  d date := public._today();
  n int := case when p_days in (7, 30, 90) then p_days else 30 end;
  since date := d - (n - 1);
  t0 timestamptz := (since::timestamp at time zone 'Europe/Prague');
  p0 timestamptz := ((since - n)::timestamp at time zone 'Europe/Prague');
begin
  if not public._gym_verified(p_gym) then raise exception 'Statistiky má jen ověřená posilovna.'; end if;
  return (
    with v as materialized (
      select c.user_id, c.pass_id, (c.at at time zone 'Europe/Prague') as lt
        from public.gym_checkins c where c.gym_id = any(gs) and c.at >= p0
    ),
    cur as (select * from v where lt >= since::timestamp),
    mem as materialized (select * from public.gym_members where gym_id = any(gs)),
    mu as materialized (
      select user_id, min(joined_at) as j, bool_or(status in ('active', 'pending')) as still, max(ended_at) as e
        from mem group by user_id
    ),
    act as (
      select m.user_id, (select count(*) from v where v.user_id = m.user_id and v.lt >= (d - 29)::timestamp) as visits
        from (select distinct user_id from mem where status = 'active') m
    ),
    ses as materialized (
      select s.id, s.class_id, s.title, s.trainer_id, s.capacity, s.cancelled_at,
             (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked') as booked,
             (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'waitlist') as waitlist
        from public.class_sessions s
       where s.gym_id = any(gs) and s.starts_at >= t0 and s.starts_at < now()
         and (mgr or s.trainer_id = me)
    )
    select jsonb_build_object(
      'days', n,
      'since', since,
      'gym', case when p_network then (select w.name from public.gym_networks w join public.gym_profiles gp on gp.network_id = w.id where gp.gym_id = p_gym)
                   else (select g.name from public.gyms g where g.id = p_gym) end,
      'network', coalesce(p_network, false),
      'branches', array_length(gs, 1),
      'role', public._gym_role(p_gym, me),
      'visits', jsonb_build_object(
        'total', (select count(*) from cur),
        'prev', (select count(*) from v where lt < since::timestamp),
        'people', (select count(distinct user_id) from cur),
        'daily', (select jsonb_agg(jsonb_build_object('day', g::date, 'n',
                      (select count(*) from cur where cur.lt::date = g::date)) order by g)
                    from generate_series(since, d, interval '1 day') g),
        -- kdy je plno: den v týdnu (1 = pondělí) × hodina, jen nenulové buňky
        'heat', coalesce((select jsonb_agg(jsonb_build_object('wd', wd, 'h', h, 'n', c) order by wd, h) from (
                    select extract(isodow from lt)::int wd, extract(hour from lt)::int h, count(*) c
                      from cur group by 1, 2) x), '[]'::jsonb),
        'by_hour', (select jsonb_agg((select count(*) from cur where extract(hour from lt) = h) order by h)
                      from generate_series(0, 23) h),
        'by_weekday', (select jsonb_agg((select count(*) from cur where extract(isodow from lt) = w) order by w)
                         from generate_series(1, 7) w)
      ),
      'members', jsonb_build_object(
        'active', (select count(*) from act),
        'pending', (select count(*) from mem where status = 'pending'),
        'joined', (select count(*) from mu where j >= t0),
        'ended', (select count(*) from mu where not still and e >= t0),
        -- jak často chodí aktivní členové (vstupy za posledních 30 dní)
        'freq', jsonb_build_object(
          'none', (select count(*) from act where visits = 0),
          'low', (select count(*) from act where visits between 1 and 3),
          'mid', (select count(*) from act where visits between 4 and 7),
          'high', (select count(*) from act where visits >= 8)),
        'weeks', (select jsonb_agg(jsonb_build_object('week', w,
                    'joined', (select count(*) from mu where (j at time zone 'Europe/Prague')::date between w and w + 6),
                    'ended', (select count(*) from mu where not still and (e at time zone 'Europe/Prague')::date between w and w + 6))
                    order by w)
                    from (select g::date as w from generate_series(public._week_of(d) - 77, public._week_of(d), interval '7 days') g) ww)
      ),
      'passes', case when mgr then jsonb_build_object(
        'active_time', (select count(*) from public.gym_passes where gym_id = any(gs) and cancelled_at is null and kind = 'time'
                          and valid_from <= d and valid_until >= d),
        'active_entries', (select count(*) from public.gym_passes where gym_id = any(gs) and cancelled_at is null and kind = 'entries'
                             and valid_from <= d and entries_left > 0 and (valid_until is null or valid_until >= d)),
        'expiring', (select count(*) from public.gym_passes where gym_id = any(gs) and cancelled_at is null
                       and ((kind = 'time' and valid_until between d and d + 14)
                         or (kind = 'entries' and entries_left between 1 and 2 and (valid_until is null or valid_until >= d)))),
        'sold', (select count(*) from public.gym_passes where gym_id = any(gs) and cancelled_at is null and created_at >= t0),
        'no_pass', (select count(*) from act a where not exists (
                       select 1 from public.gym_passes ps where (ps.gym_id = any(gs) or public._pass_usable(ps.gym_id, ps.network, p_gym)) and ps.user_id = a.user_id and ps.cancelled_at is null
                          and ps.valid_from <= d and ((ps.kind = 'time' and ps.valid_until >= d)
                            or (ps.kind = 'entries' and ps.entries_left > 0 and (ps.valid_until is null or ps.valid_until >= d))))),
        'visits_with_pass', (select count(*) from cur where pass_id is not null)
      ) end,
      'classes', jsonb_build_object(
        'held', (select count(*) from ses where cancelled_at is null),
        'cancelled', (select count(*) from ses where cancelled_at is not null),
        'booked', (select coalesce(sum(booked), 0) from ses where cancelled_at is null),
        'occupancy', (select round(100.0 * sum(booked) / nullif(sum(capacity), 0)) from ses where cancelled_at is null),
        'full', (select count(*) from ses where cancelled_at is null and booked >= capacity),
        'waitlist', (select coalesce(sum(waitlist), 0) from ses where cancelled_at is null),
        'list', coalesce((select jsonb_agg(x order by (x ->> 'occupancy')::numeric desc nulls last, x ->> 'title') from (
            select jsonb_build_object('class_id', s.class_id, 'title', max(s.title),
                     'trainer', (select p.name from public.profiles p where p.id = (array_agg(s.trainer_id order by s.id))[1]),
                     'held', count(*), 'booked', sum(s.booked),
                     'occupancy', round(100.0 * sum(s.booked) / nullif(sum(s.capacity), 0)),
                     'full', count(*) filter (where s.booked >= s.capacity), 'waitlist', sum(s.waitlist)) as x
              from ses s where s.cancelled_at is null group by s.class_id) t), '[]'::jsonb)
      ),
      'challenges', (select jsonb_build_object(
          'count', count(*),
          'people', (select count(distinct m.user_id) from public.gym_challenge_members m
                       join public.gym_challenges c2 on c2.id = m.challenge_id
                      where c2.gym_id = any(gs) and c2.cancelled_at is null and c2.ends_on >= since and c2.starts_on <= d),
          'completed', (select count(*) from public.gym_challenge_members m
                          join public.gym_challenges c2 on c2.id = m.challenge_id
                         where c2.gym_id = any(gs) and c2.cancelled_at is null and c2.ends_on >= since and c2.starts_on <= d
                           and m.completed_at is not null))
        from public.gym_challenges c where c.gym_id = any(gs) and c.cancelled_at is null and c.ends_on >= since and c.starts_on <= d)
    )
  );
end $$;
revoke execute on function public.gym_stats(uuid, int, boolean) from public, anon;
grant execute on function public.gym_stats(uuid, int, boolean) to authenticated;

-- ---------- měsíční souhrn za pobočku nebo síť ----------
create or replace function public._gyms_month_data(p_gyms uuid[], p_month date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  m0 date := date_trunc('month', p_month)::date;
  m1 date := (date_trunc('month', p_month) + interval '1 month')::date;
  t0 timestamptz := (m0::timestamp at time zone 'Europe/Prague');
  t1 timestamptz := (m1::timestamp at time zone 'Europe/Prague');
  last_day date := least(m1 - 1, public._today());
  n_days int := greatest(1, least(m1 - 1, public._today()) - m0 + 1);
begin
  return (
    with v as materialized (
      select c.user_id, c.pass_id, c.by_user, (c.at at time zone 'Europe/Prague') as lt
        from public.gym_checkins c where c.gym_id = any(p_gyms) and c.at >= t0 and c.at < t1
    ),
    per_user as (select user_id, count(*) as n from v group by user_id),
    per_day as (select lt::date as day, count(*) as n from v group by 1),
    mem as materialized (select * from public.gym_members where gym_id = any(p_gyms)),
    mu as materialized (
      select user_id, min(joined_at) as j, bool_or(status in ('active', 'pending')) as still, max(ended_at) as e,
             bool_or(joined_at < least(t1, now()) and (status = 'active' or (status = 'ended' and ended_at >= least(t1, now())))) as act
        from mem group by user_id
    ),
    ses as materialized (
      select s.id, s.title, s.capacity, s.cancelled_at, (gc.once_at is not null) as event,
             (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked') as booked,
             (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked' and b.attended) as came,
             (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked' and b.attended = false) as noshow
        from public.class_sessions s
        left join public.gym_classes gc on gc.id = s.class_id
       where s.gym_id = any(p_gyms) and s.starts_at >= t0 and s.starts_at < least(t1, now())
    ),
    les as (select * from ses where not event),
    psold as (select * from public.gym_passes where gym_id = any(p_gyms) and cancelled_at is null and created_at >= t0 and created_at < t1)
    select jsonb_build_object(
      'month', m0,
      'partial', m1 > public._today(),
      'days', n_days,
      'visits', jsonb_build_object(
        'total', (select count(*) from v),
        'people', (select count(*) from per_user),
        'regular', (select count(*) from per_user where n >= 8),
        'self', (select count(*) from v where by_user = user_id),
        'with_pass', (select count(*) from v where pass_id is not null),
        'per_day', round((select count(*) from v)::numeric / n_days, 1),
        'best_day', (select jsonb_build_object('day', day, 'n', n) from per_day order by n desc, day limit 1),
        'wd', (select extract(isodow from lt)::int from v group by 1 order by count(*) desc, 1 limit 1),
        'h', (select extract(hour from lt)::int from v group by 1 order by count(*) desc, 1 limit 1)
      ),
      'members', jsonb_build_object(
        'joined', (select count(*) from mu where j >= t0 and j < t1),
        'ended', (select count(*) from mu where not still and e >= t0 and e < t1),
        'active', (select count(*) from mu where act)
      ),
      'passes', jsonb_build_object(
        'sold', (select count(*) from psold),
        'time', (select count(*) from psold where kind = 'time'),
        'entries', (select count(*) from psold where kind = 'entries')
      ),
      'classes', jsonb_build_object(
        'held', (select count(*) from les where cancelled_at is null),
        'cancelled', (select count(*) from les where cancelled_at is not null),
        'booked', (select coalesce(sum(booked), 0) from les where cancelled_at is null),
        'occupancy', (select round(100.0 * sum(booked) / nullif(sum(capacity), 0)) from les where cancelled_at is null),
        'came', (select coalesce(sum(came), 0) from les where cancelled_at is null),
        'noshow', (select coalesce(sum(noshow), 0) from les where cancelled_at is null),
        'top', (select title from les where cancelled_at is null group by title order by sum(booked) desc, title limit 1)
      ),
      'events', jsonb_build_object(
        'held', (select count(*) from ses where event and cancelled_at is null),
        'booked', (select coalesce(sum(booked), 0) from ses where event and cancelled_at is null)
      ),
      'pt', (select count(*) from public.gym_pt_bookings b where b.gym_id = any(p_gyms) and b.status = 'confirmed'
               and b.starts_at >= t0 and b.starts_at < least(t1, now())),
      'issues', jsonb_build_object(
        'reported', (select count(*) from public.gym_issues i where i.gym_id = any(p_gyms) and i.created_at >= t0 and i.created_at < t1),
        'resolved', (select count(*) from public.gym_issues i where i.gym_id = any(p_gyms) and i.status = 'resolved'
                       and i.updated_at >= t0 and i.updated_at < t1)
      ),
      'rewards', jsonb_build_object(
        'earned', (select count(*) from public.gym_reward_vouchers r where r.gym_id = any(p_gyms) and r.earned_at >= t0 and r.earned_at < t1),
        'used', (select count(*) from public.gym_reward_vouchers r where r.gym_id = any(p_gyms) and r.used_at >= t0 and r.used_at < t1)
      ),
      'challenges', jsonb_build_object(
        'count', (select count(*) from public.gym_challenges c where c.gym_id = any(p_gyms) and c.cancelled_at is null
                    and c.starts_on <= last_day and c.ends_on >= m0),
        'completed', (select count(*) from public.gym_challenge_members m join public.gym_challenges c on c.id = m.challenge_id
                        where c.gym_id = any(p_gyms) and m.completed_at >= t0 and m.completed_at < t1)
      )
    )
  );
end $$;
revoke execute on function public._gyms_month_data(uuid[], date) from public, anon, authenticated;
create or replace function public._gym_month_data(p_gym uuid, p_month date)
returns jsonb language sql stable security definer set search_path = public as $$
  select public._gyms_month_data(array[p_gym], p_month);
$$;

-- docházka za pobočku nebo síť
drop function if exists public.gym_attendance_stats(uuid, int);
create or replace function public.gym_attendance_stats(p_gym uuid, p_days int default 30, p_network boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  gs uuid[] := public._stats_gyms(p_gym, me, p_network);
  mgr boolean := public._gym_manager(p_gym, me);
  n int := case when p_days in (7, 30, 90) then p_days else 30 end;
  t0 timestamptz := ((public._today() - (n - 1))::timestamp at time zone 'Europe/Prague');
begin
  if not public._gym_verified(p_gym) then raise exception 'Statistiky má jen ověřená posilovna.'; end if;
  return (
    with b as materialized (
      select s.class_id, s.title, b.attended
        from public.class_sessions s join public.class_bookings b on b.session_id = s.id and b.status = 'booked'
       where s.gym_id = any(gs) and s.cancelled_at is null and s.starts_at >= t0
         and s.starts_at + make_interval(mins => s.duration_min) <= now()
         and (mgr or s.trainer_id = me)
    )
    select jsonb_build_object(
      'came', (select count(*) from b where attended),
      'noshow', (select count(*) from b where attended = false),
      'unmarked', (select count(*) from b where attended is null),
      'rate', (select round(100.0 * count(*) filter (where attended) / nullif(count(*) filter (where attended is not null), 0)) from b),
      'rule', case when not coalesce(p_network, false) then (select noshow_limit from public.gym_profiles where gym_id = p_gym) end,
      'can_edit', mgr and not coalesce(p_network, false),
      'list', coalesce((select jsonb_agg(x order by (x ->> 'noshow')::int desc, x ->> 'title') from (
          select jsonb_build_object('class_id', class_id, 'title', max(title),
                   'came', count(*) filter (where attended), 'noshow', count(*) filter (where attended = false),
                   'unmarked', count(*) filter (where attended is null)) as x
            from b group by class_id) t), '[]'::jsonb))
  );
end $$;
revoke execute on function public.gym_attendance_stats(uuid, int, boolean) from public, anon;
grant execute on function public.gym_attendance_stats(uuid, int, boolean) to authenticated;

-- měsíční souhrn: pobočka (uložený snímek, jinak živě), nebo síť (živě z aktuálních poboček + rozpad po pobočkách)
drop function if exists public.gym_month_summary(uuid, date);
create or replace function public.gym_month_summary(p_gym uuid, p_month date default null, p_network boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  gs uuid[];
  net boolean := coalesce(p_network, false);
  cur date := date_trunc('month', public._today())::date;
  f0 date;
  m0 date;
  pm date;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Měsíční souhrn vidí majitel a správce posilovny.'; end if;
  if not public._gym_verified(p_gym) then raise exception 'Statistiky má jen ověřená posilovna.'; end if;
  gs := public._stats_gyms(p_gym, me, net);
  f0 := greatest(
    least(date_trunc('month', (select min(verified_at) from public.gym_profiles where gym_id = any(gs)) at time zone 'Europe/Prague')::date,
          coalesce((select min(month) from public.gym_monthly_reports where gym_id = any(gs)), cur)),
    (cur - interval '11 months')::date);
  m0 := least(cur, greatest(f0, coalesce(date_trunc('month', p_month)::date, cur)));
  pm := (m0 - interval '1 month')::date;
  if not net then
    return jsonb_build_object(
      'gym', (select name from public.gyms where id = p_gym), 'month', m0, 'network', false,
      'months', (select jsonb_agg(g::date order by g desc) from generate_series(f0, cur, interval '1 month') g),
      'data', coalesce((select data from public.gym_monthly_reports where gym_id = p_gym and month = m0), public._gym_month_data(p_gym, m0)),
      'prev', case when pm >= f0 then
        coalesce((select data from public.gym_monthly_reports where gym_id = p_gym and month = pm), public._gym_month_data(p_gym, pm)) end);
  end if;
  return jsonb_build_object(
    'gym', (select w.name from public.gym_networks w join public.gym_profiles gp on gp.network_id = w.id where gp.gym_id = p_gym),
    'month', m0, 'network', true,
    'months', (select jsonb_agg(g::date order by g desc) from generate_series(f0, cur, interval '1 month') g),
    'data', public._gyms_month_data(gs, m0),
    'prev', case when pm >= f0 then public._gyms_month_data(gs, pm) end,
    'branches', (select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'visits', (d.x -> 'visits' ->> 'total')::int,
                    'people', (d.x -> 'visits' ->> 'people')::int, 'joined', (d.x -> 'members' ->> 'joined')::int,
                    'occupancy', (d.x -> 'classes' ->> 'occupancy')::numeric)
                    order by (d.x -> 'visits' ->> 'total')::int desc, g.name)
                   from unnest(gs) u(gid) join public.gyms g on g.id = u.gid
                   cross join lateral (select coalesce((select r.data from public.gym_monthly_reports r where r.gym_id = u.gid and r.month = m0),
                                                       public._gym_month_data(u.gid, m0)) as x) d));
end $$;
revoke execute on function public.gym_month_summary(uuid, date, boolean) from public, anon;
grant execute on function public.gym_month_summary(uuid, date, boolean) to authenticated;

-- export: pobočka nebo celá síť (sloupec Pobočka)
drop function if exists public.gym_export_link(uuid, text, date, date);
create or replace function public.gym_export_link(p_gym uuid, p_kind text, p_from date default null, p_to date default null, p_network boolean default false)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  t date := least(coalesce(p_to, public._today()), public._today());
  f date := coalesce(p_from, date_trunc('month', least(coalesce(p_to, public._today()), public._today()))::date);
  tok text;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Export může jen majitel a správce posilovny.'; end if;
  if not public._gym_verified(p_gym) then raise exception 'Export má jen ověřená posilovna.'; end if;
  perform public._stats_gyms(p_gym, me, p_network);
  if p_kind is null or p_kind not in ('members', 'checkins', 'passes') then raise exception 'Neznámý druh exportu.'; end if;
  if f > t or t - f > 366 then raise exception 'Export vstupů jde nejvýš za rok.'; end if;
  if (select count(*) from public.gym_export_links where user_id = me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Exportů je dnes moc, zkus to zítra.';
  end if;
  insert into public.gym_export_links (gym_id, user_id, kind, since, until, network)
  values (p_gym, me, p_kind, f, t, coalesce(p_network, false)) returning token into tok;
  return tok;
end $$;
revoke execute on function public.gym_export_link(uuid, text, date, date, boolean) from public, anon;
grant execute on function public.gym_export_link(uuid, text, date, date, boolean) to authenticated;

create or replace function public.gym_export_take(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  x public.gym_export_links;
  L text;
  d date := public._today();
  gs uuid[];
  br text[];          -- „Pobočka“ v hlavičce jen u sítě
  body text;
  fname text;
begin
  select * into x from public.gym_export_links where token = p_token;
  if not found or x.created_at < now() - interval '10 minutes' or x.uses >= 5 then return null; end if;
  if not public._gym_manager(x.gym_id, x.user_id) or not public._gym_verified(x.gym_id) or not public.module_on('clubs', x.user_id) then
    return null;
  end if;
  if x.network then
    gs := public._network_gyms(x.gym_id);
    if array_length(gs, 1) < 2 or exists (select 1 from unnest(gs) g where not public._gym_manager(g, x.user_id)) then return null; end if;
  else
    gs := array[x.gym_id];
  end if;
  update public.gym_export_links set uses = uses + 1 where token = p_token;
  L := coalesce((select lang from public.profiles where id = x.user_id), 'cs');
  br := case when x.network then array[public._l(L, 'Pobočka', 'Branch', 'Філія', 'Филиал')] else '{}'::text[] end;

  if x.kind = 'members' then
    select public._csv_row(variadic br || array[
             public._l(L, 'Jméno', 'Name', 'Ім''я', 'Имя'), public._l(L, 'Přezdívka', 'Nickname', 'Нікнейм', 'Никнейм'),
             public._l(L, 'Stav', 'Status', 'Статус', 'Статус'), public._l(L, 'Členem od', 'Member since', 'Учасник з', 'Участник с'),
             public._l(L, 'Poslední návštěva', 'Last visit', 'Останній візит', 'Последний визит'),
             public._l(L, 'Návštěvy za 30 dní', 'Visits in 30 days', 'Візити за 30 днів', 'Визиты за 30 дней'),
             public._l(L, 'Návštěvy celkem', 'Visits in total', 'Візити загалом', 'Всего визитов'),
             public._l(L, 'Platná permanentka', 'Valid pass', 'Чинний абонемент', 'Действующий абонемент'),
             public._l(L, 'Zbývá vstupů', 'Entries left', 'Залишилось входів', 'Осталось входов'),
             public._l(L, 'Platí do', 'Valid until', 'Діє до', 'Действует до')])
           || coalesce(E'\r\n' || string_agg(public._csv_row(variadic (case when x.network then array[g.name] else '{}'::text[] end) || array[
             p.name, p.nick,
             case m.status when 'active' then public._l(L, 'aktivní', 'active', 'активний', 'активный')
                           else public._l(L, 'čeká na schválení', 'waiting for approval', 'очікує схвалення', 'ожидает одобрения') end,
             to_char(m.joined_at at time zone 'Europe/Prague', 'YYYY-MM-DD'),
             (select to_char(max(c.at) at time zone 'Europe/Prague', 'YYYY-MM-DD') from public.gym_checkins c
               where c.gym_id = m.gym_id and c.user_id = m.user_id),
             (select count(*)::text from public.gym_checkins c where c.gym_id = m.gym_id and c.user_id = m.user_id
                 and c.at >= now() - interval '30 days'),
             (select count(*)::text from public.gym_checkins c where c.gym_id = m.gym_id and c.user_id = m.user_id),
             ps.titles, ps.left_n::text, to_char(ps.until, 'YYYY-MM-DD')]), E'\r\n' order by g.name, m.status, p.name), '')
      into body
      from public.gym_members m
      join public.profiles p on p.id = m.user_id
      join public.gyms g on g.id = m.gym_id
      left join lateral (
        select string_agg(q.title, ', ' order by q.created_at) as titles,
               sum(q.entries_left) filter (where q.kind = 'entries') as left_n, max(q.valid_until) as until
          from public.gym_passes q
         where q.user_id = m.user_id and public._pass_usable(q.gym_id, q.network, m.gym_id) and q.cancelled_at is null and q.valid_from <= d
           and ((q.kind = 'time' and q.valid_until >= d)
             or (q.kind = 'entries' and q.entries_left > 0 and (q.valid_until is null or q.valid_until >= d)))
      ) ps on true
     where m.gym_id = any(gs) and m.status in ('active', 'pending');
    fname := public._l(L, 'clenove', 'members', 'members', 'members');

  elsif x.kind = 'checkins' then
    select public._csv_row(variadic br || array[
             public._l(L, 'Datum', 'Date', 'Дата', 'Дата'), public._l(L, 'Čas', 'Time', 'Час', 'Время'),
             public._l(L, 'Jméno', 'Name', 'Ім''я', 'Имя'), public._l(L, 'Přezdívka', 'Nickname', 'Нікнейм', 'Никнейм'),
             public._l(L, 'Permanentka', 'Pass', 'Абонемент', 'Абонемент'),
             public._l(L, 'Zapsáno', 'Recorded by', 'Записано', 'Записано')])
           || coalesce(E'\r\n' || string_agg(public._csv_row(variadic (case when x.network then array[c.gname] else '{}'::text[] end) || array[
             to_char(c.lt, 'YYYY-MM-DD'), to_char(c.lt, 'HH24:MI'), c.name, c.nick, c.title,
             case when c.self then public._l(L, 'sám u vstupu', 'self check-in', 'самостійно', 'самостоятельно')
                  else public._l(L, 'recepce', 'reception', 'рецепція', 'ресепшн') end]), E'\r\n' order by c.lt), '')
      into body
      from (
        select (c.at at time zone 'Europe/Prague') as lt, g.name as gname, p.name, p.nick, ps.title, c.by_user = c.user_id as self
          from public.gym_checkins c
          join public.gym_members m on m.gym_id = c.gym_id and m.user_id = c.user_id and m.status <> 'ended'
          join public.profiles p on p.id = c.user_id
          join public.gyms g on g.id = c.gym_id
          left join public.gym_passes ps on ps.id = c.pass_id
         where c.gym_id = any(gs)
           and c.at >= (x.since::timestamp at time zone 'Europe/Prague')
           and c.at < ((x.until + 1)::timestamp at time zone 'Europe/Prague')
         order by c.at limit 100000
      ) c;
    fname := public._l(L, 'vstupy', 'checkins', 'checkins', 'checkins') || '-' || to_char(x.since, 'YYYY-MM-DD');

  else
    select public._csv_row(variadic br || array[
             public._l(L, 'Jméno', 'Name', 'Ім''я', 'Имя'), public._l(L, 'Přezdívka', 'Nickname', 'Нікнейм', 'Никнейм'),
             public._l(L, 'Permanentka', 'Pass', 'Абонемент', 'Абонемент'), public._l(L, 'Druh', 'Type', 'Тип', 'Тип'),
             public._l(L, 'Platí od', 'Valid from', 'Діє з', 'Действует с'), public._l(L, 'Platí do', 'Valid until', 'Діє до', 'Действует до'),
             public._l(L, 'Vstupů', 'Entries', 'Входів', 'Входов'), public._l(L, 'Zbývá vstupů', 'Entries left', 'Залишилось входів', 'Осталось входов'),
             public._l(L, 'Zapsáno', 'Added', 'Додано', 'Добавлено'), public._l(L, 'Stav', 'Status', 'Статус', 'Статус'),
             public._l(L, 'Ve všech pobočkách', 'All branches', 'В усіх філіях', 'Во всех филиалах'),
             public._l(L, 'Poznámka', 'Note', 'Примітка', 'Примечание')])
           || coalesce(E'\r\n' || string_agg(public._csv_row(variadic (case when x.network then array[g.name] else '{}'::text[] end) || array[
             p.name, p.nick, ps.title,
             case ps.kind when 'time' then public._l(L, 'časová', 'time', 'часовий', 'временной')
                          else public._l(L, 'vstupová', 'entries', 'на входи', 'на входы') end,
             to_char(ps.valid_from, 'YYYY-MM-DD'), to_char(ps.valid_until, 'YYYY-MM-DD'), ps.entries_total::text, ps.entries_left::text,
             to_char(ps.created_at at time zone 'Europe/Prague', 'YYYY-MM-DD'),
             case when ps.cancelled_at is not null then public._l(L, 'zrušená', 'cancelled', 'скасований', 'отменён')
                  when ps.valid_until < d then public._l(L, 'vypršela', 'expired', 'закінчився', 'истёк')
                  when ps.kind = 'entries' and ps.entries_left = 0 then public._l(L, 'vyčerpaná', 'used up', 'використаний', 'использован')
                  when ps.valid_from > d then public._l(L, 'od ', 'from ', 'з ', 'с ') || to_char(ps.valid_from, 'YYYY-MM-DD')
                  else public._l(L, 'platná', 'valid', 'чинний', 'действует') end,
             case when ps.network then public._l(L, 'ano', 'yes', 'так', 'да') end,
             ps.note]), E'\r\n' order by g.name, ps.created_at desc), '')
      into body
      from public.gym_passes ps
      join public.gym_members m on m.gym_id = ps.gym_id and m.user_id = ps.user_id and m.status <> 'ended'
      join public.profiles p on p.id = ps.user_id
      join public.gyms g on g.id = ps.gym_id
     where ps.gym_id = any(gs);
    fname := public._l(L, 'permanentky', 'passes', 'passes', 'passes');
  end if;

  return jsonb_build_object('filename', 'posilka-' || case when x.network then public._l(L, 'sit-', 'network-', 'network-', 'network-') else '' end
    || fname || '-' || to_char(least(x.until, d), 'YYYY-MM-DD') || '.csv', 'csv', body);
end $$;
revoke execute on function public.gym_export_take(text) from public, anon, authenticated;
grant execute on function public.gym_export_take(text) to service_role;

-- konec testovacího režimu: odpojit ze sítě (síť s jednou pobočkou zanikne)
create or replace function public.admin_gym_test_end(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._admin_level(me) is distinct from 'owner' then raise exception 'Testovací režim má jen hlavní admin.'; end if;
  if not public._gym_test(p_gym) then raise exception 'Tahle posilovna není v testovacím režimu.'; end if;
  perform public._network_leave(p_gym);
  delete from public.gym_monthly_reports where gym_id = p_gym;
  delete from public.gym_export_links where gym_id = p_gym;
  delete from public.gym_plans where gym_id = p_gym;
  delete from public.gym_rewards where gym_id = p_gym;           -- + poukazy
  delete from public.gym_issues where gym_id = p_gym;            -- + „taky mi to vadí“
  delete from public.gym_pt_bookings where gym_id = p_gym;
  delete from public.gym_pt_offers where gym_id = p_gym;
  delete from public.gym_challenges where gym_id = p_gym;     -- + účastníci a odměny (XP se přepočítá)
  delete from public.gym_rankers where gym_id = p_gym;
  delete from public.gym_classes where gym_id = p_gym;        -- + termíny a přihlášky (i akce)
  delete from public.class_sessions where gym_id = p_gym;
  delete from public.gym_checkins where gym_id = p_gym;
  delete from public.gym_passes where gym_id = p_gym;         -- i ty do všech poboček (vstupy v jiných pobočkách zůstanou bez permanentky)
  delete from public.gym_members where gym_id = p_gym;
  delete from public.gym_news where gym_id = p_gym;           -- + příjemci cílených novinek
  delete from public.gym_reminder_log where gym_id = p_gym;
  delete from public.gym_staff_invites where gym_id = p_gym;
  delete from public.gym_staff where gym_id = p_gym;
  delete from public.gym_profiles where gym_id = p_gym;
end $$;
