\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()) on conflict do nothing;
insert into push_tokens (user_id, token) values ('a1111111-1111-1111-1111-111111111111','ExponentPushToken[anna]');
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select create_group('Běžci', null, 'public', 'walk') as g \gset
\echo -- Anna dá inzerát (dny/časy se vyčistí), nečlen nesmí, limit 3
select partner_create(:'g', 'run', array[3,1,1,9], array['morning','noon'], 'Praha 7', 'beginner', 'Hledám někoho na ranní běh') as ad \gset
select a->'days' days, a->'times' times, a->>'level' lvl from (select partner_list(:'g') a) x;
select partner_create(:'g', 'gym', null, null, null, null, null) is not null, partner_create(:'g', 'bike', null, null, null, null, null) is not null;
select partner_create(:'g', 'swim', null, null, null, null, null);
select partner_interest_toggle(:'ad', null);
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select partner_create(:'g', 'run', null, null, null, null, null);
\echo -- Bob (nečlen veřejné skupiny) vidí a má zájem; push Anně; zájemci vidí jen autor
select count(*) as bob_sees from partner_list(:'g');
select partner_interest_toggle(:'ad', 'Běhám 5 km, rád se přidám') as on;
select partner_interested(:'ad');
reset role;
select count(*) as push_anna from push_log where title like 'Někdo chce trénovat%';
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select name, note, relation from partner_interested(:'ad');
select (a->>'interested')::int as n from (select partner_list(:'g') a) x where a->>'id' = :'ad';
\echo -- Bob zájem zruší; Cyril nemůže zavřít; Anna zavře
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select partner_interest_toggle(:'ad', null) as on;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select partner_close(:'ad');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select partner_close(:'ad');
select count(*) as left_open from partner_list(:'g');
reset role; set role anon;
select partner_list(null);
reset role;
