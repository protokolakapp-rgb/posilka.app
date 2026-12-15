\set QUIET 1
-- účty posiloven, fáze 2: tým (pozvánky, role, odchod) a novinky (push lidem z posilovny, nahlášení, skrytí)
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into gyms (id, source, name, city, status) values
  ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active'),
  ('11111111-0000-0000-0000-000000000002', 'user', 'Gym Brno', 'Brno', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang, home_gym) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs', null),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'en', '11111111-0000-0000-0000-000000000001'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), 'cs', '11111111-0000-0000-0000-000000000001'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana',null,null, 'cs', null),
  ('e5555555-5555-5555-5555-555555555555','client','Eva','eva', now(), 'cs', '11111111-0000-0000-0000-000000000002') on conflict do nothing;
insert into push_tokens (token, user_id) values ('tB', 'b2222222-2222-2222-2222-222222222222'), ('tC', 'c3333333-3333-3333-3333-333333333333'),
  ('tE', 'e5555555-5555-5555-5555-555555555555');
insert into app_admins (user_id, level) values ('e5555555-5555-5555-5555-555555555555','admin');
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());

set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- majitelka zve: Boba jako správce, Cyrila jako trenéra; neznámá přezdívka, bez profilu v komunitě, sebe (3 chyby)
select gym_staff_invite('11111111-0000-0000-0000-000000000001', '@Bob', 'manager');
select gym_staff_invite('11111111-0000-0000-0000-000000000001', 'cyril', 'trainer');
select gym_staff_invite('11111111-0000-0000-0000-000000000001', 'nikdo', 'trainer');
select gym_staff_invite('11111111-0000-0000-0000-000000000001', 'dana', 'trainer');
select gym_staff_invite('11111111-0000-0000-0000-000000000001', 'anna', 'trainer');
select jsonb_array_length(t -> 'invites') as invites, t ->> 'can_manage' as can_manage from gym_team('11111111-0000-0000-0000-000000000001') t;
reset role;
select title, body, url from push_log where user_id = 'b2222222-2222-2222-2222-222222222222' order by created_at;
set role authenticated;

\echo -- Bob a Cyril pozvánku vidí a přijmou; Cyril zatím nic nespravuje (1 chyba – pozvat nemůže)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select my_gyms() -> 'invites' -> 0 ->> 'role' as bob_invite;
select gym_invite_answer('11111111-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_invite_answer('11111111-0000-0000-0000-000000000001', true);
select gym_staff_invite('11111111-0000-0000-0000-000000000001', 'eva', 'trainer');
\echo -- veřejně jen trenéři; správce vidí celý tým
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select x ->> 'name' as name, x ->> 'role' as role from jsonb_array_elements((gym_team('11111111-0000-0000-0000-000000000001')) -> 'staff') x;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select x ->> 'name' as name, x ->> 'role' as role from jsonb_array_elements((gym_team('11111111-0000-0000-0000-000000000001')) -> 'staff') x;
\echo -- správce Bob nesmí přidat správce ani odebrat majitelku (2 chyby), trenéra odebrat smí jen ... necháme ho
select gym_staff_invite('11111111-0000-0000-0000-000000000001', 'eva', 'manager');
select gym_staff_remove('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111');

\echo -- novinky: správce Bob napíše, push dostane Cyril (má posilovnu jako svou), Eva ne (jiná posilovna), Bob sám ne
select gym_news_create('11111111-0000-0000-0000-000000000001', 'Vánoční otevírací doba', '24.–26. 12. zavřeno') is not null as created;
reset role;
select user_id = 'c3333333-3333-3333-3333-333333333333' as cyril, title, body, url from push_log where kind = 'gym_news';
set role authenticated;
\echo -- trenér Cyril novinku napsat nesmí, prázdný nadpis neprojde, 4. novinka za den ne (3 chyby)
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_news_create('11111111-0000-0000-0000-000000000001', 'Ahoj', null);
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_news_create('11111111-0000-0000-0000-000000000001', ' ', null);
select gym_news_create('11111111-0000-0000-0000-000000000001', 'Druhá', null) is not null as n2;
select gym_news_create('11111111-0000-0000-0000-000000000001', 'Třetí', null) is not null as n3;
select gym_news_create('11111111-0000-0000-0000-000000000001', 'Čtvrtá', null);
\echo -- neověřená posilovna novinky nemá (1 chyba)
reset role;
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000002', 'a1111111-1111-1111-1111-111111111111', 'owner');
set role authenticated;
select gym_news_create('11111111-0000-0000-0000-000000000002', 'Ahoj Brno', null);

\echo -- Cyril vidí novinky a na Přehledu tu nejnovější; Eva ji na Přehledu nemá
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select x ->> 'title' as title, x ->> 'can_delete' as can_delete from gym_news_list('11111111-0000-0000-0000-000000000001') x;
select my_gym_news() -> 'gym' ->> 'name' as gym, my_gym_news() ->> 'title' as latest;
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select my_gym_news() as eva_none;
\echo -- Eva nahlásí Bobovu novinku, admin ji skryje (Bob dostane anglický push)
select report_content('gym_news', (select (x ->> 'id')::uuid from gym_news_list('11111111-0000-0000-0000-000000000001') x where x ->> 'title' = 'Vánoční otevírací doba'), 'spam', 'reklama');
select x.target_kind, x.nick, x.content from mod_queue() x;
select mod_resolve('gym_news', (select target_id from mod_queue() limit 1), 'hide', 'Spam');
select count(*) as visible from gym_news_list('11111111-0000-0000-0000-000000000001') x;
reset role;
select title from push_log where user_id = 'b2222222-2222-2222-2222-222222222222' and kind = 'social';
set role authenticated;

\echo -- smazání: Eva cizí novinku nesmaže (1 chyba), majitelka ano
select gym_news_delete((select (x ->> 'id')::uuid from gym_news_list('11111111-0000-0000-0000-000000000001') x limit 1));
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_news_delete((select (x ->> 'id')::uuid from gym_news_list('11111111-0000-0000-0000-000000000001') x limit 1));
select count(*) as left_news from gym_news_list('11111111-0000-0000-0000-000000000001') x;

\echo -- tým: Cyril odejde sám, jediná majitelka odejít nemůže (1 chyba), majitelka odebere správce Boba
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_staff_remove('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_staff_remove('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111');
select gym_staff_remove('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222');
\echo -- pozvánka odmítnutá a zrušená
select gym_staff_invite('11111111-0000-0000-0000-000000000001', 'eva', 'trainer');
select gym_invite_cancel('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555');
select gym_staff_invite('11111111-0000-0000-0000-000000000001', 'eva', 'trainer');
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select gym_invite_answer('11111111-0000-0000-0000-000000000001', false);
reset role;
select gym_id, user_id, role from gym_staff order by role, user_id;
select count(*) as invites_left from gym_staff_invites;
\echo -- tabulky číst nejde (1 chyba)
set role authenticated;
select count(*) from gym_news;
reset role;
