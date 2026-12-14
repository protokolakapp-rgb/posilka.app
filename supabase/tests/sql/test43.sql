\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name) values ('a1111111-1111-1111-1111-111111111111','client','Anna'), ('b2222222-2222-2222-2222-222222222222','client','Bob') on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- P1-1: 2029, 999 999 kg, prázdné cviky, rok 1999 (4 chyby); podvržený autor se přepíše
insert into workouts (client_id, created_by, date, title, exercises) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', '2029-01-01', 'X', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]');
insert into workouts (client_id, created_by, title, exercises) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', 'X', '[{"name":"Dřep","sets":3,"reps":5,"weight":999999}]');
insert into workouts (client_id, created_by, title, exercises) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', 'X', '[]');
insert into workouts (client_id, created_by, date, title, exercises) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', '1999-12-31', 'X', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]');
\echo -- 10 tréninků dnes projde, 11. ne (1 chyba)
insert into workouts (client_id, created_by, title, exercises)
  select 'a1111111-1111-1111-1111-111111111111', 'a1111111-1111-1111-1111-111111111111', 'T' || g, '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]' from generate_series(1, 10) g;
insert into workouts (client_id, created_by, title, exercises) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', 'T11', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]');
select count(*) as today, bool_and(created_by = 'a1111111-1111-1111-1111-111111111111') as author_ok from workouts;
\echo -- přímá úprava z aplikace nejde (1 chyba); i servisní úprava: do budoucna ani na plný den (2 chyby), autor a klient se nezmění
update workouts set title = 'hack';
insert into workouts (client_id, created_by, date, title, exercises) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - 1, 'Včera', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]');
reset role;
update workouts set date = current_date where title = 'Včera';
update workouts set date = current_date + 5 where title = 'Včera';
update workouts set client_id = 'b2222222-2222-2222-2222-222222222222', created_by = 'b2222222-2222-2222-2222-222222222222', note = 'x' where title = 'Včera';
select count(*) as still_anna from workouts where title = 'Včera' and client_id = 'a1111111-1111-1111-1111-111111111111' and created_by = 'a1111111-1111-1111-1111-111111111111';
\echo -- XP: z 10 tréninků dnes jen 2 × 20 = 40 + včera 20; vážení 3× za den = 5
insert into measurements (client_id, date, weight) values ('a1111111-1111-1111-1111-111111111111', current_date, 80), ('a1111111-1111-1111-1111-111111111111', current_date, 79), ('a1111111-1111-1111-1111-111111111111', current_date, 78);
select (select coalesce(sum(xp), 0) from _xp_events_base('a1111111-1111-1111-1111-111111111111') x where x.xp = 20) as workout_xp,
       (select coalesce(sum(xp), 0) from _xp_events_base('a1111111-1111-1111-1111-111111111111') x where x.xp = 5 and x.day = current_date
          and exists (select 1 from measurements m where m.date = x.day)) as weigh_and_food_xp;
set role authenticated;
\echo -- P3-3: jídlo, voda, vážení a míry v roce 2030 (4 chyby); zítra projde
insert into food_entries (client_id, created_by, date, meal, name, grams, kcal) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111','2030-01-01','obed','X',100,100);
insert into water_entries (client_id, date, ml) values ('a1111111-1111-1111-1111-111111111111','2030-01-01',250);
insert into measurements (client_id, date, weight) values ('a1111111-1111-1111-1111-111111111111','2030-01-01',80);
insert into body_measures (client_id, date, waist) values ('a1111111-1111-1111-1111-111111111111','2030-01-01',80);
insert into food_entries (client_id, created_by, date, meal, name, grams, kcal) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111',current_date + 1,'obed','Zítra',100,100);
select count(*) as tomorrow_ok from food_entries where name = 'Zítra';
reset role;
\echo -- P3-2: nepřihlášený module_on ani _has_top nezavolá (2 chyby)
set role anon;
select public.module_on('social', null);
select public._has_top('a1111111-1111-1111-1111-111111111111', 'streak_weeks');
reset role;
\echo -- P2-7: přihlášený nejvýš 30 hlášení za hodinu, nepřihlášení dohromady 60
set role authenticated;
select count(*) from (select public.log_client_error('chyba ' || g, null, false, 'test', '1') from generate_series(1, 40) g) x \g /dev/null
reset role; select set_config('request.jwt.claim.sub', '', false) \g /dev/null
set role anon;
select count(*) from (select public.log_client_error('anon ' || g, null, false, 'test', '1') from generate_series(1, 80) g) x \g /dev/null
reset role;
select count(*) filter (where user_id is not null) as user_rows, count(*) filter (where user_id is null) as anon_rows from client_errors;
