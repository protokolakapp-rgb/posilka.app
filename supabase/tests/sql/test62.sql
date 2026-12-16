\set QUIET 1
-- Osobní tréninky s trenéry posilovny: nabídka, volné časy, žádost, potvrzení, zrušení, docházka, připomínky, odchod z týmu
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
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now(), 'cs')
  on conflict do nothing;
insert into push_tokens (token, user_id) values ('tB', 'b2222222-2222-2222-2222-222222222222'), ('tC', 'c3333333-3333-3333-3333-333333333333'),
  ('tD', 'd4444444-4444-4444-4444-444444444444');
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());
-- Bob zítra v 18:00 vede lekci (hodina) → v tu dobu nemá volno
insert into gym_classes (id, gym_id, title, weekday, start_time, duration_min, capacity, trainer_id, active) values
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Kruháč', 1, '18:00', 60, 10, 'b2222222-2222-2222-2222-222222222222', false);
insert into class_sessions (id, class_id, gym_id, starts_at, duration_min, capacity, title, trainer_id) values
  ('44444444-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001',
   ((_today() + 1) + time '18:00') at time zone 'Europe/Prague', 60, 10, 'Kruháč', 'b2222222-2222-2222-2222-222222222222');

set role authenticated;
\echo -- Bob nabídne tréninky: špatné délky a překryv časů neprojdou (2 chyby), pak každý den 8–20
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_pt_offer_save('11111111-0000-0000-0000-000000000001', '{"durations": [50], "windows": []}');
select gym_pt_offer_save('11111111-0000-0000-0000-000000000001',
  '{"durations": [60], "windows": [{"d": 1, "from": "08:00", "to": "12:00"}, {"d": 1, "from": "11:00", "to": "14:00"}]}');
select gym_pt_offer_save('11111111-0000-0000-0000-000000000001', jsonb_build_object(
  'durations', jsonb_build_array(90, 60), 'price', '800 Kč / hod', 'about', 'Silový trénink a technika', 'lead_hours', 2, 'cancel_hours', 6,
  'windows', (select jsonb_agg(jsonb_build_object('d', d, 'from', '08:00', 'to', '20:00')) from generate_series(1, 7) d)));
select o -> 'offer' -> 'durations' as durations, jsonb_array_length(o -> 'offer' -> 'windows') as windows, o ->> 'all' as all_ from gym_pt_staff('11111111-0000-0000-0000-000000000001') o;
\echo -- sám u sebe rezervovat nemůže (chyba)
select gym_pt_book('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222',
  ((_today() + 1) + time '10:00') at time zone 'Europe/Prague', 60);

\echo -- Cyril vidí Boba a zítra volno 8:00–19:00 kromě lekce (17:30, 18:00, 18:30) = 20 začátků
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select t -> 'trainer' ->> 'name' as trainer, t -> 'durations' as durations, t ->> 'price' as price, jsonb_array_length(t -> 'days') as days
  from gym_pt_trainers('11111111-0000-0000-0000-000000000001') t;
