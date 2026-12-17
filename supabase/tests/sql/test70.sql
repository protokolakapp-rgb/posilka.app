\set QUIET 1
-- Rozvrh na webu: zapnutí (majitel / správce), veřejná data jen přes klíč a jen pro service_role, bez jmen členů, nový klíč, vypnutí
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob Trenér','bob', now(), 'cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril Člen','cyril', now(), 'cs')
  on conflict do nothing;
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());
insert into gym_classes (id, gym_id, title, weekday, start_time, duration_min, capacity, trainer_id, room)
values ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'BJJ', 1, '18:00', 60, 2, 'b2222222-2222-2222-2222-222222222222', 'Sál A');
insert into class_sessions (id, class_id, gym_id, starts_at, duration_min, capacity, title, trainer_id, room) values
  ('33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() + interval '1 day', 60, 2, 'BJJ', 'b2222222-2222-2222-2222-222222222222', 'Sál A'),
  ('33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() + interval '10 days', 60, 2, 'BJJ', 'b2222222-2222-2222-2222-222222222222', 'Sál A');
insert into class_bookings (session_id, user_id, status) values ('33333333-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'booked');

set role authenticated;
\echo -- trenér vidí stav, ale zapnout nemůže (chyba); majitelka zapne a dostane klíč
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select s ->> 'on' as on_, s ->> 'can_edit' as can_edit, s ->> 'key' is null as no_key from gym_web_settings('11111111-0000-0000-0000-000000000001') s;
select gym_web_set('11111111-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_web_set('11111111-0000-0000-0000-000000000001', true) as k1 \gset
select length(:'k1') as key_len, (select s ->> 'key' from gym_web_settings('11111111-0000-0000-0000-000000000001') s) = :'k1' as same;
\echo -- aplikace veřejná data číst nemůže (chyba)
select gym_web_schedule(:'k1');

reset role;
set role service_role;
\echo -- web: jen lekce na 7 dní, volná místa, trenér, žádný člen; 14 dní ukáže i druhý termín
select x -> 'gym' ->> 'name' as gym, jsonb_array_length(x -> 'sessions') as n, x -> 'sessions' -> 0 ->> 'free' as free,
       x -> 'sessions' -> 0 ->> 'trainer' as trainer, x -> 'sessions' -> 0 ->> 'room' as room, x::text like '%Cyril%' as has_member
  from gym_web_schedule(:'k1') x;
select jsonb_array_length(x -> 'sessions') as n14 from gym_web_schedule(:'k1', 14) x;
select gym_web_schedule('ffffffffffffffffffffffffffffffff') is null as bad_key, gym_web_schedule('nope') is null as junk;
reset role;

\echo -- nový klíč: starý přestane platit; vypnutí: nic
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_web_set('11111111-0000-0000-0000-000000000001', true, true) as k2 \gset
select :'k1' <> :'k2' as rotated;
reset role;
set role service_role;
select gym_web_schedule(:'k1') is null as old_off, gym_web_schedule(:'k2') is not null as new_on;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_web_set('11111111-0000-0000-0000-000000000001', false) is null as off;
reset role;
set role service_role;
select gym_web_schedule(:'k2') is null as after_off;
reset role;
\echo -- anonym nic (chyba)
set role anon;
select gym_web_settings('11111111-0000-0000-0000-000000000001');
reset role;
