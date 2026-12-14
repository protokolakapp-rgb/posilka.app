\set QUIET 1
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
\echo == pomocné výpočty sérií (jako admin)
\echo -- dny {dnes, včera, -3, -4} s jedním žolíkem (4):
select public._day_streak_joker(array[current_date, current_date-1, current_date-3, current_date-4]);
\echo -- dnes nic, {včera, předevčírem} (2):
select public._day_streak_joker(array[current_date-1, current_date-2]);
\echo -- prázdné (0):
select public._day_streak_joker('{}'::date[]);
\echo -- týdny: tento, minulý, předminulý (3); jen minulý a předminulý (2); díra (1):
select public._week_streak(array[date_trunc('week',current_date)::date, date_trunc('week',current_date)::date-7, date_trunc('week',current_date)::date-14]),
       public._week_streak(array[date_trunc('week',current_date)::date-7, date_trunc('week',current_date)::date-14]),
       public._week_streak(array[date_trunc('week',current_date)::date, date_trunc('week',current_date)::date-14]);
set role authenticated;
\echo == Jana trénuje (odznaky přes trigger)
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into workouts (client_id, date, title, exercises) values
  (auth.uid(), date_trunc('week',current_date)::date-14, 'A', '[{"name":"Dřep","sets":5,"reps":5,"weight":100}]'),
  (auth.uid(), date_trunc('week',current_date)::date-13, 'B', '[{"name":"Bench press","sets":5,"reps":5,"weight":60}]'),
  (auth.uid(), date_trunc('week',current_date)::date-7,  'C', '[{"name":"Dřep","sets":5,"reps":5,"weight":105}]'),
  (auth.uid(), date_trunc('week',current_date)::date-6,  'D', '[{"name":"Mrtvý tah","sets":3,"reps":5,"weight":110}]');
\echo -- získané (first_workout 1, records 1, streak_weeks 1, tonnage 1):
select key, tier from achievements_earned order by key, tier;
\echo -- ukazatele (série 2 týdny, tuny, rekordy 1, cviky 3):
select m->'streak_weeks' as serie, m->'tonnage' as kg, m->'records' as rekordy, m->'variety' as cviky
  from (select achievement_progress(auth.uid())->'metrics' m) x;
\echo -- Jana nesmí zapsat odznak (chyba):
insert into achievements_earned (client_id, key, tier) values (auth.uid(), 'tonnage', 4);
\echo -- Jana nesmí volat výpočet přímo (chyba):
select evaluate_achievements(auth.uid());
\echo -- refresh vrátí neviděné (4), po označení 0:
select count(*) from refresh_achievements();
select mark_achievements_seen(array(select id from achievements_earned));
select count(*) from refresh_achievements();
\echo == vlastní váha: měření 70 kg → dřep 105 ≥ 70, bench 60 < 70, MT 110 ≥ 105 → 2
insert into measurements (client_id, weight) values (auth.uid(), 70);
select (achievement_progress(auth.uid())->'metrics'->>'bodyweight') as vlastni_vaha;
\echo == jídlo, voda, cíle
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select kcal from set_nutrition_goals('22222222-2222-2222-2222-222222222222', 2000, 100, 200, 70, 30, 50, 2000);
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into food_entries (client_id, date, meal, name, grams, kcal, protein) values
  (auth.uid(), current_date,   'obed', 'x', 100, 2000, 120),
  (auth.uid(), current_date-1, 'obed', 'x', 100, 1950, 90),
  (auth.uid(), current_date-2, 'obed', 'x', 100, 2100, 110);
insert into food_entries (client_id, meal, name, grams, kcal, barcode, scanned) values (auth.uid(), 'svacina', 'Tvaroh', 250, 325, '8594001040209', true);
insert into water_entries (client_id, date, ml) values (auth.uid(), current_date, 2000), (auth.uid(), current_date-1, 2500), (auth.uid(), current_date-2, 1000);
\echo -- jídlo 3 dny v řadě, bílkoviny 2 dny, voda 2 dny (žolík za −2 jen když týden…), skener 1:
select m->'food_streak' jidlo, m->'protein_days' bilk, m->'water_streak' voda, m->'scanner' sken
  from (select achievement_progress(auth.uid())->'metrics' m) x;
\echo -- odznak Zapisovatel (food_streak 1) přidělen:
select key, tier from achievements_earned where key = 'food_streak';
\echo == termíny: 3 proběhlé potvrzené, pak zrušení trenérem (nepočítá se), pak zrušení klientem (0)
reset role;
insert into sessions (trainer_id, client_id, start_at, status, proposed_by) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222', now()-interval '10 days','confirmed','11111111-1111-1111-1111-111111111111'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222', now()-interval '8 days','confirmed','11111111-1111-1111-1111-111111111111'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222', now()-interval '6 days','confirmed','11111111-1111-1111-1111-111111111111'),
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222', now()-interval '4 days','cancelled','11111111-1111-1111-1111-111111111111');
update sessions set cancelled_by = trainer_id where status = 'cancelled';
set role authenticated; select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
\echo -- proběhlé 3, bez výmluv 3:
select m->'sessions_done' prob, m->'no_excuses' bez from (select achievement_progress(auth.uid())->'metrics' m) x;
reset role;
insert into sessions (trainer_id, client_id, start_at, status, proposed_by, cancelled_by) values
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222', now()-interval '2 days','cancelled','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222');
set role authenticated; select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
\echo -- po zrušení klientem bez výmluv 0:
select achievement_progress(auth.uid())->'metrics'->'no_excuses';
\echo -- zrušení přes set_session_status zapíše, kdo rušil:
reset role;
insert into sessions (id, trainer_id, client_id, start_at, status, proposed_by) values
  ('bbbbbbbb-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222', now()+interval '1 day','confirmed','11111111-1111-1111-1111-111111111111');
set role authenticated; select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select status, cancelled_by = auth.uid() as zrusila_jana from set_session_status('bbbbbbbb-0000-0000-0000-000000000001', 'cancelled');
\echo == trenér zapíše Janě trénink → odznaky se počítají Janě
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into workouts (client_id, title, exercises) values ('22222222-2222-2222-2222-222222222222', 'E', '[{"name":"Dřep","sets":5,"reps":5,"weight":110}]');
\echo -- trenér vidí postup Jany (rekordy 2):
select achievement_progress('22222222-2222-2222-2222-222222222222')->'metrics'->'records';
\echo -- trenér nemá vlastní odznaky (refresh vrátí 0):
select count(*) from refresh_achievements();
\echo == cizí trenér U a Bob nevidí Janin postup (chyby), ani odznaky (0)
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
select achievement_progress('22222222-2222-2222-2222-222222222222');
select count(*) from achievements_earned;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select achievement_progress('22222222-2222-2222-2222-222222222222');
\echo == prahy čte každý přihlášený (14 druhů):
select count(distinct key) from achievement_tiers;
\echo == anon nic
reset role; set role anon;
select count(*) from achievements_earned;
