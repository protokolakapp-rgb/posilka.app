\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
update app_modules set enabled = true where key = 'social';
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()) on conflict do nothing;
select key, enabled from app_modules where key = 'sports';
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- box s koly, sparingem a technikami
insert into workouts (client_id, created_by, title, kind, sport, duration_min, rpe, combat) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','Box','sport','box',60,8,
  '{"rounds":6,"round_min":3,"sparring":3,"techniques":["jab-cross","hák na játra"]}');
reset role; select _workout_summary(id) -> 'combat' as combat from workouts where title = 'Box'; set role authenticated;
\echo -- chyby: neznámý klíč, 60 kol, prázdná technika, combat u posilování (4 chyby)
insert into workouts (client_id, created_by, title, kind, sport, duration_min, combat) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','X','sport','box',30,'{"kola":3}');
insert into workouts (client_id, created_by, title, kind, sport, duration_min, combat) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','X','sport','box',30,'{"rounds":60}');
insert into workouts (client_id, created_by, title, kind, sport, duration_min, combat) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','X','sport','box',30,'{"techniques":[" "]}');
insert into workouts (client_id, created_by, title, exercises, combat) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','X','[{"name":"Dřep","sets":1,"reps":1,"weight":1}]','{"rounds":3}');
\echo -- úprava s koly; stará verze aplikace bez p_combat kola zruší
select update_sport_workout((select id from workouts where title = 'Box'), current_date, 'Box', null, 'box', 45, 7, null, '{"rounds":5,"round_min":3}');
select combat from workouts where title = 'Box';
select update_sport_workout((select id from workouts where title = 'Box'), current_date, 'Box', null, 'box', 45, 7, null);
select combat is null as cleared from workouts where title = 'Box';
\echo -- pásky: Anna BJJ modrý 2 proužky, judo; podvržený user_id se přepíše; špatný pásek (1 chyba)
insert into martial_belts (user_id, art, belt, degree) values ('b2222222-2222-2222-2222-222222222222', 'bjj', 'blue', 2);
insert into martial_belts (art, belt, degree, since) values ('judo', 'orange', 4, '2025-06-01');
insert into martial_belts (art, belt) values ('karate', 'pink');
select art, belt, degree, user_id = 'a1111111-1111-1111-1111-111111111111' as mine from martial_belts order by art;
select * from person_belts('a1111111-1111-1111-1111-111111111111');
\echo -- Bob: tabulku nevidí, cizí pásky jen podle soukromí tréninků (výchozí přátelé → nic)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select count(*) as bob_sees_table from martial_belts;
select count(*) as bob_sees_rpc from person_belts('a1111111-1111-1111-1111-111111111111');
reset role; update profiles set privacy = jsonb_build_object('workouts', 'public') where id = 'a1111111-1111-1111-1111-111111111111'; set role authenticated;
select count(*) as bob_public from person_belts('a1111111-1111-1111-1111-111111111111');
update martial_belts set belt = 'black';
reset role; select count(*) filter (where belt = 'black') as hacked from martial_belts; set role authenticated;
\echo -- zablokovaný nevidí, Anna s vypnutým modulem taky ne
reset role; insert into blocks (blocker_id, blocked_id) values ('a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222'); set role authenticated;
select count(*) as blocked_sees from person_belts('a1111111-1111-1111-1111-111111111111');
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select count(*) as cyril_sees from person_belts('a1111111-1111-1111-1111-111111111111');
reset role; update profiles set modules_off = array['sports'] where id = 'a1111111-1111-1111-1111-111111111111'; set role authenticated;
select count(*) as cyril_sees_off from person_belts('a1111111-1111-1111-1111-111111111111');
\echo -- anonym nic (1 chyba)
reset role; set role anon;
select count(*) from person_belts('a1111111-1111-1111-1111-111111111111');
reset role;
\echo -- sparing v inzerátech: omezení tabulky
select pg_get_constraintdef(oid) like '%sparring%' as sparring_ok from pg_constraint where conname = 'partner_ads_activity_check';
