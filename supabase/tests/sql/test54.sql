\set QUIET 1
-- Režim Posilovna: gym_dashboard (vstupy, členové, žádosti, končící permanentky, dnešní lekce, výzvy, pozvánky)
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active'),
  ('11111111-0000-0000-0000-000000000002', 'user', 'Neověřená', 'Brno', 'active');
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()), ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now()),
  ('e5555555-5555-5555-5555-555555555555','client','Eva','eva', now()) on conflict do nothing;
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'trainer'),
  ('11111111-0000-0000-0000-000000000002', 'a1111111-1111-1111-1111-111111111111', 'owner');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now()),
  ('11111111-0000-0000-0000-000000000002', '27074358', null);
insert into gym_members (gym_id, user_id, status, joined_at) values
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'active', now()),
  ('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', 'pending', null);
insert into gym_passes (gym_id, user_id, kind, title, valid_until) values
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'time', 'Měsíční', current_date + 3);
insert into gym_checkins (gym_id, user_id, pass_id) select gym_id, user_id, id from gym_passes;
insert into gym_classes (id, gym_id, title, weekday, start_time, duration_min, capacity, trainer_id)
  values ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Kruháč', extract(isodow from current_date)::int, '18:00', 60, 12,
          'c3333333-3333-3333-3333-333333333333');
insert into class_sessions (class_id, gym_id, starts_at, duration_min, capacity, title, trainer_id)
  values ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', (current_date + time '18:00') at time zone 'Europe/Prague', 60, 12, 'Kruháč',
          'c3333333-3333-3333-3333-333333333333');
insert into class_bookings (session_id, user_id, status) select id, 'b2222222-2222-2222-2222-222222222222', 'booked' from class_sessions;
insert into gym_challenges (gym_id, created_by, kind, title, metric, target, starts_on, ends_on)
  values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'personal', 'Leden', 'workouts', 12, current_date, current_date + 29);
insert into gym_staff_invites (gym_id, user_id, role, invited_by) values
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', 'trainer', 'a1111111-1111-1111-1111-111111111111');

set role authenticated;
\echo -- majitelka vidí všechno
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select d -> 'gym' ->> 'name' as gym, d ->> 'role' as role, d ->> 'members' as members, d ->> 'visits_today' as today, d ->> 'visits_week' as week,
       d -> 'last_visits' -> 0 ->> 'name' as last, d -> 'last_visits' -> 0 ->> 'pass' as pass,
       jsonb_array_length(d -> 'pending') as pending, d -> 'pending' -> 0 ->> 'name' as who,
       jsonb_array_length(d -> 'expiring') as expiring, d -> 'expiring' -> 0 ->> 'title' as exp_title,
       d -> 'sessions_today' -> 0 ->> 'title' as session, d -> 'sessions_today' -> 0 ->> 'booked' as booked,
       d -> 'challenges' -> 0 ->> 'title' as challenge, d ->> 'invites' as invites, d ->> 'join_code' as code
  from gym_dashboard('11111111-0000-0000-0000-000000000001') d;
\echo -- neověřená posilovna (1 chyba)
select gym_dashboard('11111111-0000-0000-0000-000000000002');
\echo -- trenér: vstupy, lekce, výzvy; žádosti, permanentky a tým ne
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select d ->> 'role' as role, d ->> 'visits_today' as today, d -> 'pending' is null or d -> 'pending' = 'null' as no_pending,
       d -> 'expiring' = 'null' as no_expiring, d -> 'invites' = 'null' as no_invites, jsonb_array_length(d -> 'sessions_today') as sessions
  from gym_dashboard('11111111-0000-0000-0000-000000000001') d;
\echo -- člen ani cizí ne (2 chyby)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_dashboard('11111111-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select gym_dashboard('11111111-0000-0000-0000-000000000001');
