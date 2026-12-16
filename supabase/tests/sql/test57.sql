\set QUIET 1
-- Statistiky posilovny: gym_stats (návštěvnost, členové, permanentky, lekce, výzvy; trenér jen svoje lekce, bez permanentek)
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555'),
  ('f6666666-6666-6666-6666-666666666666') on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active'),
  ('11111111-0000-0000-0000-000000000002', 'user', 'Neověřená', 'Brno', 'active');
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()), ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now()),
  ('e5555555-5555-5555-5555-555555555555','client','Eva','eva', now()), ('f6666666-6666-6666-6666-666666666666','client','Filip','filip', now())
  on conflict do nothing;
-- Anna majitelka, Cyril trenér, Filip trenér jiné lekce
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'trainer'),
  ('11111111-0000-0000-0000-000000000001', 'f6666666-6666-6666-6666-666666666666', 'trainer'),
  ('11111111-0000-0000-0000-000000000002', 'a1111111-1111-1111-1111-111111111111', 'owner');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now()),
  ('11111111-0000-0000-0000-000000000002', '27074358', null);
-- členové: Bob aktivní (chodí často), Dana aktivní (nechodí), Eva skončila před 5 dny
insert into gym_members (gym_id, user_id, status, joined_at, ended_at) values
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'active', now() - interval '10 days', null),
  ('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', 'active', now() - interval '60 days', null),
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', 'ended', now() - interval '90 days', now() - interval '5 days');
insert into gym_passes (id, gym_id, user_id, kind, title, valid_from, valid_until, entries_total, entries_left) values
  ('33333333-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'time', 'Měsíční', current_date - 10, current_date + 5, null, null),
  ('33333333-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', 'entries', 'Desítka', current_date - 60, null, 10, 0);
-- Bob 9 vstupů za posledních 9 dní v 18:xx, Eva 2 vstupy před 40 dny (předchozí období)
insert into gym_checkins (gym_id, user_id, pass_id, at)
  select '11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', '33333333-0000-0000-0000-000000000001',
         ((current_date - i) + time '18:15') at time zone 'Europe/Prague' from generate_series(1, 9) i;
insert into gym_checkins (gym_id, user_id, at)
  select '11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', now() - interval '40 days' - i * interval '1 hour' from generate_series(1, 2) i;
-- lekce: Cyrilův Kruháč (kapacita 2, 2 proběhlé termíny: plno + 1 náhradník, polovina), Filipova Jóga (kapacita 4, 1 termín, 1 přihlášený)
insert into gym_classes (id, gym_id, title, weekday, start_time, duration_min, capacity, trainer_id) values
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Kruháč', 1, '18:00', 60, 2, 'c3333333-3333-3333-3333-333333333333'),
  ('22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'Jóga', 2, '08:00', 60, 4, 'f6666666-6666-6666-6666-666666666666');
insert into class_sessions (id, class_id, gym_id, starts_at, duration_min, capacity, title, trainer_id, cancelled_at) values
  ('44444444-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() - interval '3 days', 60, 2, 'Kruháč', 'c3333333-3333-3333-3333-333333333333', null),
  ('44444444-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() - interval '10 days', 60, 2, 'Kruháč', 'c3333333-3333-3333-3333-333333333333', null),
  ('44444444-0000-0000-0000-000000000003', '22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', now() - interval '2 days', 60, 4, 'Jóga', 'f6666666-6666-6666-6666-666666666666', null),
  ('44444444-0000-0000-0000-000000000004', '22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', now() - interval '9 days', 60, 4, 'Jóga', 'f6666666-6666-6666-6666-666666666666', now() - interval '10 days'),
  ('44444444-0000-0000-0000-000000000005', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() + interval '2 days', 60, 2, 'Kruháč', 'c3333333-3333-3333-3333-333333333333', null);
insert into class_bookings (session_id, user_id, status) values
  ('44444444-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'booked'),
  ('44444444-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', 'booked'),
  ('44444444-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', 'waitlist'),
  ('44444444-0000-0000-0000-000000000002', 'b2222222-2222-2222-2222-222222222222', 'booked'),
  ('44444444-0000-0000-0000-000000000003', 'b2222222-2222-2222-2222-222222222222', 'booked'),
  ('44444444-0000-0000-0000-000000000005', 'b2222222-2222-2222-2222-222222222222', 'booked');
insert into gym_challenges (id, gym_id, created_by, kind, title, metric, target, starts_on, ends_on) values
  ('55555555-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'personal', 'Prosinec', 'workouts', 12, current_date - 5, current_date + 20);
insert into gym_challenge_members (challenge_id, user_id, completed_at) values
  ('55555555-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', now()),
  ('55555555-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', null);

set role authenticated;
\echo -- majitelka: 30 dní
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select s ->> 'days' as days, s ->> 'role' as role, s -> 'visits' ->> 'total' as visits, s -> 'visits' ->> 'prev' as prev, s -> 'visits' ->> 'people' as people,
       jsonb_array_length(s -> 'visits' -> 'daily') as daily, s -> 'visits' -> 'by_hour' ->> 18 as at18,
       (select sum((x ->> 'n')::int) from jsonb_array_elements(s -> 'visits' -> 'heat') x) as heat
  from gym_stats('11111111-0000-0000-0000-000000000001') s;
select m ->> 'active' as active, m ->> 'joined' as joined, m ->> 'ended' as ended, m -> 'freq' as freq, jsonb_array_length(m -> 'weeks') as weeks
  from (select gym_stats('11111111-0000-0000-0000-000000000001') -> 'members' as m) t;
select p ->> 'active_time' as time_, p ->> 'active_entries' as entries, p ->> 'expiring' as expiring, p ->> 'no_pass' as no_pass, p ->> 'visits_with_pass' as with_pass
  from (select gym_stats('11111111-0000-0000-0000-000000000001') -> 'passes' as p) t;
select c ->> 'held' as held, c ->> 'cancelled' as cancelled, c ->> 'booked' as booked, c ->> 'occupancy' as occ, c ->> 'full' as full_, c ->> 'waitlist' as waitlist,
       c -> 'list' -> 0 ->> 'title' as top, c -> 'list' -> 0 ->> 'occupancy' as top_occ, c -> 'list' -> 0 ->> 'trainer' as top_trainer
  from (select gym_stats('11111111-0000-0000-0000-000000000001') -> 'classes' as c) t;
select x ->> 'count' as challenges, x ->> 'people' as people, x ->> 'completed' as completed
  from (select gym_stats('11111111-0000-0000-0000-000000000001') -> 'challenges' as x) t;
\echo -- 7 dní: 6 vstupů Boba (1.–6. den zpět), 7 dní v řadě
select s -> 'visits' ->> 'total' as visits, jsonb_array_length(s -> 'visits' -> 'daily') as daily from gym_stats('11111111-0000-0000-0000-000000000001', 7) s;
\echo -- trenér Cyril: bez permanentek, jen svoje lekce (Kruháč)
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select s ->> 'role' as role, s -> 'passes' is null or s -> 'passes' = 'null'::jsonb as no_passes, s -> 'classes' ->> 'held' as held,
       (select string_agg(x ->> 'title', ',') from jsonb_array_elements(s -> 'classes' -> 'list') x) as classes
  from gym_stats('11111111-0000-0000-0000-000000000001') s;
\echo -- člen (Bob) statistiky nevidí (1 chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_stats('11111111-0000-0000-0000-000000000001');
\echo -- neověřená posilovna (1 chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_stats('11111111-0000-0000-0000-000000000002');
