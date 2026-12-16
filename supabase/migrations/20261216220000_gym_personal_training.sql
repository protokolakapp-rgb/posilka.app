-- Osobní tréninky s trenéry posilovny (16. 12. 2026, `docs/ucty-posiloven.md`, fáze 13).
-- Trenér (kdokoli z týmu ověřené posilovny) nabídne osobní tréninky: délky, cena (text), pár slov o sobě
-- a týdenní volné časy (okna). Člověk si vybere trenéra, délku a volný začátek (po 30 min) a pošle žádost.
-- Žádost drží termín, dokud ji trenér nepotvrdí / neodmítne (nebo dokud termín neuplyne → vypršela).
-- Do volných časů se nepočítají jiné tréninky trenéra (čekající i potvrzené) ani lekce, které vede.
-- Platí se na místě, v aplikaci se neplatí. Upozornění druh 'pt'.

create table if not exists public.gym_pt_offers (
  gym_id        uuid not null references public.gyms (id) on delete cascade,
  trainer_id    uuid not null references public.profiles (id) on delete cascade,
  active        boolean not null default true,
  durations     int[] not null default '{60}',
  price         text check (price is null or char_length(price) <= 120),
  about         text check (about is null or char_length(about) <= 300),
  lead_hours    int not null default 12 check (lead_hours in (2, 12, 24, 48)),   -- žádost nejpozději N h předem
  cancel_hours  int not null default 12 check (cancel_hours in (0, 6, 12, 24)),  -- člověk zruší potvrzený nejpozději N h předem
  windows       jsonb not null default '[]',                                     -- [{d: 1–7, from: 'HH:MM', to: 'HH:MM'}]
  updated_at    timestamptz not null default now(),
  primary key (gym_id, trainer_id)
);
create index if not exists gym_pt_offers_trainer_fk_idx on public.gym_pt_offers (trainer_id);

