\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at, ranking) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'off'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'off'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), 'off'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana',null, null, 'off') on conflict do nothing;
insert into workouts (client_id, created_by, date, title, exercises)
  select 'b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', current_date, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":50}]';
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- Anna zakládá veřejnou a soukromou; krátký název, 4. skupina → chyby
select create_group('Silový trojboj Brno', 'Dřep, bench, mrtvý tah', 'public', 'trophy') as pub \gset
select create_group('Parta z práce', null, 'private', 'nonsense') as priv \gset
select create_group('X', null, 'public', null);
select create_group('Třetí', null, 'public', null) is not null;
select create_group('Čtvrtá', null, 'public', null);
select (group_get(:'priv'))->>'icon' as icon_fallback, (group_get(:'priv'))->>'invite_code' is not null as owner_sees_code;
\echo -- příspěvek do skupiny jde, nečlen ne
select create_post('text', 'Ahoj partě', null, null, 'friends', '{}', null, :'priv') as ppost \gset
select create_post('text', 'Veřejná skupina', null, null, 'friends', '{}', null, :'pub') as pubpost \gset
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
\echo -- Bob: veřejnou vidí a přidá se; soukromou nevidí, nepřidá se bez kódu, nenapíše; feed skupin není v jeho běžném feedu
select count(*) as bob_list from groups_list(null);
select (group_get(:'pub'))->>'invite_code' as bob_code_before_join;
select count(*) as bob_pub_feed from group_feed(:'pub');
select group_join(:'pub');
select group_get(:'priv');
select group_join(:'priv');
select group_feed(:'priv');
select create_post('text', 'hack', null, null, 'friends', '{}', null, :'priv');
select count(*) as main_feed from feed('public');
\echo -- Bob požádá kódem (soukromá → žádost), feed nevidí (chyba), vidí jen hlavičku; Anna schválí
reset role;
select invite_code as code from groups where id = :'priv' \gset
set role authenticated;
select (group_join_code(lower(:'code')))->>'status' as status;
select group_feed(:'priv');
select (group_get(:'priv'))->>'requested' as requested, (group_get(:'priv'))->>'role' as role;
select count(*) as listed_with_request from groups_list() g where g->>'id' = :'priv';
select group_requests_list(:'priv');
select group_join_code('ZZZZZZZZ');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select (group_get(:'priv'))->>'requests' as pending;
select name from group_requests_list(:'priv');
select group_request_answer(:'priv', 'b2222222-2222-2222-2222-222222222222', true);
select group_request_answer(:'priv', 'b2222222-2222-2222-2222-222222222222', true);
reset role;
select count(*) as push_to_bob from push_log where title like 'Jsi ve skupině%';
set role authenticated;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select count(*) as bob_priv_feed from group_feed(:'priv');
\echo -- žebříček skupiny: Bob (ranking globálně off) je ve skupině vidět; vypne si to
select name, value from group_ranking(:'priv', 'week', 'workouts');
select group_set_ranking(:'priv', false);
select count(*) as after_off from group_ranking(:'priv', 'week', 'workouts') where name = 'Bob';
\echo -- role: Bob nemůže měnit role ani vyhodit Annu; Anna jmenuje Boba adminem
select group_set_role(:'priv', 'a1111111-1111-1111-1111-111111111111', 'member');
select group_kick(:'priv', 'a1111111-1111-1111-1111-111111111111');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select group_set_role(:'priv', 'b2222222-2222-2222-2222-222222222222', 'admin');
select name, role from group_members_list(:'priv');
\echo -- Anna odejde → Bob (admin) je zakladatel
select group_leave(:'priv');
reset role;
select role, (select owner_id from groups where id = :'priv') = 'b2222222-2222-2222-2222-222222222222' as owner_moved from group_members where group_id = :'priv';
set role authenticated;
\echo -- Cyril nahlásí veřejnou skupinu, moderování ji skryje
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select report_content('group', :'pub', 'spam', null);
reset role;
insert into app_admins (user_id, level) values ('c3333333-3333-3333-3333-333333333333','admin') on conflict do nothing;
set role authenticated;
select target_kind, content from mod_queue();
select mod_resolve('group', :'pub', 'hide', 'spam');
select count(*) as visible_after_hide from groups_list('trojboj');
\echo -- Dana mimo komunitu: nic
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select groups_list(null);
\echo -- poslední člen odejde → skupina zanikne
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select group_leave(:'priv');
reset role;
select count(*) as priv_exists from groups where id = :'priv';
