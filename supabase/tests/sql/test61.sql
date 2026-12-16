\set QUIET 1
-- Docházka ve statistikách: gym_attendance_stats (celkem, po lekcích, trenér jen svoje)
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555')
  on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active');
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()), ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now()),
  ('e5555555-5555-5555-5555-555555555555','client','Eva','eva', now())
  on conflict do nothing;
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at, noshow_limit) values ('11111111-0000-0000-0000-000000000001', '27074358', now(), 3);
insert into gym_classes (id, gym_id, title, weekday, start_time, duration_min, capacity, trainer_id) values
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Kruháč', 1, '18:00', 60, 10, 'b2222222-2222-2222-2222-222222222222'),
  ('22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'Jóga', 2, '08:00', 60, 10, null);
-- Kruháč (Bob): proběhlý termín, Cyril přišel, Dana ne, Eva nezapsaná; Jóga: Cyril ne; budoucí Kruháč se nepočítá
insert into class_sessions (id, class_id, gym_id, starts_at, duration_min, capacity, title, trainer_id) values
  ('44444444-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() - interval '2 days', 60, 10, 'Kruháč', 'b2222222-2222-2222-2222-222222222222'),
  ('44444444-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', now() - interval '1 day', 60, 10, 'Jóga', null),
  ('44444444-0000-0000-0000-000000000003', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() + interval '1 day', 60, 10, 'Kruháč', 'b2222222-2222-2222-2222-222222222222');
insert into class_bookings (session_id, user_id, status, attended) values
  ('44444444-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'booked', true),
  ('44444444-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', 'booked', false),
  ('44444444-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', 'booked', null),
  ('44444444-0000-0000-0000-000000000002', 'c3333333-3333-3333-3333-333333333333', 'booked', false),
  ('44444444-0000-0000-0000-000000000003', 'd4444444-4444-4444-4444-444444444444', 'booked', null);

set role authenticated;
\echo -- majitelka: přišli 1, absence 2, nezapsáno 1, 33 %
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select a ->> 'came' came, a ->> 'noshow' noshow, a ->> 'unmarked' unmarked, a ->> 'rate' rate, a ->> 'rule' rule_,
       (select string_agg((x ->> 'title') || ':' || (x ->> 'came') || '/' || (x ->> 'noshow') || '/' || (x ->> 'unmarked'), ', ') from jsonb_array_elements(a -> 'list') x) list
  from gym_attendance_stats('11111111-0000-0000-0000-000000000001') a;
\echo -- trenér Bob: jen Kruháč
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select a ->> 'came' came, a ->> 'noshow' noshow, jsonb_array_length(a -> 'list') classes, a ->> 'can_edit' can_edit from gym_attendance_stats('11111111-0000-0000-0000-000000000001') a;
\echo -- člen nevidí (1 chyba)
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_attendance_stats('11111111-0000-0000-0000-000000000001');
