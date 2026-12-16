\set QUIET 1
-- Jednorázové akce posilovny: založení s upozorněním, přihlášení, přesun i s přihláškami, náhradník, oprávnění
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444')
  on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), 'cs'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now(), 'en')
  on conflict do nothing;
update profiles set home_gym = '11111111-0000-0000-0000-000000000001' where id = 'd4444444-4444-4444-4444-444444444444';
insert into push_tokens (token, user_id) values ('tC', 'c3333333-3333-3333-3333-333333333333'), ('tD', 'd4444444-4444-4444-4444-444444444444');
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());
insert into gym_members (gym_id, user_id, status) values ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'active');

set role authenticated;
\echo -- Anna založí seminář za 3 dny v 10:00 pro 1 člověka; Cyril (člen) a Dana (moje posilovna) dostanou upozornění
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_event_save('11111111-0000-0000-0000-000000000001', null, jsonb_build_object(
  'title', 'Seminář BJJ s hostem', 'description', 'Host z Brazílie', 'day', _today() + 3, 'time', '10:00', 'duration_min', 120,
  'capacity', 1, 'room', 'Tatami', 'price', '300 Kč', 'cancel_hours', 24)) is not null as created;
\echo -- v týdenním rozvrhu ke správě akce není, v akcích ano
select count(*) as weekly from gym_classes_list('11111111-0000-0000-0000-000000000001');
\echo -- čas v minulosti a za víc než 90 dní neprojde (2 chyby)
select gym_event_save('11111111-0000-0000-0000-000000000001', null, jsonb_build_object('title', 'Staré', 'day', _today() - 1, 'time', '10:00', 'duration_min', 60, 'capacity', 10));
select gym_event_save('11111111-0000-0000-0000-000000000001', null, jsonb_build_object('title', 'Daleko', 'day', _today() + 120, 'time', '10:00', 'duration_min', 60, 'capacity', 10));
reset role;
select user_id = 'c3333333-3333-3333-3333-333333333333' as cyril, title, body from push_log where kind = 'gym_news' order by user_id;
select id as ev_class from gym_classes where once_at is not null \gset
select id as ev_s from class_sessions where class_id = :'ev_class' \gset
select (starts_at at time zone 'Europe/Prague')::time as at_, book_days from class_sessions s join gym_classes c on c.id = s.class_id where s.id = :'ev_s';

set role authenticated;
\echo -- Cyril vidí akci (s cenou) i na Přehledu, přihlásí se; Dana už jen jako náhradník
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select e ->> 'title' as title, e ->> 'event' as event, e ->> 'price' as price, e ->> 'description' as descr from gym_events('11111111-0000-0000-0000-000000000001') e;
select count(*) as home_before from my_gym_events();
select class_book(:'ev_s') as cyril;
select count(*) as home_after from my_gym_events();
\echo -- Cyril jako člen akci založit nemůže (chyba)
select gym_event_save('11111111-0000-0000-0000-000000000001', null, jsonb_build_object('title', 'Moje', 'day', _today() + 3, 'time', '10:00', 'duration_min', 60, 'capacity', 10));
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select class_book(:'ev_s') as dana;

\echo -- trenér Bob založí vlastní akci (povede ji sám), Annin seminář upravit nemůže (chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_event_save('11111111-0000-0000-0000-000000000001', null, jsonb_build_object('title', 'Otevřený trénink', 'day', _today() + 5, 'time', '17:00',
  'duration_min', 90, 'capacity', 20, 'trainer_id', 'a1111111-1111-1111-1111-111111111111')) is not null as bob_event;
select gym_event_save('11111111-0000-0000-0000-000000000001', :'ev_class', jsonb_build_object('title', 'Hack', 'day', _today() + 3, 'time', '10:00', 'duration_min', 60, 'capacity', 10));

\echo -- Anna přesune seminář na 11:00 a zvedne kapacitu na 2: stejný termín, Dana se posune, Cyril dostane „Akce se přesunula“
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_event_save('11111111-0000-0000-0000-000000000001', :'ev_class', jsonb_build_object(
  'title', 'Seminář BJJ s hostem', 'description', 'Host z Brazílie', 'day', _today() + 3, 'time', '11:00', 'duration_min', 120,
  'capacity', 2, 'room', 'Tatami', 'price', '300 Kč', 'cancel_hours', 24)) = :'ev_class' as same;
reset role;
select count(*) as sessions, bool_and(id = :'ev_s') as same_id, max((starts_at at time zone 'Europe/Prague')::time) as at_ from class_sessions where class_id = :'ev_class';
select string_agg(p.name || ':' || b.status, ', ' order by p.name) as bookings from class_bookings b join profiles p on p.id = b.user_id where b.session_id = :'ev_s';
select user_id = 'c3333333-3333-3333-3333-333333333333' as cyril, title from push_log where kind = 'classes' order by created_at, user_id;
select (select trainer_id = 'b2222222-2222-2222-2222-222222222222' from gym_classes where title = 'Otevřený trénink') as bob_leads;
\echo -- noční dopočet termínů akci nesmaže ani nezdvojí
select class_sessions_extend();
select count(*) as sessions, bool_and(id = :'ev_s') as same_id from class_sessions where class_id = :'ev_class';
\echo -- odebrání akce zruší termín s upozorněním
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_class_delete(:'ev_class');
select count(*) filter (where (e ->> 'cancelled')::boolean) as cancelled_for_staff from gym_events('11111111-0000-0000-0000-000000000001') e;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select count(*) as visible_to_member from gym_events('11111111-0000-0000-0000-000000000001') e where e ->> 'title' like 'Seminář%';
reset role;
select count(*) as cancel_push from push_log where kind = 'classes' and title = 'Lekce zrušená';
