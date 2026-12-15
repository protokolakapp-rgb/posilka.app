\set QUIET 1
-- účty posiloven, fáze 3: rozvrh lekcí, přihlášky, náhradníci, připomínky, zrušení
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444') on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active'),
  ('11111111-0000-0000-0000-000000000002', 'user', 'Neověřená', 'Brno', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'en'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), 'cs'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now(), 'cs') on conflict do nothing;
insert into push_tokens (token, user_id) values ('tB', 'b2222222-2222-2222-2222-222222222222'), ('tC', 'c3333333-3333-3333-3333-333333333333'),
  ('tD', 'd4444444-4444-4444-4444-444444444444');
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'trainer'),
  ('11111111-0000-0000-0000-000000000002', 'a1111111-1111-1111-1111-111111111111', 'owner');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());

set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- majitelka založí lekci na zítřek 18:00 (kapacita 1) s trenérem Cyrilem → 4 termíny na 4 týdny
select gym_class_save('11111111-0000-0000-0000-000000000001', null,
  jsonb_build_object('title', 'BJJ začátečníci', 'trainer_id', 'c3333333-3333-3333-3333-333333333333',
    'weekday', extract(isodow from current_date + 1)::int, 'start_time', '18:00', 'duration_min', 90, 'capacity', 1, 'room', 'Tatami')) is not null as created;
reset role;
select count(*) as sessions, min(starts_at at time zone 'Europe/Prague')::time as at_local from class_sessions;
set role authenticated;
\echo -- chyby: neověřená posilovna, špatný čas, kapacita 0, trenér mimo tým (4 chyby)
select gym_class_save('11111111-0000-0000-0000-000000000002', null, '{"title":"X","weekday":1,"start_time":"18:00","duration_min":60,"capacity":5}');
select gym_class_save('11111111-0000-0000-0000-000000000001', null, '{"title":"Box","weekday":1,"start_time":"25:99","duration_min":60,"capacity":5}');
select gym_class_save('11111111-0000-0000-0000-000000000001', null, '{"title":"Box","weekday":1,"start_time":"18:00","duration_min":60,"capacity":0}');
select gym_class_save('11111111-0000-0000-0000-000000000001', null, jsonb_build_object('title','Box','weekday',1,'start_time','18:00','duration_min',60,'capacity',5,'trainer_id','b2222222-2222-2222-2222-222222222222'));

\echo -- trenér Cyril založí lekci – trenér je vždycky on; cizí lekce upravit nesmí (1 chyba)
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_class_save('11111111-0000-0000-0000-000000000001', null,
  jsonb_build_object('title', 'Kondice', 'weekday', extract(isodow from current_date + 2)::int, 'start_time', '07:00', 'duration_min', 60, 'capacity', 10,
    'trainer_id', 'a1111111-1111-1111-1111-111111111111')) as cyril_class \gset
select x ->> 'title' as title, x -> 'trainer' ->> 'name' as trainer, x ->> 'can_manage' as can from gym_classes_list('11111111-0000-0000-0000-000000000001') x;
reset role;
update gym_classes set trainer_id = 'a1111111-1111-1111-1111-111111111111' where title = 'Kondice';
set role authenticated;
select gym_class_save('11111111-0000-0000-0000-000000000001', :'cyril_class', '{"title":"Kondice 2","weekday":1,"start_time":"08:00","duration_min":60,"capacity":10}');
reset role;
update gym_classes set trainer_id = 'c3333333-3333-3333-3333-333333333333' where title = 'Kondice';
set role authenticated;

\echo -- rozvrh na týden: Bob vidí 2 termíny, přihlásí se (booked), Dana je náhradnice
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select x ->> 'title' as title, x ->> 'booked' as booked, x ->> 'capacity' as cap from gym_schedule('11111111-0000-0000-0000-000000000001', current_date, 7) x order by x ->> 'starts_at';
select (select x ->> 'id' from gym_schedule('11111111-0000-0000-0000-000000000001', current_date, 7) x where x ->> 'title' = 'BJJ začátečníci') as s1 \gset
select class_book(:'s1') as bob;
select class_book(:'s1') as bob_again;
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select class_book(:'s1') as dana;
select x ->> 'my_status' as st, x ->> 'my_position' as pos, x ->> 'booked' as booked, x ->> 'waitlist' as wl, x -> 'attendees' as attendees_hidden from class_session_get(:'s1') x;
\echo -- termín za 3 týdny: přihlašování ještě nezačalo (1 chyba)
select class_book((select (x ->> 'id')::uuid from gym_schedule('11111111-0000-0000-0000-000000000001', current_date + 20, 7) x where x ->> 'title' = 'BJJ začátečníci' limit 1));
\echo -- trenér Cyril vidí seznam přihlášených
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select a ->> 'name' as name, a ->> 'status' as status from jsonb_array_elements((class_session_get(:'s1')) -> 'attendees') a;
\echo -- Bob se odhlásí → Dana se posune (push), Bob je zase volný
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select class_cancel(:'s1');
reset role;
select p.name, b.status from class_bookings b join profiles p on p.id = b.user_id order by p.name;
select title, body like 'BJJ začátečníci%' as body_ok from push_log where kind = 'classes';
\echo -- moc pozdě na odhlášení (lekce za hodinu, limit 2 h) – 1 chyba; připomínka přijde jen jednou
update class_sessions set starts_at = now() + interval '1 hour' where id = :'s1';
set role authenticated;
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select class_cancel(:'s1');
select count(*) as my_upcoming from my_classes() x;
reset role;
select class_reminders();
select class_reminders();
select title from push_log where kind = 'classes' and user_id = 'd4444444-4444-4444-4444-444444444444' order by created_at;
\echo -- majitelka zruší termín → push přihlášeným; zrušenou lekci nejde objednat (1 chyba)
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select class_session_cancel(:'s1', 'Nemoc trenéra');
reset role;
select count(*) as cancel_push from push_log where kind = 'classes' and title = 'Lekce zrušená';
set role authenticated;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select class_book(:'s1');
\echo -- Bob nesmí rušit ani mazat lekce (2 chyby)
select class_session_cancel(:'s1', null);
select gym_class_delete(:'cyril_class');
\echo -- Cyril svoji lekci smaže: termíny zmizí z rozvrhu
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_class_delete(:'cyril_class');
select count(*) as kondice_left from gym_schedule('11111111-0000-0000-0000-000000000001', current_date, 28) x where x ->> 'title' = 'Kondice' and not (x ->> 'cancelled')::boolean;
\echo -- noční dopočet: doplní jen chybějící termín (testovací termín jsme posunuli), nic nezdvojí
reset role;
select count(*) as before from class_sessions;
select class_sessions_extend();
select count(*) as after from class_sessions;
\echo -- tabulky číst nejde, anon nesmí (2 chyby)
set role authenticated;
select count(*) from class_bookings;
reset role;
set role anon;
select my_classes();
reset role;
