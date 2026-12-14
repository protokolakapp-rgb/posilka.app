\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name) values ('a1111111-1111-1111-1111-111111111111','client','Anna'), ('b2222222-2222-2222-2222-222222222222','client','Bob') on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- posilování bez délky a náročnosti + box 60 min RPE 8 + běh 45 min 8,5 km
insert into workouts (client_id, created_by, title, exercises) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','Nohy','[{"name":"Dřep","sets":5,"reps":5,"weight":100}]');
insert into workouts (client_id, created_by, title, kind, sport, duration_min, rpe) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','Box','sport','box',60,8);
insert into workouts (client_id, created_by, title, kind, sport, duration_min, rpe, distance_km) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','Běh','sport','run',45,6,8.5);
select title, kind, sport, public._workout_load(duration_min, rpe) as load from workouts order by created_at, title;
\echo -- chyby: sport bez délky, sport s cviky, posilování se sportem, RPE 11, divný klíč sportu (5 chyb)
insert into workouts (client_id, created_by, title, kind, sport) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','X','sport','box');
insert into workouts (client_id, created_by, title, kind, sport, duration_min, exercises) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','X','sport','box',30,'[{"name":"Dřep","sets":1,"reps":1,"weight":1}]');
insert into workouts (client_id, created_by, title, sport, exercises) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','X','box','[{"name":"Dřep","sets":1,"reps":1,"weight":1}]');
insert into workouts (client_id, created_by, title, kind, sport, duration_min, rpe) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','X','sport','box',30,11);
insert into workouts (client_id, created_by, title, kind, sport, duration_min) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','X','sport','Box!',30);
\echo -- úprava: sport přes update_sport_workout, posilování přes update_workout (i stará verze bez p_rpe); sport přes update_workout ne (1 chyba)
select update_sport_workout((select id from workouts where title = 'Box'), current_date, 'Box – sparing', null, 'box', 90, 9, null);
select update_workout(p_id => (select id from workouts where title = 'Nohy'), p_date => current_date, p_title => 'Nohy', p_note => null,
  p_exercises => '[{"name":"Dřep","sets":5,"reps":5,"weight":105}]'::jsonb, p_duration => 50, p_rpe => 7);
select update_workout(p_id => (select id from workouts where title = 'Nohy'), p_date => current_date, p_title => 'Nohy', p_note => 'stará appka',
  p_exercises => '[{"name":"Dřep","sets":5,"reps":5,"weight":105}]'::jsonb, p_duration => null);
select update_workout((select id from workouts where title = 'Běh'), current_date, 'Běh', null, '[]'::jsonb, 30);
select title, duration_min, rpe, public._workout_load(duration_min, rpe) as load, note from workouts order by title;
\echo -- Bob cizí trénink neupraví (1 chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select update_sport_workout((select id from workouts where title = 'Běh'), current_date, 'hack', null, 'run', 10, 1, null);
reset role;
\echo -- metriky: zátěž 50×7 + 90×9 + 45×6 = 1430, minuty 50 + 90 + 45 = 185, tréninky 3, tuny jen z posilování
select public._metric_value('a1111111-1111-1111-1111-111111111111', 'load', current_date - 7, current_date) as load,
       public._metric_value('a1111111-1111-1111-1111-111111111111', 'minutes', current_date - 7, current_date) as minutes,
       public._metric_value('a1111111-1111-1111-1111-111111111111', 'workouts', current_date - 7, current_date) as workouts,
       public._metric_value('a1111111-1111-1111-1111-111111111111', 'tonnage', current_date - 7, current_date) as tonnage,
       public._rank_value('a1111111-1111-1111-1111-111111111111', 'load', 'week', current_date - 7, current_date) as rank_load;
\echo -- shrnutí pro feed
select _workout_summary(id) - 'date' from workouts where title = 'Běh';
\echo -- výzva se zátěží projde, neznámá metrika ne (1 chyba)
insert into group_challenges (creator_id, title, metric, target, starts_on, ends_on, visibility)
  select 'a1111111-1111-1111-1111-111111111111', 'Zátěž', 'load', 3000, current_date, current_date + 7, 'friends';
insert into group_challenges (creator_id, title, metric, target, starts_on, ends_on, visibility)
  select 'a1111111-1111-1111-1111-111111111111', 'X', 'kroky', 3000, current_date, current_date + 7, 'friends';
select count(*) as challenges from group_challenges;