select jsonb_array_length(f -> 'times') as tomorrow from jsonb_array_elements(gym_pt_free('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 60)) f
 where (f ->> 'day')::date = _today() + 1;
\echo -- 45 min Bob nenabízí (chyba); zítra 10:00 na hodinu = žádost
select gym_pt_book('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222',
  ((_today() + 1) + time '10:00') at time zone 'Europe/Prague', 45);
select gym_pt_book('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222',
  ((_today() + 1) + time '10:00') at time zone 'Europe/Prague', 60, 'Chci zlepšit dřep') is not null as booked;

\echo -- Dana: 10:00 i 10:30 už obsazené (2 chyby), 11:00 na 90 min projde; ve volnu pak chybí 9:30–12:00
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select gym_pt_book('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222',
  ((_today() + 1) + time '10:00') at time zone 'Europe/Prague', 60);
select gym_pt_book('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222',
  ((_today() + 1) + time '10:30') at time zone 'Europe/Prague', 60);
select gym_pt_book('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222',
  ((_today() + 1) + time '11:00') at time zone 'Europe/Prague', 90) is not null as booked;
select jsonb_array_length(f -> 'times') as tomorrow from jsonb_array_elements(gym_pt_free('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 60)) f
 where (f ->> 'day')::date = _today() + 1;
reset role;
select id as cyril_b from gym_pt_bookings where user_id = 'c3333333-3333-3333-3333-333333333333' \gset
select id as dana_b from gym_pt_bookings where user_id = 'd4444444-4444-4444-4444-444444444444' \gset
set role authenticated;
\echo -- Dana žádost potvrdit nemůže (chyba)
select gym_pt_answer(:'dana_b', true);

\echo -- Bob vidí obě žádosti se jmény a v my_pt počet čekajících
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select string_agg((b -> 'user' ->> 'name') || ':' || (b ->> 'status') || ':' || (b ->> 'can_answer'), ', ' order by b ->> 'starts_at') as bookings
  from gym_pt_staff('11111111-0000-0000-0000-000000000001') o, jsonb_array_elements(o -> 'bookings') b;
select r -> 'requests' -> 0 ->> 'n' as pending from my_pt() r;
\echo -- Cyrila potvrdí, Daně odmítne s důvodem
select gym_pt_answer(:'cyril_b', true);
select gym_pt_answer(:'dana_b', false, 'Ten den nemůžu');

\echo -- Cyril: trénink potvrzený, jméno sebe v něm nevidí jako trenér (user = null), může zrušit
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select b ->> 'status' as status, b -> 'trainer' ->> 'name' as trainer, b -> 'user' is null or b ->> 'user' is null as no_user,
       b ->> 'can_cancel' as can_cancel, b ->> 'cancel_until' is not null as until from my_pt() r, jsonb_array_elements(r -> 'bookings') b;
reset role;
select user_id = 'c3333333-3333-3333-3333-333333333333' as cyril, title, body from push_log where kind = 'pt' and user_id <> 'b2222222-2222-2222-2222-222222222222' order by created_at;
select count(*) as to_bob from push_log where kind = 'pt' and user_id = 'b2222222-2222-2222-2222-222222222222';

\echo -- potvrzený trénink za 3 h: Cyril už zrušit nemůže (chyba, pravidlo 6 h), Bob ano
insert into gym_pt_bookings (id, gym_id, trainer_id, user_id, starts_at, duration_min, status) values
  ('55555555-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'c3333333-3333-3333-3333-333333333333',
   now() + interval '3 hours', 60, 'confirmed');
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_pt_cancel('55555555-0000-0000-0000-000000000001');
\echo -- zítřejší trénink Cyril zrušit může
select gym_pt_cancel(:'cyril_b', 'Nemoc');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_pt_cancel('55555555-0000-0000-0000-000000000001', 'Školení');
reset role;
select status, reason, cancelled_by = trainer_id as by_trainer from gym_pt_bookings where user_id = 'c3333333-3333-3333-3333-333333333333' order by starts_at;

\echo -- docházka: proběhlý potvrzený trénink, Bob zapíše „nepřišla“; Dana sama zapsat nemůže (chyba)
insert into gym_pt_bookings (id, gym_id, trainer_id, user_id, starts_at, duration_min, status) values
  ('55555555-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'd4444444-4444-4444-4444-444444444444',
   now() - interval '2 hours', 60, 'confirmed'),
  -- čekající žádost, jejíž čas uplynul, a potvrzený trénink za hodinu (připomínka)
  ('55555555-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'd4444444-4444-4444-4444-444444444444',
   now() - interval '10 minutes', 60, 'pending'),
  ('55555555-0000-0000-0000-000000000004', '11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'd4444444-4444-4444-4444-444444444444',
   now() + interval '1 hour', 60, 'confirmed');
set role authenticated;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_pt_attend('55555555-0000-0000-0000-000000000002', false);
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select gym_pt_attend('55555555-0000-0000-0000-000000000002', true);
select string_agg((b ->> 'status') || ':' || coalesce(b ->> 'attended', '-'), ', ' order by b ->> 'starts_at') as dana from my_pt() r, jsonb_array_elements(r -> 'bookings') b;
reset role;
select gym_pt_tick();
select gym_pt_tick();
select (select status from gym_pt_bookings where id = '55555555-0000-0000-0000-000000000003') as old_pending,
       (select count(*) from push_log where kind = 'pt' and title = 'Trénink za chvíli') as reminders;

\echo -- majitelka vidí tréninky všech trenérů; Bob odejde z týmu → nabídka zmizí, budoucí trénink Dany se zruší
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select o ->> 'all' as all_, jsonb_array_length(o -> 'bookings') as n, o -> 'offer' is null or o ->> 'offer' is null as no_offer from gym_pt_staff('11111111-0000-0000-0000-000000000001') o;
select gym_staff_remove('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222');
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select count(*) as trainers from gym_pt_trainers('11111111-0000-0000-0000-000000000001');
reset role;
select status from gym_pt_bookings where id = '55555555-0000-0000-0000-000000000004';
select count(*) as offers from gym_pt_offers;
\echo -- anonym nic (chyba)
set role anon;
select my_pt();
reset role;
