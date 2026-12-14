\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name) values ('a1111111-1111-1111-1111-111111111111','client','Anna'), ('b2222222-2222-2222-2222-222222222222','client','Bob') on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- uložit, upravit; chyby: prázdné suroviny, špatná surovina, cizí owner
insert into saved_meals (name, servings, items) values ('Ovesná kaše', 2, '[{"name":"Ovesné vločky","grams":80,"kcal":300,"protein":10},{"name":"Mléko","grams":250,"kcal":160}]');
update saved_meals set used_at = now(), name = 'Kaše';
select name, servings, jsonb_array_length(items) n from saved_meals;
insert into saved_meals (name, items) values ('X', '[]');
insert into saved_meals (name, items) values ('X', '[{"name":"","grams":10,"kcal":1}]');
insert into saved_meals (name, items) values ('X', '[{"name":"a","grams":-1,"kcal":1}]');
insert into saved_meals (owner_id, name, items) values ('b2222222-2222-2222-2222-222222222222', 'X', '[{"name":"a","grams":1,"kcal":1}]');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
\echo -- Bob nevidí ani nezmění
select count(*) bob_sees from saved_meals;
update saved_meals set name = 'hack'; delete from saved_meals;
reset role;
select name from saved_meals;
set role anon;
select count(*) from saved_meals;
reset role;