create table if not exists public.gym_pt_bookings (
  id            uuid primary key default gen_random_uuid(),
  gym_id        uuid not null references public.gyms (id) on delete cascade,
  trainer_id    uuid not null references public.profiles (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  starts_at     timestamptz not null,
  duration_min  int not null check (duration_min between 15 and 180),
  status        text not null default 'pending' check (status in ('pending', 'confirmed', 'declined', 'cancelled', 'expired')),
  note          text check (note is null or char_length(note) <= 300),
  reason        text check (reason is null or char_length(reason) <= 200),
  cancelled_by  uuid references public.profiles (id) on delete set null,
  attended      boolean,
  reminded_at   timestamptz,
  created_at    timestamptz not null default now(),
  decided_at    timestamptz
);
create index if not exists gym_pt_bookings_trainer_idx on public.gym_pt_bookings (trainer_id, starts_at) where status in ('pending', 'confirmed');
create index if not exists gym_pt_bookings_user_idx on public.gym_pt_bookings (user_id, starts_at);
create index if not exists gym_pt_bookings_gym_idx on public.gym_pt_bookings (gym_id, starts_at);
create index if not exists gym_pt_bookings_cancelled_by_fk_idx on public.gym_pt_bookings (cancelled_by);

alter table public.gym_pt_offers enable row level security;
alter table public.gym_pt_bookings enable row level security;
revoke all on public.gym_pt_offers, public.gym_pt_bookings from anon, authenticated;

-- ---------- pomocné ----------
create or replace function public._pt_when(t timestamptz)
returns text language sql immutable as $$
  select to_char(t at time zone 'Europe/Prague', 'FMDD. FMMM. HH24:MI');
$$;

-- Má trenér v čase [t0, t1) jiný trénink (čekající nebo potvrzený) nebo lekci, kterou vede?
create or replace function public._pt_busy(p_trainer uuid, t0 timestamptz, t1 timestamptz, p_except uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.gym_pt_bookings b
                  where b.trainer_id = p_trainer and b.status in ('pending', 'confirmed') and b.id is distinct from p_except
                    and b.starts_at < t1 and b.starts_at + make_interval(mins => b.duration_min) > t0)
      or exists (select 1 from public.class_sessions s
                  where s.trainer_id = p_trainer and s.cancelled_at is null
                    and s.starts_at < t1 and s.starts_at + make_interval(mins => s.duration_min) > t0);
$$;

-- Nabídka, ze které jde rezervovat: aktivní, trenér je pořád v týmu ověřené posilovny
create or replace function public._pt_offer(p_gym uuid, p_trainer uuid)
returns public.gym_pt_offers language sql stable security definer set search_path = public as $$
  select o.* from public.gym_pt_offers o
   where o.gym_id = p_gym and o.trainer_id = p_trainer and o.active
     and public._gym_role(p_gym, p_trainer) is not null and public._gym_verified(p_gym);
$$;

-- Volné začátky (po 30 min) na 14 dní dopředu pro danou délku
create or replace function public._pt_slots(o public.gym_pt_offers, p_duration int)
returns setof timestamptz language plpgsql stable security definer set search_path = public as $$
declare
  d date;
  w jsonb;
  t timestamptz;
  t_end timestamptz;
begin
  if o.gym_id is null or not (p_duration = any (o.durations)) then return; end if;
  for d in select g::date from generate_series(public._today(), public._today() + 13, interval '1 day') g loop
    for w in select x from jsonb_array_elements(o.windows) x where (x ->> 'd')::int = extract(isodow from d)
              order by x ->> 'from' loop
      t := (d + (w ->> 'from')::time) at time zone 'Europe/Prague';
      t_end := (d + (w ->> 'to')::time) at time zone 'Europe/Prague';
      while t + make_interval(mins => p_duration) <= t_end loop
        if t >= now() + make_interval(hours => o.lead_hours)
           and not public._pt_busy(o.trainer_id, t, t + make_interval(mins => p_duration)) then
          return next t;
        end if;
        t := t + interval '30 minutes';
      end loop;
    end loop;
  end loop;
end $$;

-- Řádek tréninku pro aplikaci (status 'pending' po začátku = 'expired')
create or replace function public._pt_row(p_me uuid, b public.gym_pt_bookings)
returns jsonb language sql stable security definer set search_path = public as $$
  with x as (
    select case when b.status = 'pending' and b.starts_at <= now() then 'expired' else b.status end as st,
           b.trainer_id = p_me or public._gym_manager(b.gym_id, p_me) as staff,
           (select o.cancel_hours from public.gym_pt_offers o where o.gym_id = b.gym_id and o.trainer_id = b.trainer_id) as ch
  )
  select jsonb_build_object(
    'id', b.id, 'starts_at', b.starts_at, 'duration_min', b.duration_min, 'status', x.st,
    'note', b.note, 'reason', b.reason, 'attended', b.attended,
    'cancelled_by_me', b.cancelled_by = p_me,
    'gym', (select jsonb_build_object('id', g.id, 'name', g.name) from public.gyms g where g.id = b.gym_id),
    'trainer', (select public._person_mini(p) from public.profiles p where p.id = b.trainer_id),
    'user', case when x.staff then (select public._person_mini(p) from public.profiles p where p.id = b.user_id) end,
    'mine', b.user_id = p_me,
    'can_answer', x.staff and x.st = 'pending' and b.user_id <> p_me,
    'can_attend', x.staff and x.st = 'confirmed' and b.starts_at <= now() and b.starts_at > now() - interval '14 days',
    'can_cancel', x.st in ('pending', 'confirmed') and b.starts_at > now()
                  and (x.staff or x.st = 'pending' or b.starts_at - make_interval(hours => coalesce(x.ch, 0)) > now()),
    'cancel_until', case when x.st = 'confirmed' and b.user_id = p_me then b.starts_at - make_interval(hours => coalesce(x.ch, 0)) end)
  from x;
$$;

revoke execute on function public._pt_when(timestamptz), public._pt_busy(uuid, timestamptz, timestamptz, uuid),
  public._pt_offer(uuid, uuid), public._pt_slots(public.gym_pt_offers, int), public._pt_row(uuid, public.gym_pt_bookings)
  from public, anon, authenticated;

-- ---------- pro sportovce ----------
-- Trenéři posilovny, kteří nabízejí osobní tréninky
create or replace function public.gym_pt_trainers(p_gym uuid)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_gyms();
begin
  if not public.module_on('clubs', me) or not public._gym_verified(p_gym) then return; end if;
  return query
    select jsonb_build_object(
             'trainer', public._person_mini(p), 'durations', to_jsonb(o.durations), 'price', o.price, 'about', o.about,
             'days', (select coalesce(jsonb_agg(distinct (w ->> 'd')::int), '[]'::jsonb) from jsonb_array_elements(o.windows) w),
             'lead_hours', o.lead_hours, 'cancel_hours', o.cancel_hours, 'me', o.trainer_id = me)
      from public.gym_pt_offers o join public.profiles p on p.id = o.trainer_id
     where o.gym_id = p_gym and o.active and jsonb_array_length(o.windows) > 0
       and public._gym_role(p_gym, o.trainer_id) is not null and not public._blocked(me, o.trainer_id)
     order by p.name;
end $$;

-- Volné začátky: [{day: 'YYYY-MM-DD', times: [timestamptz…]}] jen dny, kde něco je
create or replace function public.gym_pt_free(p_gym uuid, p_trainer uuid, p_duration int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  o public.gym_pt_offers := public._pt_offer(p_gym, p_trainer);
begin
  if o.gym_id is null or public._blocked(me, p_trainer) then raise exception 'Trenér teď osobní tréninky nenabízí.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('day', day, 'times', times) order by day)
      from (select (t at time zone 'Europe/Prague')::date as day, jsonb_agg(t order by t) as times
              from public._pt_slots(o, p_duration) t group by 1) x), '[]'::jsonb);
