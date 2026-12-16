\set QUIET 1
-- Docházka na lekcích: sama ze vstupu, ručně od trenéra, „ostatní nepřišli“, pravidlo proti absencím
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555')
  on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), 'cs'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now(), 'cs'),
  ('e5555555-5555-5555-5555-555555555555','client','Eva','eva', now(), 'cs')
  on conflict do nothing;
insert into push_tokens (token, user_id) values ('tC', 'c3333333-3333-3333-3333-333333333333');
-- Anna majitelka, Bob trenér Kruháče, Eva trenérka jiné lekce; Cyril a Dana členové
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'trainer'),
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());
insert into gym_members (gym_id, user_id, status) values ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'active'),
  ('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', 'active');
insert into gym_classes (id, gym_id, title, weekday, start_time, duration_min, capacity, trainer_id, book_days) values
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Kruháč', 1, '18:00', 60, 10, 'b2222222-2222-2222-2222-222222222222', 14);
-- tři proběhlé termíny (před 1, 3 a 5 dny), jeden právě běží (začal před 20 min) a jeden zítra
insert into class_sessions (id, class_id, gym_id, starts_at, duration_min, capacity, title, trainer_id) values
  ('44444444-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() - interval '1 day', 60, 10, 'Kruháč', 'b2222222-2222-2222-2222-222222222222'),
  ('44444444-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() - interval '3 days', 60, 10, 'Kruháč', 'b2222222-2222-2222-2222-222222222222'),
  ('44444444-0000-0000-0000-000000000003', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() - interval '5 days', 60, 10, 'Kruháč', 'b2222222-2222-2222-2222-222222222222'),
  ('44444444-0000-0000-0000-000000000004', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() - interval '20 minutes', 60, 10, 'Kruháč', 'b2222222-2222-2222-2222-222222222222'),
  ('44444444-0000-0000-0000-000000000005', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() + interval '1 day', 60, 10, 'Kruháč', 'b2222222-2222-2222-2222-222222222222');
insert into class_bookings (session_id, user_id, status)
  select s, u, 'booked' from unnest(array['44444444-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000002',
    '44444444-0000-0000-0000-000000000003', '44444444-0000-0000-0000-000000000004']::uuid[]) s,
    unnest(array['c3333333-3333-3333-3333-333333333333', 'd4444444-4444-4444-4444-444444444444']::uuid[]) u;

\echo -- Dana načte kartu u vstupu teď: na běžící lekci se jí zapíše „přišla“ sama
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_checkin('11111111-0000-0000-0000-000000000001', null, 'd4444444-4444-4444-4444-444444444444') ->> 'result' as checked_in;
reset role;
select user_id = 'd4444444-4444-4444-4444-444444444444' as dana, attended from class_bookings where session_id = '44444444-0000-0000-0000-000000000004' order by user_id;

set role authenticated;
\echo -- majitelka nastaví pravidlo: 2 absence za 30 dní = 7 dní bez přihlašování
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_class_rules_save('11111111-0000-0000-0000-000000000001', 2, 7);
select r ->> 'noshow_limit' as lim, r ->> 'noshow_days' as days, r ->> 'can_edit' as can_edit from gym_class_rules('11111111-0000-0000-0000-000000000001') r;

\echo -- trenér Bob: Cyril včera nepřišel, Dana přišla; předvčerejšek „ostatní nepřišli“ (oba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select class_attendance_set('44444444-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', false);
select class_attendance_set('44444444-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', true);
select class_attendance_rest_absent('44444444-0000-0000-0000-000000000002') as marked_absent;
select (select string_agg((x ->> 'name') || ':' || coalesce(x ->> 'attended', '-') || ':' || (x ->> 'noshows'), ', ' order by x ->> 'name')
          from jsonb_array_elements(s -> 'attendees') x) as attendees, s ->> 'attendance_open' as open_, s ->> 'ended' as ended
  from class_session_get('44444444-0000-0000-0000-000000000001') s;
reset role;
select title, body from push_log where user_id = 'c3333333-3333-3333-3333-333333333333' and kind = 'classes' order by created_at;

set role authenticated;
\echo -- Cyril má 2 absence → přihlásit se nejde (1 chyba, celkem 7), vidí do kdy
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select x ->> 'noshows' as noshows, x ->> 'limit' as lim, (x ->> 'blocked_until')::date = current_date + 6 as until_ok
  from my_class_standing('11111111-0000-0000-0000-000000000001') x;
select class_book('44444444-0000-0000-0000-000000000005');
select s ->> 'my_attended' as my_attended from class_session_get('44444444-0000-0000-0000-000000000001') s;
\echo -- Dana (1 absence) se přihlásí
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select class_book('44444444-0000-0000-0000-000000000005') as dana_books;

\echo -- trenér opraví absenci na „přišel“ → blokace zmizí
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select class_attendance_set('44444444-0000-0000-0000-000000000002', 'c3333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select my_class_standing('11111111-0000-0000-0000-000000000001') ->> 'blocked_until' as blocked_after_fix;
select class_book('44444444-0000-0000-0000-000000000005') as cyril_books;

\echo -- chyby: trenérka cizí lekce (1), člen (1), budoucí lekce (1), „ostatní nepřišli“ u běžící lekce (1), člen pravidlo (1), špatný limit (1)
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select class_attendance_set('44444444-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select class_attendance_set('44444444-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select class_attendance_set('44444444-0000-0000-0000-000000000005', 'd4444444-4444-4444-4444-444444444444', true);
select class_attendance_rest_absent('44444444-0000-0000-0000-000000000004');
select gym_class_rules_save('11111111-0000-0000-0000-000000000001', null, 7);
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_class_rules_save('11111111-0000-0000-0000-000000000001', 1, 7);
