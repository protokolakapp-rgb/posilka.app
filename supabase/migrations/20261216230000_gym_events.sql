-- Jednorázové akce posilovny (16. 12. 2026, `docs/ucty-posiloven.md`, fáze 14): seminář, otevřený den, závody, lekce navíc.
-- Akce = gym_classes s `once_at` (jeden termín, žádné opakování), takže přihlašování, náhradníci, připomínka 2 h předem,
-- docházka, Moje lekce i statistiky fungují stejně jako u lekcí. Přihlásit se jde hned (book_days 90), cena je jen text.
-- Nová akce pošle upozornění lidem z posilovny (druh gym_news); přesun času pošle upozornění přihlášeným.

alter table public.gym_classes add column if not exists once_at timestamptz;
alter table public.gym_classes add column if not exists price text check (price is null or char_length(price) <= 120);
alter table public.gym_classes drop constraint if exists gym_classes_book_days_check;
alter table public.gym_classes add constraint gym_classes_book_days_check check (book_days between 1 and 90);
alter table public.gym_classes drop constraint if exists gym_classes_capacity_check;
alter table public.gym_classes add constraint gym_classes_capacity_check check (capacity between 1 and 500);
create index if not exists gym_classes_events_idx on public.gym_classes (gym_id, once_at) where once_at is not null;

-- Oprava: lekce bez trenéra – trenér posilovny dřív prošel kontrolou (null), teď jen majitel a správce
create or replace function public._class_can_manage(p_gym uuid, p_trainer uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public._gym_manager(p_gym, p_user)
      or (public._gym_role(p_gym, p_user) = 'trainer' and p_trainer = p_user), false);
$$;
revoke execute on function public._class_can_manage(uuid, uuid, uuid) from public, anon, authenticated;

-- Termíny: týdenní lekce jako dřív; akce má jediný termín, který se při změně času přesune (i s přihláškami)
create or replace function public._class_generate(p_class uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c public.gym_classes;
  cur public.class_sessions;
  d date;
  t timestamptz;
  r record;
begin
  select * into c from public.gym_classes where id = p_class;
  if not found then return; end if;
  if c.once_at is not null then
    if not c.active then return; end if;
    select * into cur from public.class_sessions where class_id = c.id and cancelled_at is null order by starts_at desc limit 1;
    if cur.id is null then
      if c.once_at > now() then
        insert into public.class_sessions (class_id, gym_id, starts_at, duration_min, capacity, title, trainer_id, room)
        values (c.id, c.gym_id, c.once_at, c.duration_min, c.capacity, c.title, c.trainer_id, c.room)
        on conflict (class_id, starts_at) do update set cancelled_at = null, cancel_reason = null, reminded_at = null,
          duration_min = excluded.duration_min, capacity = excluded.capacity, title = excluded.title, trainer_id = excluded.trainer_id, room = excluded.room;
      end if;
    elsif cur.starts_at > now() then
      update public.class_sessions set starts_at = c.once_at, duration_min = c.duration_min, capacity = c.capacity, title = c.title,
             trainer_id = c.trainer_id, room = c.room, reminded_at = case when cur.starts_at <> c.once_at then null else reminded_at end
       where id = cur.id;
      if cur.starts_at <> c.once_at then
        for r in select b.user_id, coalesce(p.lang, 'cs') as lang from public.class_bookings b join public.profiles p on p.id = b.user_id
                  where b.session_id = cur.id and b.status <> 'cancelled' loop
          perform public._notify(r.user_id, 'classes',
            public._l(r.lang, 'Akce se přesunula', 'Event moved', 'Подію перенесено', 'Событие перенесено'),
            c.title || ' · ' || to_char(c.once_at at time zone 'Europe/Prague', 'FMDD. FMMM. HH24:MI'),
            '/class/' || cur.id);
        end loop;
      end if;
      perform public._class_promote(cur.id);
    end if;
    return;
  end if;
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
revoke execute on function public._class_generate(uuid) from public, anon, authenticated;

-- Řádek termínu: + event (akce) a cena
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
    'opens_at', s.starts_at - make_interval(days => c.book_days),
    'cancel_until', s.starts_at - make_interval(hours => c.cancel_hours),
    'can_manage', public._class_can_manage(s.gym_id, s.trainer_id, p_me),
    'event', c.once_at is not null, 'price', c.price)
  from public.gym_classes c where c.id = s.class_id;
$$;
revoke execute on function public._session_row(uuid, public.class_sessions) from public, anon, authenticated;

-- Týdenní rozvrh ke správě: bez akcí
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
     where c.gym_id = p_gym and c.active and c.once_at is null
     order by c.weekday, c.start_time;
end $$;

-- ---------- akce ----------
-- Nadcházející akce posilovny (i právě probíhající); tým vidí i zrušené
create or replace function public.gym_events(p_gym uuid)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  staff boolean;
begin
  if not public.module_on('clubs', me) or not public._gym_verified(p_gym) then return; end if;
  staff := public._gym_role(p_gym, me) is not null;
  return query
    select public._session_row(me, s) || jsonb_build_object('description', c.description, 'cancel_hours', c.cancel_hours)
      from public.class_sessions s join public.gym_classes c on c.id = s.class_id
     where s.gym_id = p_gym and c.once_at is not null and s.starts_at + make_interval(mins => s.duration_min) > now()
       and (s.cancelled_at is null or staff)
     order by s.starts_at limit 20;
end $$;