end $$;

create or replace function public.gym_pt_book(p_gym uuid, p_trainer uuid, p_starts timestamptz, p_duration int, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  o public.gym_pt_offers;
  id_ uuid;
  who text;
  L text;
begin
  if p_trainer = me then raise exception 'Sám/sama u sebe trénink rezervovat nemůžeš.'; end if;
  perform pg_advisory_xact_lock(hashtext('pt:' || p_trainer::text));
  o := public._pt_offer(p_gym, p_trainer);
  if o.gym_id is null or public._blocked(me, p_trainer) then raise exception 'Trenér teď osobní tréninky nenabízí.'; end if;
  if not (p_duration = any (o.durations)) then raise exception 'Tuhle délku trenér nenabízí.'; end if;
  if not exists (select 1 from public._pt_slots(o, p_duration) t where t = p_starts) then
    raise exception 'Tenhle čas už není volný. Vyber jiný.';
  end if;
  if (select count(*) from public.gym_pt_bookings where user_id = me and status in ('pending', 'confirmed') and starts_at > now()) >= 5 then
    raise exception 'Najednou můžeš mít nejvýš 5 domluvených osobních tréninků.';
  end if;
  if (select count(*) from public.gym_pt_bookings where user_id = me and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Za den můžeš poslat nejvýš 10 žádostí o trénink.';
  end if;
  insert into public.gym_pt_bookings (gym_id, trainer_id, user_id, starts_at, duration_min, note)
  values (p_gym, p_trainer, me, p_starts, p_duration, public._clean_opt(p_note, 300))
  returning id into id_;
  select name into who from public.profiles where id = me;
  select coalesce(lang, 'cs') into L from public.profiles where id = p_trainer;
  perform public._notify(p_trainer, 'pt',
    public._l(L, 'Žádost o osobní trénink', 'Personal training request', 'Запит на персональне тренування', 'Запрос на персональную тренировку'),
    coalesce(who, '?') || ' · ' || public._pt_when(p_starts) || ' · ' || p_duration || ' min',
    '/gym-manage/' || p_gym || '?tab=treninky');
  return id_;
end $$;

-- Moje tréninky (nadcházející + 30 dní zpět) a čekající žádosti, když jsem trenér
create or replace function public.my_pt()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) or not public.module_on('social', me) then
    return jsonb_build_object('bookings', '[]'::jsonb, 'requests', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'bookings', coalesce((
      select jsonb_agg(public._pt_row(me, b) order by b.starts_at <= now(), case when b.starts_at > now() then b.starts_at end, b.starts_at desc)
        from (select * from public.gym_pt_bookings
               where user_id = me and starts_at > now() - interval '30 days'
               order by starts_at desc limit 40) b), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('gym', jsonb_build_object('id', g.id, 'name', g.name), 'n', x.n) order by g.name)
        from (select gym_id, count(*) as n from public.gym_pt_bookings
               where trainer_id = me and status = 'pending' and starts_at > now() group by gym_id) x
        join public.gyms g on g.id = x.gym_id), '[]'::jsonb));
