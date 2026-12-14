\set QUIET 1
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
-- Petr (1111) trenér Jany (2222) a Kláry (5555); cizí trenér U (4444); Bob (3333) bez trenéra
reset role;
insert into auth.users values ('55555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into profiles (id, role, name, trainer_id) values ('55555555-5555-5555-5555-555555555555','client','Klára Malá','11111111-1111-1111-1111-111111111111');
update profiles set goal = 'Dřep 100 kg' where id = '22222222-2222-2222-2222-222222222222';
set role authenticated;
\echo == XP Jany: 2 tréninky (40) + 1 rekord (15) + odznaky první krok 100, rekordman 50, tunový klub 50 = 255
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into workouts (client_id, date, title, exercises) values
  (auth.uid(), current_date-1, 'A', '[{"name":"Dřep","sets":5,"reps":5,"weight":40}]'),
  (auth.uid(), current_date,   'B', '[{"name":"Dřep","sets":5,"reps":5,"weight":45}]');
select key, tier from achievements_earned order by key;
select achievement_progress(auth.uid())->'xp' as xp;
\echo -- klient nesmí volat výpočet XP ani hodnotu výzvy (2 chyby):
select _xp(auth.uid());
select challenge_value('00000000-0000-0000-0000-000000000000', auth.uid());
\echo == žebříček: Jana zatím nepřihlášená → prázdný (0)
select count(*) from leaderboard();
update profiles set leaderboard_opt_in = true where id = auth.uid();
\echo -- po přihlášení: jen Jana (Klára nepřihlášená):
select rank, name, me from leaderboard();
\echo -- Jana nesmí přepnout žebříček Kláře (0 řádků změněno):
update profiles set leaderboard_opt_in = true where id = '55555555-5555-5555-5555-555555555555';
select pg_temp.as_user('55555555-5555-5555-5555-555555555555');
update profiles set leaderboard_opt_in = true where id = auth.uid();
insert into workouts (client_id, title, exercises) values (auth.uid(), 'K', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]');
\echo -- Klára přihlášená, vidí oba, Jana první (víc XP), jména zkrácená:
select rank, name, xp_month > 0 as ma_xp, me from leaderboard();
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
\echo -- trenér vidí oba přihlášené (2):
select count(*) from leaderboard();
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
\echo -- cizí trenér nikoho (0):
select count(*) from leaderboard();
\echo == výzvy
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select title, all_clients from create_challenge('Prosinec: 3 tréninky', 'workouts', 3, current_date - 3, current_date + 20, null);
select title, all_clients from create_challenge('Jen pro Kláru', 'workouts', 1, current_date, current_date + 5, array['55555555-5555-5555-5555-555555555555']::uuid[]);
\echo -- chyba: cizí klient ve výzvě:
select create_challenge('X', 'workouts', 1, current_date, current_date + 5, array['33333333-3333-3333-3333-333333333333']::uuid[]);
\echo -- chyba: neznámá metrika:
select create_challenge('X', 'kroky', 1, current_date, current_date + 5, null);
\echo -- chyba: delší než 3 měsíce:
select create_challenge('X', 'workouts', 1, current_date, current_date + 200, null);
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
\echo -- chyba: klient nezaloží výzvu:
select create_challenge('X', 'workouts', 1, current_date, current_date + 5, null);
\echo -- Jana vidí jen výzvu pro všechny (1), hodnota 2 / 3, nepřijatá:
select x->>'title' t, x->>'value' v, x->>'joined' j from jsonb_array_elements(client_challenges()) x;
\echo -- Jana nemůže přijmout Klářinu výzvu (chyba):
select join_challenge((select id from challenges where title = 'Jen pro Kláru'));
select count(*) from join_challenge((select id from challenges where title like 'Prosinec%'));
\echo -- třetí trénink → výzva splněna (odznak challenge 1 s názvem):
insert into workouts (client_id, title, exercises) values (auth.uid(), 'C', '[{"name":"Bench","sets":3,"reps":5,"weight":30}]');
select key, tier, label from achievements_earned where key = 'challenge';
select (x->>'completed_at') is not null as splneno, x->'ranking' as poradi from jsonb_array_elements(client_challenges()) x;
\echo -- splněnou výzvu nejde opustit (účast zůstává 1):
select leave_challenge((select id from challenges where title like 'Prosinec%'));
select count(*) from challenge_participants;
\echo -- klient nesmí zapsat účast ani výzvu přímo (2 chyby):
insert into challenge_participants (challenge_id, client_id) values ((select id from challenges where title like 'Prosinec%'), auth.uid());
insert into challenges (trainer_id, title, metric, target, starts_on, ends_on) values (auth.uid(), 'x', 'workouts', 1, current_date, current_date);
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
\echo -- trenér: 2 výzvy, u první účastnice Jana se splněním:
select x->>'title' t, jsonb_array_length(x->'participants') n, x->'participants'->0->>'name' kdo, (x->'participants'->0->>'completed_at') is not null splneno
  from jsonb_array_elements(trainer_challenges()) x order by 1;
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
\echo -- cizí trenér: žádné výzvy (0) a nesmaže je (chyba):
select jsonb_array_length(trainer_challenges());
select count(*) from challenges;
select delete_challenge((select id from challenges limit 1));
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
\echo -- Bob bez trenéra: žádné výzvy:
select client_challenges();
\echo == pochvala a cíl splněn
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select key, tier, label, note from send_kudos('22222222-2222-2222-2222-222222222222', 'Skvělý týden', 'Jen tak dál!');
select key, tier, label from send_kudos('22222222-2222-2222-2222-222222222222', 'Dřina se vyplácí', '');
select key, tier, label from mark_goal_done('22222222-2222-2222-2222-222222222222');
\echo -- chyba: stejný cíl podruhé:
select mark_goal_done('22222222-2222-2222-2222-222222222222');
\echo -- chyba: Klára nemá cíl:
select mark_goal_done('55555555-5555-5555-5555-555555555555');
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
\echo -- chyba: cizí trenér nepochválí:
select send_kudos('22222222-2222-2222-2222-222222222222', 'x', null);
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
\echo -- chyba: klient si nepochválí sám:
select send_kudos(auth.uid(), 'x', null);
\echo -- Jana: neviděné zahrnují pochvaly, cíl a výzvu:
select key, label from refresh_achievements() where key in ('kudos','goal_done','challenge') order by key, tier;
\echo -- XP po výzvě (+100) a cíli (+100), pochvala 0:
select achievement_progress(auth.uid())->'xp';
\echo == anon
reset role; set role anon;
select count(*) from challenges;
select leaderboard();