-- Akce z mých posiloven (členství nebo „moje posilovna“) v příštích 14 dnech, kam ještě nejdu – pro Přehled
create or replace function public.my_gym_events()
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) or not public.module_on('social', me) then return; end if;
  return query
    select public._session_row(me, s) || jsonb_build_object('gym', jsonb_build_object('id', g.id, 'name', g.name))
      from public.class_sessions s join public.gym_classes c on c.id = s.class_id join public.gyms g on g.id = s.gym_id
     where c.once_at is not null and s.cancelled_at is null and s.starts_at > now() and s.starts_at < now() + interval '14 days'
       and public._gym_verified(s.gym_id) and public._gym_circle(s.gym_id, me) and public._gym_role(s.gym_id, me) is null
       and not exists (select 1 from public.class_bookings b where b.session_id = s.id and b.user_id = me and b.status <> 'cancelled')
     order by s.starts_at limit 5;
end $$;

-- p: {title, description, trainer_id, day 'YYYY-MM-DD', time 'HH:MM', duration_min, capacity, room, price, cancel_hours}
create or replace function public.gym_event_save(p_gym uuid, p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  trainer uuid := nullif(p ->> 'trainer_id', '')::uuid;
  old public.gym_classes;
  id_ uuid := p_id;
  at_ timestamptz;
  sid uuid;
  gname text;
  r record;
begin
  if not public._gym_verified(p_gym) then raise exception 'Akce může mít jen ověřená posilovna.'; end if;
  if public._gym_role(p_gym, me) is null then raise exception 'Akce zakládá jen tým posilovny.'; end if;
  if not public._gym_manager(p_gym, me) then trainer := me; end if;
  if trainer is not null and public._gym_role(p_gym, trainer) is null then raise exception 'Trenér není v týmu posilovny.'; end if;
  begin
    at_ := ((p ->> 'day')::date + (p ->> 'time')::time) at time zone 'Europe/Prague';
  exception when others then
    raise exception 'Datum a čas napiš jako 2026-12-31 a 18:00.';
  end;
  if p_id is not null then
    select * into old from public.gym_classes where id = p_id and gym_id = p_gym and active and once_at is not null;
    if not found then raise exception 'Akce nenalezena.'; end if;
    if not public._class_can_manage(p_gym, old.trainer_id, me) then raise exception 'Tuhle akci upravit nemůžeš.'; end if;
    if old.once_at <= now() then raise exception 'Akce už začala.'; end if;
  else
    if (select count(*) from public.gym_classes where gym_id = p_gym and active and once_at > now()) >= 10 then
      raise exception 'Posilovna může mít najednou nejvýš 10 naplánovaných akcí.';
    end if;
    if (select count(*) from public.gym_classes where gym_id = p_gym and once_at is not null and created_at > now() - interval '1 day') >= 3 then
      raise exception 'Za den jde založit nejvýš 3 akce.';
    end if;
  end if;
  if at_ < now() + interval '1 hour' or at_ > now() + interval '90 days' then
    raise exception 'Akce může začít nejdřív za hodinu a nejpozději za 90 dní.';
  end if;
  begin
    if p_id is null then
      insert into public.gym_classes (gym_id, title, description, trainer_id, weekday, start_time, duration_min, capacity, room, book_days, cancel_hours,
                                      created_by, once_at, price)
      values (p_gym, public._clean_opt(p ->> 'title', 60), public._clean_opt(p ->> 'description', 500), trainer,
              extract(isodow from (p ->> 'day')::date)::int, (p ->> 'time')::time, (p ->> 'duration_min')::int, (p ->> 'capacity')::int,
              public._clean_opt(p ->> 'room', 40), 90, coalesce((p ->> 'cancel_hours')::int, 2), me, at_, public._clean_opt(p ->> 'price', 120))
      returning id into id_;
    else
      update public.gym_classes set title = public._clean_opt(p ->> 'title', 60), description = public._clean_opt(p ->> 'description', 500),
             trainer_id = trainer, weekday = extract(isodow from (p ->> 'day')::date)::int, start_time = (p ->> 'time')::time,
             duration_min = (p ->> 'duration_min')::int, capacity = (p ->> 'capacity')::int, room = public._clean_opt(p ->> 'room', 40),
             cancel_hours = coalesce((p ->> 'cancel_hours')::int, 2), once_at = at_, price = public._clean_opt(p ->> 'price', 120)
       where id = p_id;
    end if;
  exception when check_violation or not_null_violation or invalid_text_representation then
    raise exception 'Zkontroluj akci: název 2–60 znaků, délka 15–240 min, kapacita 1–500.';
  end;
  perform public._class_generate(id_);
  if p_id is null then
    select id into sid from public.class_sessions where class_id = id_ order by starts_at desc limit 1;
    select name into gname from public.gyms where id = p_gym;
    for r in select a.user_id, coalesce(pr.lang, 'cs') as lang from public._gym_audience(p_gym, 'all', me) a join public.profiles pr on pr.id = a.user_id loop
      perform public._notify(r.user_id, 'gym_news',
        public._l(r.lang, gname || ': nová akce', gname || ': new event', gname || ': нова подія', gname || ': новое событие'),
        public._clean_opt(p ->> 'title', 60) || ' · ' || to_char(at_ at time zone 'Europe/Prague', 'FMDD. FMMM. HH24:MI'),
        '/class/' || sid);
    end loop;
  end if;
  return id_;
end $$;

revoke execute on function public.gym_classes_list(uuid), public.gym_events(uuid), public.my_gym_events(), public.gym_event_save(uuid, uuid, jsonb) from public, anon;
grant execute on function public.gym_classes_list(uuid), public.gym_events(uuid), public.my_gym_events(), public.gym_event_save(uuid, uuid, jsonb) to authenticated;
