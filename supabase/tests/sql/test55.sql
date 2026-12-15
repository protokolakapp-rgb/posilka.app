\set QUIET 1
-- testovací režim účtů posiloven: hlavní admin si vezme posilovnu do správy bez IČO, štítek TEST, ukončení smaže data
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Testovací gym', 'Praha', 'active'),
  ('11111111-0000-0000-0000-000000000002', 'user', 'Opravdová', 'Brno', 'active');
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()) on conflict do nothing;
insert into app_admins (user_id, level) values ('a1111111-1111-1111-1111-111111111111', 'owner'), ('b2222222-2222-2222-2222-222222222222', 'admin');
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000002', 'c3333333-3333-3333-3333-333333333333', 'owner');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000002', '27074358', now());

set role authenticated;
\echo -- Anna (hlavní admin) vidí možnost testu, vezme posilovnu; pak je ověřená s příznakem TEST
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select (gym_official('11111111-0000-0000-0000-000000000001')) ->> 'can_test' as can_test,
       (gym_official('11111111-0000-0000-0000-000000000002')) ->> 'can_test' as can_test_real;
select admin_gym_test('11111111-0000-0000-0000-000000000001');
select admin_gym_test('11111111-0000-0000-0000-000000000001');
select o ->> 'my_role' as role, o -> 'official' ->> 'test' as test, o -> 'official' ->> 'ico' as ico from gym_official('11111111-0000-0000-0000-000000000001') o;
select x ->> 'name' as name, x ->> 'verified' as verified, x ->> 'test' as test from jsonb_array_elements(my_gyms() -> 'staff') x;
\echo -- ověřenou posilovnu do testu vzít nejde (1 chyba), běžný admin test nemá (1 chyba)
select admin_gym_test('11111111-0000-0000-0000-000000000002');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select admin_gym_test('11111111-0000-0000-0000-000000000001');
\echo -- správa funguje: člen, novinka; Bob vidí štítek TEST v seznamu
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_join_code('11111111-0000-0000-0000-000000000001', false) is not null as code;
select gym_news_create('11111111-0000-0000-0000-000000000001', 'Ahoj', 'Testovací novinka') is not null as news;
reset role;
insert into gym_members (gym_id, user_id, status, joined_at) values ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'active', now());
set role authenticated;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select (gym_detail('11111111-0000-0000-0000-000000000001')) ->> 'test' as bob_sees_test;
\echo -- ukončení: Bob ne (1 chyba), opravdová posilovna ne (1 chyba), Anna ano → všechno pryč
select admin_gym_test_end('11111111-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select admin_gym_test_end('11111111-0000-0000-0000-000000000002');
select admin_gym_test_end('11111111-0000-0000-0000-000000000001');
reset role;
select (select count(*) from gym_profiles where gym_id = '11111111-0000-0000-0000-000000000001') as profiles,
       (select count(*) from gym_staff where gym_id = '11111111-0000-0000-0000-000000000001') as staff,
       (select count(*) from gym_members where gym_id = '11111111-0000-0000-0000-000000000001') as members,
       (select count(*) from gym_news where gym_id = '11111111-0000-0000-0000-000000000001') as news,
       (select count(*) from gym_profiles where gym_id = '11111111-0000-0000-0000-000000000002') as real_kept;
