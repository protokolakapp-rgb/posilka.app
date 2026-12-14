\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()) on conflict do nothing;
insert into friendships (requester, addressee, status) values ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted');
insert into workouts (client_id, created_by, date, title, exercises)
  select 'a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - g, 'T', '[{"name":"Dřep","sets":3,"reps":10,"weight":60}]' from generate_series(0, 15) g;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- bez postavy: chyba
select create_post('avatar', 'Hele', null, null, 'friends');
\echo -- s postavou: snímek vzhledu, stupně a formy, trénink se nepřilepí
select set_avatar_look('{"skin":"skin_2","hair":"hair_short","hair_color":"hc_brown","top":"top_tee","bg":"bg_plain","acc":"acc_none"}'::jsonb) \g /dev/null
select create_post('avatar', 'Vyrostl jsem', null, null, 'friends') as post \gset
reset role;
select kind, ref->'look'->>'skin' skin, ref->>'stage' stage, ref->>'form' form, workout_id is null no_workout from posts where id = :'post'::uuid;
set role authenticated;
\echo -- přítel vidí, cizí ne
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select count(*) bob_sees from feed('friends') f where f->>'kind' = 'avatar';
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select count(*) cyril_sees from feed('friends') f where f->>'kind' = 'avatar';
\echo -- neznámý druh = obyčejný text
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select create_post('avatarx', 'x', null, null, 'friends') as p2 \gset
reset role;
select kind from posts where id = :'p2'::uuid;
set role authenticated;
reset role;
\echo -- přímý insert s druhem avatar jen přes RPC (tabulka nejde zapsat)
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into posts (author_id, kind, body, visibility) values ('a1111111-1111-1111-1111-111111111111', 'avatar', 'x', 'friends');
reset role;
