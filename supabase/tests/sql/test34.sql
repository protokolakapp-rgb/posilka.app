\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()) on conflict do nothing;
insert into workouts (id, client_id, created_by, date, title, exercises, created_at) values
  ('11111111-0000-0000-0000-000000000001','a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - 7, 'Nohy', '[{"name":"Dřep","sets":3,"reps":10,"weight":60}]', now() - interval '7 days');
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- nový trénink s různými váhami (řádky za sebou) a délkou; shrnutí seskupí cviky
insert into workouts (id, client_id, created_by, date, title, exercises, duration_min) values
  ('11111111-0000-0000-0000-000000000002','a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date, 'Nohy 2',
   '[{"name":"Dřep","sets":2,"reps":10,"weight":60},{"name":"Dřep","sets":1,"reps":8,"weight":70},{"name":"dřep ","sets":1,"reps":5,"weight":80},{"name":"Výpady","sets":3,"reps":12,"weight":0}]', 52);
reset role;
select s->'exercises' ex, s->'names' names, s->'records' recs, s->'tonnage' t, s->'duration' dur from (select _workout_summary('11111111-0000-0000-0000-000000000002') s) x;
set role authenticated;
\echo -- úprava: autor ano, cizí ne, nesmysly ne
select update_workout('11111111-0000-0000-0000-000000000002', current_date - 1, 'Nohy upravené', 'ok', '[{"name":"Dřep","sets":3,"reps":10,"weight":65}]', null);
select title, date = current_date - 1 as moved, exercises->0->>'weight' w, duration_min from workouts where id = '11111111-0000-0000-0000-000000000002';
select update_workout('11111111-0000-0000-0000-000000000002', current_date + 5, 'x', '', '[{"name":"Dřep","sets":3,"reps":10,"weight":65}]', null);
select update_workout('11111111-0000-0000-0000-000000000002', current_date, 'x', '', '[{"name":"","sets":3,"reps":10}]', null);
select update_workout('11111111-0000-0000-0000-000000000002', current_date, 'x', '', '[]', null);
update workouts set title = 'hack' where id = '11111111-0000-0000-0000-000000000002';
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select update_workout('11111111-0000-0000-0000-000000000002', current_date, 'cizí', '', '[{"name":"Dřep","sets":1,"reps":1,"weight":1}]', null);
\echo -- šablony: vlastní, cizí nevidí, limit 50, vlastník se nezmění
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into workout_templates (name, exercises) values ('Push', '[{"name":"Bench","sets":3,"reps":8,"weight":0},{"name":"Kliky","sets":3,"reps":20,"weight":0}]') returning rest_sec;
insert into workout_templates (name, exercises) values ('Špatná', '[{"name":"Bench","sets":0,"reps":8}]');
update workout_templates set owner_id = 'b2222222-2222-2222-2222-222222222222', rest_sec = 120 where name = 'Push';
select name, rest_sec, owner_id = 'a1111111-1111-1111-1111-111111111111' as still_mine from workout_templates;
insert into workout_templates (name, exercises) select 'T' || g, '[{"name":"Dřep","sets":3,"reps":5,"weight":0}]' from generate_series(1, 49) g;
insert into workout_templates (name, exercises) values ('51.', '[{"name":"Dřep","sets":3,"reps":5,"weight":0}]');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select count(*) as bob_sees from workout_templates;
insert into workout_templates (owner_id, name, exercises) values ('a1111111-1111-1111-1111-111111111111', 'podstrčená', '[{"name":"Dřep","sets":3,"reps":5,"weight":0}]');
reset role; set role anon;
select count(*) from workout_templates;
reset role;
