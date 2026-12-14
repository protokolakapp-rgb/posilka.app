\set QUIET 1
reset role;
insert into auth.users values ('55555555-5555-5555-5555-555555555555') on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-5555-5555-555555555555',false) \g /dev/null
insert into profiles (id, role, name) values ('55555555-5555-5555-5555-555555555555','client','Klára');
\echo -- nový uživatel: 3 denní + 3 týdenní
select period, key, target, progress, completed_at is not null as done from my_quests() order by period, key;
\echo -- zapíše 3 jídla se snídaní, váhu, trénink
insert into food_entries (client_id, created_by, date, meal, name, grams, kcal, protein) select auth.uid(), auth.uid(), _today(), m, 'x', 100, 300, 20 from unnest(array['snidane','obed','vecere']) m;
insert into measurements (client_id, created_by, date, weight) values (auth.uid(), auth.uid(), _today(), 70);
insert into workouts (client_id, created_by, date, exercises) values (auth.uid(), auth.uid(), _today(), '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]');
select period, key, progress, target, completed_at is not null as done, just_done from my_quests() order by period, key;
\echo -- podruhé už just_done = f
select count(*) filter (where just_done) as just, count(*) filter (where completed_at is not null) as done from my_quests();
\echo -- XP z úkolů (denní 15, týdenní 40, bonus)

reset role;
select _xp('55555555-5555-5555-5555-555555555555');
set role authenticated;
\echo -- shrnutí týdne
select weekly_recap()->'this';
\echo -- gamifikace vypnutá → žádné úkoly
update profiles set modules_off = '{gamification}' where id = auth.uid();
select count(*) from my_quests();
update profiles set modules_off = '{}' where id = auth.uid();
\echo -- chyba: cizí shrnutí, zápis do quests
select weekly_recap('22222222-2222-2222-2222-222222222222');
insert into quests (client_id, period, period_start, key, target) values (auth.uid(), 'day', _today(), 'x', 1);
\echo -- push shrnutí (simulace neděle 19:00 nejde vynutit – jen že funkce běží)
reset role;
select send_weekly_recaps();
