\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()), ('d4444444-4444-4444-4444-444444444444','client','Dana',null,null),
  ('e5555555-5555-5555-5555-555555555555','client','Eva','eva', now()) on conflict do nothing;
insert into friendships (requester, addressee, status) values ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted');
insert into app_admins (user_id, level) values ('e5555555-5555-5555-5555-555555555555','admin');
\echo -- migrace hned požádala Overpass (ČR, posilovny) a zapsala import
select count(*) as imports, bool_and(request_id is not null) as has_req from gym_imports;
select url, body->>'data' like '%fitness_centre%' as q_ok, headers->>'User-Agent' like 'Posilka%' as ua from net.calls where url like '%overpass%';
\echo -- dokud odpověď nedoběhla, nic se neděje
select gyms_osm_ingest() as nothing_yet;
\echo -- odpověď: bod s adresou, cesta se středem, bez jména (vynechá), jen značka
insert into net._http_response (id, status_code, content)
select request_id, 200, '{"elements":[
 {"type":"node","id":101,"lat":50.08,"lon":14.45,"tags":{"leisure":"fitness_centre","name":"Fitness Žižkov","addr:city":"Praha","addr:street":"Seifertova","addr:housenumber":"12","website":"https://fit.example.cz","opening_hours":"Mo-Fr 06:00-22:00"}},
 {"type":"way","id":202,"center":{"lat":49.19,"lon":16.6},"tags":{"leisure":"fitness_centre","name":"Gym Brno střed","addr:city":"Brno"}},
 {"type":"node","id":303,"lat":49.0,"lon":15.0,"tags":{"leisure":"fitness_centre"}},
 {"type":"node","id":404,"lat":50.2,"lon":15.8,"tags":{"leisure":"fitness_centre","brand":"Form Factory","addr:city":"Hradec Králové","website":"javascript:alert(1)"}}
]}' from gym_imports;
select gyms_osm_ingest() as ingested;
select name, city, street, source, status, website from gyms order by name;
select found, done_at is not null as done from gym_imports;
select gyms_osm_ingest() as again_nothing;