end $$;

-- ---------- pro trenéra ----------
-- Moje nabídka v posilovně + tréninky (trenér svoje, majitel a správce všech trenérů)
create or replace function public.gym_pt_staff(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  mgr boolean := public._gym_manager(p_gym, me);
  o public.gym_pt_offers;
begin
  select * into o from public.gym_pt_offers where gym_id = p_gym and trainer_id = me;
  return jsonb_build_object(
    'verified', public._gym_verified(p_gym),
    'offer', case when o.gym_id is not null then jsonb_build_object(
       'active', o.active, 'durations', to_jsonb(o.durations), 'price', o.price, 'about', o.about,
       'lead_hours', o.lead_hours, 'cancel_hours', o.cancel_hours, 'windows', o.windows) end,
    'all', mgr,
    'bookings', coalesce((
      select jsonb_agg(public._pt_row(me, b) order by b.starts_at <= now(), case when b.starts_at > now() then b.starts_at end, b.starts_at desc)
        from (select * from public.gym_pt_bookings
               where gym_id = p_gym and (mgr or trainer_id = me) and starts_at > now() - interval '30 days'
                 and status in ('pending', 'confirmed')
               order by starts_at desc limit 100) b), '[]'::jsonb));
end $$;

-- p: {active, durations [int], price, about, lead_hours, cancel_hours, windows [{d, from, to}]}
create or replace function public.gym_pt_offer_save(p_gym uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  durs int[];
  wins jsonb := '[]'::jsonb;
  w jsonb;
  f time;
  t time;
begin
  if not public._gym_verified(p_gym) then raise exception 'Osobní tréninky může nabízet jen ověřená posilovna.'; end if;
  select coalesce(array_agg(distinct v::int order by v::int), '{}') into durs
    from jsonb_array_elements_text(coalesce(p -> 'durations', '[]')) v;
  if cardinality(durs) = 0 or exists (select 1 from unnest(durs) x where x not in (30, 45, 60, 90, 120)) then
    raise exception 'Vyber délku tréninku: 30, 45, 60, 90 nebo 120 min.';
  end if;
  if jsonb_array_length(coalesce(p -> 'windows', '[]')) > 21 then raise exception 'Volných časů může být nejvýš 21.'; end if;
  for w in select x from jsonb_array_elements(coalesce(p -> 'windows', '[]')) x loop
    begin
      f := (w ->> 'from')::time; t := (w ->> 'to')::time;
    exception when others then
      raise exception 'Čas napiš jako 16:00.';
    end;
    if (w ->> 'd')::int not between 1 and 7 or t <= f or extract(minute from f)::int % 15 <> 0 or extract(minute from t)::int % 15 <> 0 then
      raise exception 'Zkontroluj volné časy: den, „od“ před „do“, minuty po čtvrthodinách.';
    end if;
    if exists (select 1 from jsonb_array_elements(wins) y
                where (y ->> 'd')::int = (w ->> 'd')::int and (y ->> 'from')::time < t and (y ->> 'to')::time > f) then
      raise exception 'Volné časy ve stejný den se nesmí překrývat.';
    end if;
    wins := wins || jsonb_build_object('d', (w ->> 'd')::int, 'from', to_char(f, 'HH24:MI'), 'to', to_char(t, 'HH24:MI'));
  end loop;
  begin
    insert into public.gym_pt_offers (gym_id, trainer_id, active, durations, price, about, lead_hours, cancel_hours, windows, updated_at)
    values (p_gym, me, coalesce((p ->> 'active')::boolean, true), durs, public._clean_opt(p ->> 'price', 120), public._clean_opt(p ->> 'about', 300),
            coalesce((p ->> 'lead_hours')::int, 12), coalesce((p ->> 'cancel_hours')::int, 12), wins, now())
    on conflict (gym_id, trainer_id) do update set active = excluded.active, durations = excluded.durations, price = excluded.price,
      about = excluded.about, lead_hours = excluded.lead_hours, cancel_hours = excluded.cancel_hours, windows = excluded.windows, updated_at = now();
  exception when check_violation then
    raise exception 'Zkontroluj nabídku: žádost předem 2 / 12 / 24 / 48 h, zrušení 0 / 6 / 12 / 24 h.';
  end;
end $$;

create or replace function public.gym_pt_answer(p_id uuid, p_accept boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  b public.gym_pt_bookings;
  L text;
  who text;
begin
  select * into b from public.gym_pt_bookings where id = p_id for update;
  if not found or not (b.trainer_id = me or public._gym_manager(b.gym_id, me)) or b.user_id = me then raise exception 'Trénink nenalezen.'; end if;
  if b.status <> 'pending' or b.starts_at <= now() then raise exception 'Žádost už není aktuální.'; end if;
  update public.gym_pt_bookings set status = case when p_accept then 'confirmed' else 'declined' end, decided_at = now(),
         reason = case when p_accept then null else public._clean_opt(p_reason, 200) end
   where id = p_id returning * into b;
  select coalesce(lang, 'cs') into L from public.profiles where id = b.user_id;
  select name into who from public.profiles where id = b.trainer_id;
  perform public._notify(b.user_id, 'pt',
    case when p_accept
      then public._l(L, 'Trénink potvrzený ✓', 'Training confirmed ✓', 'Тренування підтверджено ✓', 'Тренировка подтверждена ✓')
      else public._l(L, 'Trénink odmítnutý', 'Training declined', 'Тренування відхилено', 'Тренировка отклонена') end,
    coalesce(who, '?') || ' · ' || public._pt_when(b.starts_at) || coalesce(' – ' || b.reason, ''),
    '/classes');
end $$;

-- Zrušit: člověk svoji žádost kdykoli, potvrzený trénink do cancel_hours před začátkem; trenér a správce kdykoli před začátkem
create or replace function public.gym_pt_cancel(p_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  b public.gym_pt_bookings;
  staff boolean;
  ch int;
  other uuid;
  L text;
  who text;
begin
  select * into b from public.gym_pt_bookings where id = p_id for update;
  if not found then raise exception 'Trénink nenalezen.'; end if;
  staff := b.trainer_id = me or public._gym_manager(b.gym_id, me);
  if not staff and b.user_id <> me then raise exception 'Trénink nenalezen.'; end if;
  if b.status not in ('pending', 'confirmed') or b.starts_at <= now() then raise exception 'Trénink už zrušit nejde.'; end if;
  select cancel_hours into ch from public.gym_pt_offers where gym_id = b.gym_id and trainer_id = b.trainer_id;
  if not staff and b.status = 'confirmed' and b.starts_at - make_interval(hours => coalesce(ch, 0)) <= now() then
    raise exception 'Potvrzený trénink jde zrušit nejpozději % h předem. Domluv se s trenérem.', ch;
  end if;
  update public.gym_pt_bookings set status = 'cancelled', cancelled_by = me, reason = public._clean_opt(p_reason, 200), decided_at = now()
   where id = p_id returning * into b;
  other := case when b.user_id = me then b.trainer_id else b.user_id end;
  select coalesce(lang, 'cs') into L from public.profiles where id = other;
  select name into who from public.profiles where id = me;
  perform public._notify(other, 'pt',
    public._l(L, 'Trénink zrušený', 'Training cancelled', 'Тренування скасовано', 'Тренировка отменена'),
    coalesce(who, '?') || ' · ' || public._pt_when(b.starts_at) || coalesce(' – ' || b.reason, ''),
    case when other = b.user_id then '/classes' else '/gym-manage/' || b.gym_id || '?tab=treninky' end);
end $$;

-- Docházka: trenér nebo správce po začátku (do 14 dní); null = nezapsáno
create or replace function public.gym_pt_attend(p_id uuid, p_attended boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  b public.gym_pt_bookings;
begin
  select * into b from public.gym_pt_bookings where id = p_id;
  if not found or not (b.trainer_id = me or public._gym_manager(b.gym_id, me)) then raise exception 'Trénink nenalezen.'; end if;
  if b.status <> 'confirmed' or b.starts_at > now() or b.starts_at < now() - interval '14 days' then
    raise exception 'Docházku zapíšeš od začátku tréninku do 14 dní.';
  end if;
  update public.gym_pt_bookings set attended = p_attended where id = p_id;
end $$;

-- ---------- připomínky, vypršení, úklid (každých 10 min) ----------
create or replace function public.gym_pt_tick()
returns void language plpgsql security definer set search_path = public as $$
declare
  b record;
  L text;
begin
  update public.gym_pt_bookings set status = 'expired' where status = 'pending' and starts_at <= now();
  for b in update public.gym_pt_bookings set reminded_at = now()
            where status = 'confirmed' and reminded_at is null and starts_at > now() and starts_at <= now() + interval '2 hours'
            returning id, gym_id, trainer_id, user_id, starts_at loop
    select coalesce(lang, 'cs') into L from public.profiles where id = b.user_id;
    perform public._notify(b.user_id, 'pt',
      public._l(L, 'Trénink za chvíli', 'Training soon', 'Тренування скоро', 'Тренировка скоро'),
      (select name from public.profiles where id = b.trainer_id) || ' · ' || to_char(b.starts_at at time zone 'Europe/Prague', 'HH24:MI')
        || ' · ' || (select name from public.gyms where id = b.gym_id),
      '/classes');
    select coalesce(lang, 'cs') into L from public.profiles where id = b.trainer_id;
    perform public._notify(b.trainer_id, 'pt',
      public._l(L, 'Trénink za chvíli', 'Training soon', 'Тренування скоро', 'Тренировка скоро'),
      (select name from public.profiles where id = b.user_id) || ' · ' || to_char(b.starts_at at time zone 'Europe/Prague', 'HH24:MI'),
      '/gym-manage/' || b.gym_id || '?tab=treninky');
  end loop;
  delete from public.gym_pt_bookings where starts_at < now() - interval '180 days';
end $$;
revoke execute on function public.gym_pt_tick() from public, anon, authenticated;

-- Kdo odejde z týmu: nabídka zmizí, budoucí tréninky se zruší (s upozorněním)
create or replace function public._pt_staff_gone()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  b record;
begin
  delete from public.gym_pt_offers where gym_id = old.gym_id and trainer_id = old.user_id;
  for b in update public.gym_pt_bookings set status = 'cancelled', cancelled_by = old.user_id, decided_at = now()
            where gym_id = old.gym_id and trainer_id = old.user_id and status in ('pending', 'confirmed') and starts_at > now()
            returning user_id, starts_at loop
    perform public._notify(b.user_id, 'pt',
      public._l((select coalesce(lang, 'cs') from public.profiles where id = b.user_id),
        'Trénink zrušený', 'Training cancelled', 'Тренування скасовано', 'Тренировка отменена'),
      coalesce((select name from public.profiles where id = old.user_id), '?') || ' · ' || public._pt_when(b.starts_at),
      '/classes');
  end loop;
  return old;
end $$;
revoke execute on function public._pt_staff_gone() from public, anon, authenticated;
drop trigger if exists gym_staff_pt_gone on public.gym_staff;
create trigger gym_staff_pt_gone after delete on public.gym_staff for each row execute function public._pt_staff_gone();

-- Testovací režim: konec smaže i osobní tréninky
create or replace function public.admin_gym_test_end(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._admin_level(me) is distinct from 'owner' then raise exception 'Testovací režim má jen hlavní admin.'; end if;
  if not public._gym_test(p_gym) then raise exception 'Tahle posilovna není v testovacím režimu.'; end if;
  delete from public.gym_pt_bookings where gym_id = p_gym;
  delete from public.gym_pt_offers where gym_id = p_gym;
  delete from public.gym_challenges where gym_id = p_gym;     -- + účastníci a odměny (XP se přepočítá)
  delete from public.gym_rankers where gym_id = p_gym;
  delete from public.gym_classes where gym_id = p_gym;        -- + termíny a přihlášky
  delete from public.class_sessions where gym_id = p_gym;
  delete from public.gym_checkins where gym_id = p_gym;
  delete from public.gym_passes where gym_id = p_gym;
  delete from public.gym_members where gym_id = p_gym;
  delete from public.gym_news where gym_id = p_gym;           -- + příjemci cílených novinek
  delete from public.gym_reminder_log where gym_id = p_gym;
  delete from public.gym_staff_invites where gym_id = p_gym;
  delete from public.gym_staff where gym_id = p_gym;
  delete from public.gym_profiles where gym_id = p_gym;
end $$;

-- Statistiky adminů: žádost o osobní trénink je aktivita
create or replace function public._activity_days(p_since date)
returns table (user_id uuid, day date)
language sql stable security definer set search_path = public as $$
  select distinct u, d from (
    select created_by as u, (created_at at time zone 'Europe/Prague')::date as d from public.workouts where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.food_entries where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.water_entries where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.measurements where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.body_measures where created_at >= p_since
    union all select author_id, (created_at at time zone 'Europe/Prague')::date from public.posts where created_at >= p_since
    union all select author_id, (created_at at time zone 'Europe/Prague')::date from public.post_comments where created_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.post_reactions where created_at >= p_since
    union all select sender_id, (created_at at time zone 'Europe/Prague')::date from public.dm_messages where created_at >= p_since
    union all select owner_id, (created_at at time zone 'Europe/Prague')::date from public.meal_plan_items where created_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.class_bookings where created_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.gym_pt_bookings where created_at >= p_since
  ) a(u, d) where u is not null;
$$;
revoke execute on function public._activity_days(date) from public, anon, authenticated;

do $$
begin
  perform cron.schedule('posilka-gym-pt', '*/10 * * * *', 'select public.gym_pt_tick()');
exception when others then
  raise notice 'pg_cron není k dispozici – připomínky osobních tréninků se neposílají (%).', sqlerrm;
end $$;

revoke execute on function public.gym_pt_trainers(uuid), public.gym_pt_free(uuid, uuid, int), public.gym_pt_book(uuid, uuid, timestamptz, int, text),
  public.my_pt(), public.gym_pt_staff(uuid), public.gym_pt_offer_save(uuid, jsonb), public.gym_pt_answer(uuid, boolean, text),
  public.gym_pt_cancel(uuid, text), public.gym_pt_attend(uuid, boolean) from public, anon;
grant execute on function public.gym_pt_trainers(uuid), public.gym_pt_free(uuid, uuid, int), public.gym_pt_book(uuid, uuid, timestamptz, int, text),
  public.my_pt(), public.gym_pt_staff(uuid), public.gym_pt_offer_save(uuid, jsonb), public.gym_pt_answer(uuid, boolean, text),
  public.gym_pt_cancel(uuid, text), public.gym_pt_attend(uuid, boolean) to authenticated;
