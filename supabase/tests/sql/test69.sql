\set QUIET 1
-- Víc poboček: propojení (jen majitel obou, testovací zvlášť), permanentka do všech poboček (vstup v jiné pobočce = členství),
-- statistiky / souhrn / export za síť (jen kdo spravuje všechny pobočky), odpojení
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555')
  on conflict do nothing;
insert into gyms (id, source, name, city, status) values
  ('11111111-0000-0000-0000-000000000001', 'user', 'Fit Vinohrady', 'Praha', 'active'),
  ('11111111-0000-0000-0000-000000000002', 'user', 'Fit Karlín', 'Praha', 'active'),
  ('11111111-0000-0000-0000-000000000003', 'user', 'Fit Test', 'Brno', 'active'),
  ('11111111-0000-0000-0000-000000000004', 'user', 'Bobova posilovna', 'Brno', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), 'cs'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now(), 'cs'),
  ('e5555555-5555-5555-5555-555555555555','client','Mia','mia', now(), 'cs')
  on conflict do nothing;
insert into push_tokens (token, user_id) values ('tC', 'c3333333-3333-3333-3333-333333333333');
insert into gym_staff (gym_id, user_id, role) values
  ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000002', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000003', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000004', 'b2222222-2222-2222-2222-222222222222', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', 'manager');
insert into gym_profiles (gym_id, ico, verified_at, test) values
  ('11111111-0000-0000-0000-000000000001', '27074358', now() - interval '40 days', false),
  ('11111111-0000-0000-0000-000000000002', '27074358', now() - interval '40 days', false),
  ('11111111-0000-0000-0000-000000000003', null, now(), true),
  ('11111111-0000-0000-0000-000000000004', '25596641', now(), false);
insert into gym_members (gym_id, user_id, status, joined_at, token) values
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'active', now() - interval '20 days', 'cccccccccccccccccccccccccccccccc'),
  ('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', 'active', now() - interval '10 days', 'dddddddddddddddddddddddddddddddd');
insert into gym_passes (gym_id, user_id, kind, title, entries_total, entries_left, network, created_by) values
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'entries', 'Síť 10', 10, 10, true, 'a1111111-1111-1111-1111-111111111111'),
  ('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', 'entries', 'Jen Vinohrady', 10, 10, false, 'a1111111-1111-1111-1111-111111111111');

set role authenticated;
\echo -- propojení: Bob není majitel obou (chyba), Anna ano; podruhé (chyba); s testovací (chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_network_link('11111111-0000-0000-0000-000000000004', '11111111-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_network_link('11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002') is not null as linked;
select gym_network_link('11111111-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001');
select gym_network_link('11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000003');
select n ->> 'name' as name, jsonb_array_length(n -> 'branches') as branches, n ->> 'all_mine' as all_mine, n ->> 'can_edit' as can_edit,
       jsonb_array_length(n -> 'candidates') as candidates
  from gym_network('11111111-0000-0000-0000-000000000001') n;
select gym_network_rename('11111111-0000-0000-0000-000000000001', 'Fit síť') \g /dev/null
\echo -- správkyně jen Vinohrad: vidí síť, ale ne celou; přejmenovat nemůže (chyba)
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select n ->> 'name' as name, n ->> 'all_mine' as all_mine, n ->> 'can_edit' as can_edit, n -> 'candidates' = 'null'::jsonb as no_candidates
  from gym_network('11111111-0000-0000-0000-000000000001') n;
select gym_network_rename('11111111-0000-0000-0000-000000000001', 'Moje');
\echo -- člen: další pobočky v detailu
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select b -> 0 ->> 'name' as other_branch, jsonb_array_length(b) as n from gym_branches('11111111-0000-0000-0000-000000000001') b;

\echo -- Karlín: Cyrilova karta z Vinohrad se síťovou permanentkou projde a Cyril je členem Karlína; Dana bez ní ne (chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select r ->> 'result' as cyril, r -> 'pass' ->> 'entries_left' as left_, r -> 'pass' ->> 'from_gym' as from_gym
  from gym_checkin('11111111-0000-0000-0000-000000000002', 'posilka://clen/cccccccccccccccccccccccccccccccc') r;
select gym_checkin('11111111-0000-0000-0000-000000000002', 'dddddddddddddddddddddddddddddddd');
reset role;
select g.name, m.status from gym_members m join gyms g on g.id = m.gym_id where m.user_id = 'c3333333-3333-3333-3333-333333333333' order by g.name;
select title like 'Fit Karlín: jsi členem i této pobočky' as joined_push from push_log where kind = 'clubs' and title like 'Fit Karlín%';
\echo -- karta Cyrila v Karlíně ukazuje síťovou permanentku z Vinohrad; nová permanentka do všech poboček
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select p -> 0 ->> 'title' as title, p -> 0 ->> 'network' as network, p -> 0 ->> 'from_gym' as from_gym
  from (select gym_membership('11111111-0000-0000-0000-000000000002') -> 'passes' as p) x;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_pass_add('11111111-0000-0000-0000-000000000002', 'c3333333-3333-3333-3333-333333333333',
  '{"kind": "time", "title": "Měsíc síť", "valid_until": "2099-01-01", "network": true}') is not null as added;
reset role;
select title, network from gym_passes where title = 'Měsíc síť';

\echo -- statistiky za síť: lidé jednou (Cyril je ve dvou pobočkách), správkyně jedné pobočky ne (chyba); starý tvar volání funguje
set role authenticated;
select s ->> 'gym' as gym, s ->> 'branches' as branches, s -> 'visits' ->> 'total' as visits, s -> 'members' ->> 'active' as active,
       s -> 'members' ->> 'joined' as joined
  from gym_stats('11111111-0000-0000-0000-000000000001', 30, true) s;
select s -> 'members' ->> 'active' as karlin_active from gym_stats('11111111-0000-0000-0000-000000000002', 30) s;
select a ->> 'can_edit' as can_edit from gym_attendance_stats('11111111-0000-0000-0000-000000000001', 30, true) a;
select s ->> 'network' as network, jsonb_array_length(s -> 'branches') as branches, s -> 'data' -> 'members' ->> 'active' as active
  from gym_month_summary('11111111-0000-0000-0000-000000000001', null, true) s;
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select gym_stats('11111111-0000-0000-0000-000000000001', 30, true);
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_export_link('11111111-0000-0000-0000-000000000001', 'members', null, null, true) as tok \gset
reset role;
set role service_role;
\echo -- export za síť: sloupec Pobočka, Cyril v obou pobočkách
select x ->> 'filename' like 'posilka-sit-clenove-%' as fname, x ->> 'csv' as csv from gym_export_take(:'tok') x;
reset role;

\echo -- odpojení Karlína: síť zanikne, karta z Vinohrad v Karlíně už neplatí (chyba)
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_network_leave('11111111-0000-0000-0000-000000000002');
reset role;
select (select count(*) from gym_networks) as networks, (select count(network_id) from gym_profiles) as linked;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_kiosk_checkin('11111111-0000-0000-0000-000000000002', 'dddddddddddddddddddddddddddddddd');
\echo -- anonym nic (chyba)
reset role;
set role anon;
select gym_network('11111111-0000-0000-0000-000000000001');
reset role;