set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- hledání bez diakritiky, více slov, prázdné = moje a přátel
select x->>'name' as name from gyms_search('zizkov') x;
select x->>'name' as name from gyms_search('gym brno') x;
select count(*) as empty_q from gyms_search('') x;
reset role;
select id as zizkov from gyms where name = 'Fitness Žižkov' \gset
select id as brno from gyms where city = 'Brno' \gset
set role authenticated;
\echo -- moje posilovna + přítel tam cvičí
select set_home_gym(:'zizkov');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select set_home_gym(:'zizkov');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select x->>'name' as name, x->>'friends' as friends, x->>'home' as home from gyms_search('') x;
select (gym_detail(:'zizkov'))->'friend_list'->0->>'name' as friend, (gym_detail(:'zizkov'))->>'members' as members_hidden_under_3;
select person_gym('b2222222-2222-2222-2222-222222222222')->>'name' as bobs_gym;
\echo -- cizí člověk přítele nevidí, profil jen podle soukromí
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select (gym_detail(:'zizkov'))->>'friends' as cyril_friends, person_gym('b2222222-2222-2222-2222-222222222222') as cyril_sees_bob;
\echo -- Bob skryje posilovnu; starší aplikace bez klíče gym ji nezmění
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select update_social_profile('bob', null, '{"level":"public","badges":"friends","workouts":"friends","weight":"me","gym":"me"}', true) \g /dev/null
select update_social_profile('bob', null, '{"level":"public","badges":"friends","workouts":"friends","weight":"me"}', true) \g /dev/null
reset role; select privacy->>'gym' as bob_gym_privacy from profiles where nick = 'bob'; set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select (gym_detail(:'zizkov'))->>'friends' as after_hide, person_gym('b2222222-2222-2222-2222-222222222222') as hidden;
\echo -- hodnocení a vybavení
select gym_rate(:'zizkov', 5);
select gym_rate(:'zizkov', 6);
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_rate(:'zizkov', 3);
select gym_equipment_toggle(:'zizkov', 'rack'); select gym_equipment_toggle(:'zizkov', 'sauna'); select gym_equipment_toggle(:'zizkov', 'sauna');
select gym_equipment_toggle(:'zizkov', 'bazén');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_equipment_toggle(:'zizkov', 'rack');
select d->>'rating' rating, d->>'ratings' n, d->>'my_rating' mine, d->'equipment' eq, d->'my_equipment' my_eq from (select gym_detail(:'zizkov') d) x;
\echo -- bez profilu v komunitě: prohlížet ano, přispívat ne
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select count(*) as dana_search from gyms_search('praha') x;
select gym_rate(:'zizkov', 4);
\echo -- návrh chybějící posilovny
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_suggest('Garáž Gym', null, null);
select gym_suggest('Fitness Zizkov', 'praha', null);
select gym_suggest('www.spam.cz', 'Praha', null);
select gym_suggest('Garáž Gym', 'Kolín', 'Pražská 5') as garaz \gset
select gym_suggest('Druhá', 'Kolín', null) \g /dev/null
select gym_suggest('Třetí', 'Kolín', null) \g /dev/null
select gym_suggest('Čtvrtá', 'Kolín', null);
select x->>'name' as mine_pending, x->>'status' as st from gyms_search('garaz') x;
select set_home_gym(:'garaz');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select count(*) as others_dont_see from gyms_search('garaz') x;
select admin_gyms_pending();
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select x->>'name' as pending, x->'author'->>'nick' as by from admin_gyms_pending() x order by 1;
select admin_gym_review(:'garaz', true);
select admin_gym_review(:'garaz', true);
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select x->>'name' as now_visible from gyms_search('garaz') x;
\echo -- parťák v posilovně: místo = město posilovny, v detailu jen pro toho, kdo vidí skupinu
reset role;
insert into groups (id, name, kind, owner_id, invite_code) values ('99999999-0000-0000-0000-000000000001', 'Parta Žižkov', 'private', 'a1111111-1111-1111-1111-111111111111', 'ZIZKOV01');
insert into group_members (group_id, user_id, role) values ('99999999-0000-0000-0000-000000000001','a1111111-1111-1111-1111-111111111111','owner');
set role authenticated;
select partner_create('99999999-0000-0000-0000-000000000001', 'gym', '{1,3}', '{evening}', null, 'any', 'Nohy', :'zizkov') \g /dev/null
select partner_create('99999999-0000-0000-0000-000000000001', 'gym', '{1}', '{evening}', null, 'any', null, '00000000-0000-0000-0000-000000000000');
select partner_create('99999999-0000-0000-0000-000000000001', 'run', '{2}', '{morning}', 'Stromovka', 'any', null) is not null as old_app_ok;
select x->>'place' place, x->'gym'->>'name' gym from partner_list('99999999-0000-0000-0000-000000000001') x order by 1;
select jsonb_array_length((gym_detail(:'zizkov'))->'partner_ads') as ads_for_member;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select jsonb_array_length((gym_detail(:'zizkov'))->'partner_ads') as ads_for_outsider;
\echo -- vypnutá komunita, anonym, přímý přístup k tabulkám
update profiles set modules_off = '{social}' where id = 'c3333333-3333-3333-3333-333333333333';
select gyms_search('praha');
select count(*) from gyms;
reset role; set role anon;
select gyms_search('praha');
reset role;
\echo -- měsíční obnova: posilovna, která z OSM zmizela, se schová (jen u úplného importu)
select gyms_osm_request() \g /dev/null
insert into net._http_response (id, status_code, content)
select (select request_id from gym_imports order by id desc limit 1), 200,
  jsonb_build_object('elements', jsonb_agg(jsonb_build_object('type','node','id', 1000 + g, 'lat', 50.0, 'lon', 14.0,
     'tags', jsonb_build_object('name', 'Gym ' || g, 'addr:city', 'Praha'))) || '[{"type":"node","id":101,"lat":50.08,"lon":14.45,"tags":{"name":"Fitness Žižkov","addr:city":"Praha"}}]'::jsonb)::text
from generate_series(1, 120) g;
select gyms_osm_ingest() as second_import;
select name, status from gyms where osm_id in (101, 202, 404) order by name;
select status from gyms where name = 'Garáž Gym';
select count(*) as ratings_kept from gym_ratings;
\echo -- chybová odpověď se zapíše a nic nesmaže
select gyms_osm_request() \g /dev/null
insert into net._http_response (id, status_code, content, error_msg) select (select request_id from gym_imports order by id desc limit 1), 429, 'Too many', null;
select gyms_osm_ingest() as failed; select error from gym_imports order by id desc limit 1;
select count(*) filter (where status = 'active') as still_active from gyms;
