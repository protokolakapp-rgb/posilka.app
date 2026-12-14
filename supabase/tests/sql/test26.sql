\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()) on conflict do nothing;
insert into friendships (requester, addressee, status) values ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted');
insert into saved_meals (id, owner_id, name, servings, note, items) values
 ('11111111-0000-0000-0000-000000000001','a1111111-1111-1111-1111-111111111111','Pomazánka', 4, 'Smíchej a hotovo.', '[{"name":"Tvaroh","grams":250,"kcal":325,"protein":45,"carbs":10,"fat":11},{"name":"Pažitka","grams":10,"kcal":3}]'),
 ('11111111-0000-0000-0000-000000000002','a1111111-1111-1111-1111-111111111111','Spam', 1, 'koukni na www.spam.cz', '[{"name":"X","grams":10,"kcal":3}]');
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- Anna sdílí recept (přátelé); cizí recept a odkaz v postupu nejdou
select create_post('recipe', 'Rychlá svačina 💪', null, null, 'friends', '{}', '11111111-0000-0000-0000-000000000001') as post \gset
reset role;
select kind, ref->>'title' t, ref->>'servings' s, ref->>'kcal' kcal, ref->>'protein' p, jsonb_array_length(ref->'items') n from posts;
set role authenticated;
select create_post('recipe', null, null, null, 'friends', '{}', '11111111-0000-0000-0000-000000000002');
select create_post('recipe', null, null, null, 'friends', '{}', null);
\echo -- staré volání bez p_meal pořád funguje
select create_post('text', 'Ahoj', null, null, 'friends') is not null as text_ok;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
\echo -- Bob (přítel) vidí a uloží si; úprava Annina receptu příspěvek nemění
select (get_post(:'post'))->'ref'->>'title' as bob_sees;
select save_recipe(:'post') is not null as saved;
select name, servings, note, jsonb_array_length(items) n from saved_meals;
reset role;
select id as textpost from posts where kind = 'text' \gset
set role authenticated;
select save_recipe(:'textpost');
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
\echo -- Cyril (nepřítel) nevidí ani neuloží
select save_recipe(:'post');
reset role;
