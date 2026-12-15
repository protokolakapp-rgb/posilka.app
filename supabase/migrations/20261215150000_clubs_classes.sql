-- Účty posiloven, fáze 3 (15. 12. 2026, `docs/ucty-posiloven.md`): rozvrh lekcí s přihlašováním a náhradníky.
-- gym_classes = opakovaná lekce (den v týdnu + čas, Europe/Prague), class_sessions = konkrétní termíny na 4 týdny dopředu
-- (dopočítává je uložení lekce a každou noc pg_cron), class_bookings = přihlášky (přihlášen / náhradník / odhlášen).
-- Lekce spravuje majitel a správce; trenér posilovny jen svoje lekce. Přihlásit se může každý se zapnutým modulem.
-- Připomínka 2 h předem (pg_cron každých 10 min), náhradník se posune sám, zrušená lekce pošle push všem přihlášeným.

create table if not exists public.gym_classes (
  id              uuid primary key default gen_random_uuid(),
  gym_id          uuid not null references public.gyms (id) on delete cascade,
  title           text not null check (char_length(title) between 2 and 60),
  description     text check (description is null or char_length(description) <= 500),
  trainer_id      uuid references public.profiles (id) on delete set null,
  weekday         int not null check (weekday between 1 and 7),          -- 1 = pondělí (ISO)
  start_time      time not null,
  duration_min    int not null check (duration_min between 15 and 240),
  capacity        int not null check (capacity between 1 and 200),
  room            text check (room is null or char_length(room) <= 40),
  book_days       int not null default 7 check (book_days between 1 and 28),   -- přihlásit se jde nejdřív N dní předem
  cancel_hours    int not null default 2 check (cancel_hours between 0 and 48), -- odhlásit se jde nejpozději N hodin předem
  active          boolean not null default true,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists gym_classes_gym_idx on public.gym_classes (gym_id) where active;
create index if not exists gym_classes_trainer_fk_idx on public.gym_classes (trainer_id);
create index if not exists gym_classes_created_by_fk_idx on public.gym_classes (created_by);

create table if not exists public.class_sessions (
  id            uuid primary key default gen_random_uuid(),
  class_id      uuid not null references public.gym_classes (id) on delete cascade,
  gym_id        uuid not null references public.gyms (id) on delete cascade,
  starts_at     timestamptz not null,
  duration_min  int not null,
  capacity      int not null,
  title         text not null,
  trainer_id    uuid references public.profiles (id) on delete set null,
  room          text,
  cancelled_at  timestamptz,
  cancel_reason text,
  reminded_at   timestamptz,
  unique (class_id, starts_at)
);
create index if not exists class_sessions_gym_time_idx on public.class_sessions (gym_id, starts_at);
create index if not exists class_sessions_time_idx on public.class_sessions (starts_at) where cancelled_at is null;
create index if not exists class_sessions_trainer_fk_idx on public.class_sessions (trainer_id);

create table if not exists public.class_bookings (
  session_id  uuid not null references public.class_sessions (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  status      text not null check (status in ('booked', 'waitlist', 'cancelled')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (session_id, user_id)
);
create index if not exists class_bookings_user_idx on public.class_bookings (user_id, status);

alter table public.gym_classes enable row level security;
alter table public.class_sessions enable row level security;
alter table public.class_bookings enable row level security;
revoke all on public.gym_classes, public.class_sessions, public.class_bookings from anon, authenticated;

-- ---------- pomocné ----------
-- Smí člověk spravovat lekci? Majitel a správce všechny, trenér jen svoje.
create or replace function public._class_can_manage(p_gym uuid, p_trainer uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public._gym_manager(p_gym, p_user)
      or (public._gym_role(p_gym, p_user) = 'trainer' and p_trainer = p_user);
$$;

-- Termíny lekce na 4 týdny dopředu. Budoucí termíny bez přihlášek se přepíšou podle lekce (čas, kapacita…),
-- termíny s přihláškami zůstanou, jak byly (personál je může zrušit ručně).
create or replace function public._class_generate(p_class uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c public.gym_classes;
  d date;
  t timestamptz;
begin
  select * into c from public.gym_classes where id = p_class;
  if not found then return; end if;
  delete from public.class_sessions s
   where s.class_id = c.id and s.starts_at > now() and s.cancelled_at is null
     and not exists (select 1 from public.class_bookings b where b.session_id = s.id and b.status <> 'cancelled');
  if not c.active then return; end if;
  for d in select g::date from generate_series(current_date, current_date + 27, interval '1 day') g loop
    if extract(isodow from d) = c.weekday then
      t := (d + c.start_time) at time zone 'Europe/Prague';
      if t > now() then
        insert into public.class_sessions (class_id, gym_id, starts_at, duration_min, capacity, title, trainer_id, room)
        values (c.id, c.gym_id, t, c.duration_min, c.capacity, c.title, c.trainer_id, c.room)
        on conflict (class_id, starts_at) do nothing;
      end if;
    end if;
  end loop;
end $$;

create or replace function public.class_sessions_extend()
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id from public.gym_classes where active loop
    perform public._class_generate(r.id);
  end loop;
  -- staré termíny a přihlášky (po 90 dnech) pryč
  delete from public.class_sessions where starts_at < now() - interval '90 days';
end $$;

-- Řádek termínu pro aplikaci
create or replace function public._session_row(p_me uuid, s public.class_sessions)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'class_id', s.class_id, 'gym_id', s.gym_id, 'starts_at', s.starts_at, 'duration_min', s.duration_min,
    'capacity', s.capacity, 'title', s.title, 'room', s.room, 'cancelled', s.cancelled_at is not null, 'cancel_reason', s.cancel_reason,
    'trainer', (select public._person_mini(p) from public.profiles p where p.id = s.trainer_id),
    'booked', (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked'),
    'waitlist', (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'waitlist'),
    'my_status', (select b.status from public.class_bookings b where b.session_id = s.id and b.user_id = p_me and b.status <> 'cancelled'),
    'my_position', (select count(*) + 1 from public.class_bookings b, public.class_bookings m
                     where m.session_id = s.id and m.user_id = p_me and m.status = 'waitlist'
                       and b.session_id = s.id and b.status = 'waitlist' and b.created_at < m.created_at),
    'opens_at', s.starts_at - make_interval(days => (select c.book_days from public.gym_classes c where c.id = s.class_id)),
    'cancel_until', s.starts_at - make_interval(hours => (select c.cancel_hours from public.gym_classes c where c.id = s.class_id)),
    'can_manage', public._class_can_manage(s.gym_id, s.trainer_id, p_me));
$$;

revoke execute on function public._class_can_manage(uuid, uuid, uuid), public._class_generate(uuid), public.class_sessions_extend(),
  public._session_row(uuid, public.class_sessions) from public, anon, authenticated;

-- ---------- rozvrh ----------
create or replace function public.gym_schedule(p_gym uuid, p_from date, p_days int default 7)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_gyms();
begin
  if not public.module_on('clubs', me) or not public._gym_verified(p_gym) then return; end if;
  return query
    select public._session_row(me, s) from public.class_sessions s
     where s.gym_id = p_gym
       and s.starts_at >= greatest(now() - interval '2 hours', (p_from::timestamp at time zone 'Europe/Prague'))
       and s.starts_at < ((p_from + least(greatest(p_days, 1), 28))::timestamp at time zone 'Europe/Prague')
     order by s.starts_at;
end $$;

create or replace function public.class_session_get(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  s public.class_sessions;
begin
  select * into s from public.class_sessions where id = p_id;
  if not found or not public.module_on('clubs', me) then raise exception 'Lekce nenalezena.'; end if;
  return public._session_row(me, s)
    || jsonb_build_object(
         'gym', (select jsonb_build_object('id', g.id, 'name', g.name) from public.gyms g where g.id = s.gym_id),
         'description', (select c.description from public.gym_classes c where c.id = s.class_id),
         -- seznam přihlášených jen pro toho, kdo lekci spravuje
         'attendees', case when public._class_can_manage(s.gym_id, s.trainer_id, me) then coalesce((
            select jsonb_agg(public._person_mini(p) || jsonb_build_object('status', b.status) order by b.status, b.created_at)
              from public.class_bookings b join public.profiles p on p.id = b.user_id
             where b.session_id = s.id and b.status <> 'cancelled'), '[]'::jsonb) end);
end $$;

-- moje přihlášky (nadcházející)
create or replace function public.my_classes()
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) or not public.module_on('social', me) then return; end if;
  return query
    select public._session_row(me, s) || jsonb_build_object('gym', jsonb_build_object('id', g.id, 'name', g.name))
      from public.class_bookings b join public.class_sessions s on s.id = b.session_id join public.gyms g on g.id = s.gym_id
     where b.user_id = me and b.status in ('booked', 'waitlist') and s.starts_at > now() - interval '1 hour'
     order by s.starts_at limit 30;
end $$;

-- ---------- přihlášení a odhlášení ----------
create or replace function public.class_book(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  s public.class_sessions;
  c public.gym_classes;
  st text;
begin
  select * into s from public.class_sessions where id = p_id for update;
  if not found then raise exception 'Lekce nenalezena.'; end if;
  select * into c from public.gym_classes where id = s.class_id;
  if s.cancelled_at is not null then raise exception 'Lekce je zrušená.'; end if;
  if s.starts_at <= now() then raise exception 'Lekce už začala.'; end if;
  if s.starts_at - make_interval(days => c.book_days) > now() then
    raise exception 'Přihlašování ještě nezačalo.';
  end if;
  if exists (select 1 from public.class_bookings where session_id = p_id and user_id = me and status <> 'cancelled') then
    return (select status from public.class_bookings where session_id = p_id and user_id = me);
  end if;
  if (select count(*) from public.class_bookings b join public.class_sessions x on x.id = b.session_id
       where b.user_id = me and b.status <> 'cancelled' and x.starts_at > now()) >= 20 then
    raise exception 'Přihlášený/á můžeš být nejvýš na 20 lekcí dopředu.';
  end if;
  st := case when (select count(*) from public.class_bookings where session_id = p_id and status = 'booked') < s.capacity
             then 'booked' else 'waitlist' end;
  insert into public.class_bookings (session_id, user_id, status) values (p_id, me, st)
    on conflict (session_id, user_id) do update set status = excluded.status, created_at = now(), updated_at = now();
  return st;
end $$;

-- Posune prvního náhradníka, když je volné místo
create or replace function public._class_promote(p_session uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.class_sessions;
  nxt uuid;
  L text;
begin
  select * into s from public.class_sessions where id = p_session;
  if s.cancelled_at is not null or s.starts_at <= now() then return; end if;
  while (select count(*) from public.class_bookings where session_id = p_session and status = 'booked') < s.capacity loop
    select user_id into nxt from public.class_bookings where session_id = p_session and status = 'waitlist' order by created_at limit 1;
    exit when nxt is null;
    update public.class_bookings set status = 'booked', updated_at = now() where session_id = p_session and user_id = nxt;
    select coalesce(lang, 'cs') into L from public.profiles where id = nxt;
    perform public._notify(nxt, 'classes',
      public._l(L, 'Uvolnilo se místo ✓', 'A spot opened up ✓', 'Звільнилося місце ✓', 'Освободилось место ✓'),
      public._l(L, s.title || ': jsi přihlášený/á.', s.title || ': you are booked in.', s.title || ': тебе записано.', s.title || ': ты записан(а).'),
      '/class/' || p_session);
    nxt := null;
  end loop;
end $$;
revoke execute on function public._class_promote(uuid) from public, anon, authenticated;

create or replace function public.class_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  s public.class_sessions;
  b public.class_bookings;
  hrs int;
begin
  select * into s from public.class_sessions where id = p_id;
  select * into b from public.class_bookings where session_id = p_id and user_id = me and status <> 'cancelled';
  if s.id is null or b.session_id is null then raise exception 'Přihláška nenalezena.'; end if;
  select cancel_hours into hrs from public.gym_classes where id = s.class_id;
  if b.status = 'booked' and s.cancelled_at is null and s.starts_at - make_interval(hours => hrs) < now() then
    raise exception 'Odhlásit se jde nejpozději % h před lekcí.', hrs;
  end if;
  update public.class_bookings set status = 'cancelled', updated_at = now() where session_id = p_id and user_id = me;
  if b.status = 'booked' then perform public._class_promote(p_id); end if;
end $$;

-- ---------- správa lekcí ----------
create or replace function public.gym_classes_list(p_gym uuid)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._gym_role(p_gym, me) is null then raise exception 'Rozvrh spravuje jen tým posilovny.'; end if;
  return query
    select jsonb_build_object('id', c.id, 'title', c.title, 'description', c.description, 'weekday', c.weekday,
             'start_time', to_char(c.start_time, 'HH24:MI'), 'duration_min', c.duration_min, 'capacity', c.capacity, 'room', c.room,
             'book_days', c.book_days, 'cancel_hours', c.cancel_hours,
             'trainer', (select public._person_mini(p) from public.profiles p where p.id = c.trainer_id),
             'can_manage', public._class_can_manage(c.gym_id, c.trainer_id, me))
      from public.gym_classes c
     where c.gym_id = p_gym and c.active
     order by c.weekday, c.start_time;
end $$;

-- p: {title, description, trainer_id, weekday, start_time 'HH:MM', duration_min, capacity, room, book_days, cancel_hours}
create or replace function public.gym_class_save(p_gym uuid, p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  trainer uuid := nullif(p ->> 'trainer_id', '')::uuid;
  old public.gym_classes;
  id_ uuid := p_id;
  t time;
begin
  if not public._gym_verified(p_gym) then raise exception 'Rozvrh může mít jen ověřená posilovna.'; end if;
  if public._gym_role(p_gym, me) is null then raise exception 'Rozvrh spravuje jen tým posilovny.'; end if;
  -- trenér zakládá a upravuje jen svoje lekce
  if not public._gym_manager(p_gym, me) then trainer := me; end if;
  if trainer is not null and public._gym_role(p_gym, trainer) is null then raise exception 'Trenér není v týmu posilovny.'; end if;
  if p_id is not null then
    select * into old from public.gym_classes where id = p_id and gym_id = p_gym and active;
    if not found then raise exception 'Lekce nenalezena.'; end if;
    if not public._class_can_manage(p_gym, old.trainer_id, me) then raise exception 'Tuhle lekci upravit nemůžeš.'; end if;
  elsif (select count(*) from public.gym_classes where gym_id = p_gym and active) >= 100 then
    raise exception 'Posilovna může mít nejvýš 100 lekcí v rozvrhu.';
  end if;
  begin
    t := (p ->> 'start_time')::time;
  exception when others then
    raise exception 'Čas začátku napiš jako 18:00.';
  end;
  begin
    if p_id is null then
      insert into public.gym_classes (gym_id, title, description, trainer_id, weekday, start_time, duration_min, capacity, room, book_days, cancel_hours, created_by)
      values (p_gym, public._clean_opt(p ->> 'title', 60), public._clean_opt(p ->> 'description', 500), trainer,
              (p ->> 'weekday')::int, t, (p ->> 'duration_min')::int, (p ->> 'capacity')::int, public._clean_opt(p ->> 'room', 40),
              coalesce((p ->> 'book_days')::int, 7), coalesce((p ->> 'cancel_hours')::int, 2), me)
      returning id into id_;
    else
      update public.gym_classes set title = public._clean_opt(p ->> 'title', 60), description = public._clean_opt(p ->> 'description', 500),
             trainer_id = trainer, weekday = (p ->> 'weekday')::int, start_time = t, duration_min = (p ->> 'duration_min')::int,
             capacity = (p ->> 'capacity')::int, room = public._clean_opt(p ->> 'room', 40),
             book_days = coalesce((p ->> 'book_days')::int, 7), cancel_hours = coalesce((p ->> 'cancel_hours')::int, 2)
       where id = p_id;
    end if;
  exception when check_violation or not_null_violation or invalid_text_representation then
    raise exception 'Zkontroluj lekci: název 2–60 znaků, den, délka 15–240 min, kapacita 1–200.';
  end;
  perform public._class_generate(id_);
  return id_;
end $$;

-- Zruší jeden termín (personál): přihlášení i náhradníci dostanou push
create or replace function public._session_cancel(p_session uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.class_sessions;
  r record;
begin
  update public.class_sessions set cancelled_at = now(), cancel_reason = public._clean_opt(p_reason, 200)
   where id = p_session and cancelled_at is null returning * into s;
  if s.id is null or s.starts_at <= now() then return; end if;
  for r in select b.user_id, coalesce(p.lang, 'cs') as lang from public.class_bookings b join public.profiles p on p.id = b.user_id
            where b.session_id = p_session and b.status <> 'cancelled' loop
    perform public._notify(r.user_id, 'classes',
      public._l(r.lang, 'Lekce zrušená', 'Class cancelled', 'Заняття скасовано', 'Занятие отменено'),
      s.title || ' · ' || to_char(s.starts_at at time zone 'Europe/Prague', 'DD. MM. HH24:MI') || coalesce(' – ' || s.cancel_reason, ''),
      '/class/' || p_session);
  end loop;
end $$;
revoke execute on function public._session_cancel(uuid, text) from public, anon, authenticated;

create or replace function public.class_session_cancel(p_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s public.class_sessions;
begin
  select * into s from public.class_sessions where id = p_id;
  if not found or not public._class_can_manage(s.gym_id, s.trainer_id, auth.uid()) then raise exception 'Lekce nenalezena.'; end if;
  if s.starts_at <= now() then raise exception 'Lekce už začala.'; end if;
  perform public._session_cancel(p_id, p_reason);
end $$;

-- Lekci z rozvrhu odebrat: budoucí termíny se zruší (s pushem přihlášeným)
create or replace function public.gym_class_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c public.gym_classes;
  r record;
begin
  select * into c from public.gym_classes where id = p_id and active;
  if not found or not public._class_can_manage(c.gym_id, c.trainer_id, auth.uid()) then raise exception 'Lekce nenalezena.'; end if;
  update public.gym_classes set active = false where id = p_id;
  for r in select s.id from public.class_sessions s where s.class_id = p_id and s.starts_at > now() and s.cancelled_at is null loop
    perform public._session_cancel(r.id, null);
  end loop;
  delete from public.class_sessions s where s.class_id = p_id and s.starts_at > now()
     and not exists (select 1 from public.class_bookings b where b.session_id = s.id);
end $$;

-- ---------- připomínky ----------
create or replace function public.class_reminders()
returns void language plpgsql security definer set search_path = public as $$
declare
  s record;
  r record;
begin
  for s in update public.class_sessions set reminded_at = now()
            where cancelled_at is null and reminded_at is null and starts_at > now() and starts_at <= now() + interval '2 hours'
            returning id, title, starts_at, room loop
    for r in select b.user_id, coalesce(p.lang, 'cs') as lang from public.class_bookings b join public.profiles p on p.id = b.user_id
              where b.session_id = s.id and b.status = 'booked' loop
      perform public._notify(r.user_id, 'classes',
        public._l(r.lang, 'Lekce za chvíli', 'Class soon', 'Заняття скоро', 'Занятие скоро'),
        s.title || ' · ' || to_char(s.starts_at at time zone 'Europe/Prague', 'HH24:MI') || coalesce(' · ' || s.room, ''),
        '/class/' || s.id);
    end loop;
  end loop;
end $$;
revoke execute on function public.class_reminders() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('posilka-class-reminders', '*/10 * * * *', 'select public.class_reminders()');
  perform cron.schedule('posilka-class-extend', '23 2 * * *', 'select public.class_sessions_extend()');
exception when others then
  raise notice 'pg_cron není k dispozici – termíny lekcí se dopočítají jen při uložení lekce (%).', sqlerrm;
end $$;

revoke execute on function public.gym_schedule(uuid, date, int), public.class_session_get(uuid), public.my_classes(), public.class_book(uuid),
  public.class_cancel(uuid), public.gym_classes_list(uuid), public.gym_class_save(uuid, uuid, jsonb), public.class_session_cancel(uuid, text),
  public.gym_class_delete(uuid) from public, anon;
grant execute on function public.gym_schedule(uuid, date, int), public.class_session_get(uuid), public.my_classes(), public.class_book(uuid),
  public.class_cancel(uuid), public.gym_classes_list(uuid), public.gym_class_save(uuid, uuid, jsonb), public.class_session_cancel(uuid, text),
  public.gym_class_delete(uuid) to authenticated;
