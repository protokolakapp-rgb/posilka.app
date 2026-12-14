\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()), ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()) on conflict do nothing;
insert into friendships (requester, addressee, status) values ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted');
insert into gyms (id, source, name, city, area, lat, lon, status) values
  ('99999999-0000-0000-0000-000000000001', 'osm', 'Fitness Žižkov', 'Praha 3', null, 50.08, 14.45, 'active'),
  ('99999999-0000-0000-0000-000000000002', 'osm', 'Gym Černý Most', null, 'Praha', 50.106, 14.58, 'active'),
  ('99999999-0000-0000-0000-000000000003', 'osm', 'Bez polohy', 'Brno', null, null, null, 'active'),
  ('99999999-0000-0000-0000-000000000004', 'osm', 'Zmizelá', 'Brno', null, 49.2, 16.6, 'gone'),
  ('99999999-0000-0000-0000-000000000005', 'user', 'Čeká', 'Kolín', null, 50.0, 15.2, 'pending');
update profiles set home_gym = '99999999-0000-0000-0000-000000000001' where id = 'a1111111-1111-1111-1111-111111111111';
update profiles set home_gym = '99999999-0000-0000-0000-000000000002' where id in ('b2222222-2222-2222-2222-222222222222', 'c3333333-3333-3333-3333-333333333333');
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- jen aktivní s polohou; moje posilovna, posilovna přítele (ne cizího Cyrila), obec z adresy nebo dopočítaná
select x->>1 name, x->>2 city, x->>5 home, x->>6 friend from jsonb_array_elements(gyms_map()) x;
\echo -- přítel skryje posilovnu → už ne
reset role; update profiles set privacy = privacy || '{"gym":"me"}' where id = 'b2222222-2222-2222-2222-222222222222'; set role authenticated;
select x->>1 name, x->>6 friend from jsonb_array_elements(gyms_map()) x where x->>1 like 'Gym%';
\echo -- vypnutá komunita, anonym
reset role; update profiles set modules_off = '{social}' where id = 'a1111111-1111-1111-1111-111111111111'; set role authenticated;
select gyms_map();
reset role; set role anon;
select gyms_map();
