\set QUIET 1
-- Nahlášení závady: kdo smí hlásit, „taky mi to vadí“, tým vidí jména, změna stavu s upozorněním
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
update profiles set home_gym = '11111111-0000-0000-0000-000000000001' where id = 'd4444444-4444-4444-4444-444444444444';
insert into push_tokens (token, user_id) values ('tA', 'a1111111-1111-1111-1111-111111111111'), ('tC', 'c3333333-3333-3333-3333-333333333333'),
  ('tD', 'd4444444-4444-4444-4444-444444444444');
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());
insert into gym_members (gym_id, user_id, status) values ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'active');

set role authenticated;
\echo -- Cyril (člen) nahlásí pás; Eva (cizí) hlásit nemůže (chyba), odkaz v textu neprojde (chyba), špatný druh (chyba)
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_issue_create('11111111-0000-0000-0000-000000000001', 'equipment', 'Běžecký pás č. 2 nejede', 'Hned po zapnutí se zastaví.') is not null as reported;
select gym_issue_create('11111111-0000-0000-0000-000000000001', 'equipment', 'Viz http://spam.cz', null);
select gym_issue_create('11111111-0000-0000-0000-000000000001', 'rocket', 'Něco', null);
select p ->> 'can_report' as can, jsonb_array_length(p -> 'open') as open_, p -> 'open' -> 0 ->> 'mine' as mine from gym_issues_public('11111111-0000-0000-0000-000000000001') p;
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select gym_issue_create('11111111-0000-0000-0000-000000000001', 'locker', 'Sprcha teče', null);
select p ->> 'can_report' as eva_can from gym_issues_public('11111111-0000-0000-0000-000000000001') p;
reset role;
select id as iss from gym_issues \gset
select title, body from push_log where kind = 'clubs' and user_id = 'a1111111-1111-1111-1111-111111111111';

set role authenticated;
\echo -- Dana (moje posilovna) vidí hlášení bez jména a přidá se; Cyril se k vlastnímu přidat nemůže (chyba)
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select o ->> 'what' as what, o ->> 'user' is null as no_name from gym_issues_public('11111111-0000-0000-0000-000000000001') p, jsonb_array_elements(p -> 'open') o;
select gym_issue_follow(:'iss') as follows;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_issue_follow(:'iss');

\echo -- trenér Bob vidí jméno nahlašovatele i počet přidaných, označí „Řešíme“; Cyril stav měnit nemůže (chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select i -> 'user' ->> 'name' as reporter, i ->> 'followers' as followers, i ->> 'status' as status from gym_issues_staff('11111111-0000-0000-0000-000000000001') i;
select gym_issue_update(:'iss', 'progress', 'Technik přijde ve čtvrtek');
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_issue_update(:'iss', 'resolved');
\echo -- Anna označí opraveno → upozornění Cyrilovi i Daně; hlášení zmizí z otevřených, Cyril ho vidí ve svých vyřízených
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_issue_update(:'iss', 'resolved', 'Vyměněný motor');
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select jsonb_array_length(p -> 'open') as open_, p -> 'mine' -> 0 ->> 'status' as mine_status, p -> 'mine' -> 0 ->> 'staff_note' as note
  from gym_issues_public('11111111-0000-0000-0000-000000000001') p;
\echo -- k vyřízenému se přidat nejde (chyba)
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select gym_issue_follow(:'iss');
reset role;
select user_id = 'c3333333-3333-3333-3333-333333333333' as cyril, title, body from push_log where kind = 'gym_issues' order by created_at, user_id;
\echo -- nejvýš 5 hlášení za den (6. = chyba)
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select count(gym_issue_create('11111111-0000-0000-0000-000000000001', 'cleaning', 'Hlášení ' || g, null)) from generate_series(1, 4) g;
select gym_issue_create('11111111-0000-0000-0000-000000000001', 'cleaning', 'Šesté', null);
reset role;
select count(*) as activity from _activity_days(_today() - 1) where user_id = 'c3333333-3333-3333-3333-333333333333';
\echo -- anonym nic (chyba)
set role anon;
select gym_issues_public('11111111-0000-0000-0000-000000000001');
reset role;
