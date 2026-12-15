\set QUIET 1
reset role;
alter table auth.users add column if not exists email text;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob') on conflict do nothing;
set role authenticated;
\echo -- prázdný účet: nuly, bez cílů a váhy
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select home_summary('2026-12-14', '2026-12-14') - 'last' as empty;
\echo -- starší aplikace (jen týden) funguje
select (home_summary(p_week_start => '2026-12-14') ? 'today') as old_call;
\echo -- Anna: jídlo, voda, cíle, vážení (dnes i včera)
insert into food_entries (client_id, date, meal, name, grams, kcal, protein) values
  ('a1111111-1111-1111-1111-111111111111', current_date, 'obed', 'Rýže', 200, 260, 5.4),
  ('a1111111-1111-1111-1111-111111111111', current_date, 'vecere', 'Kuře', 150, 240, 45.6),
  ('a1111111-1111-1111-1111-111111111111', current_date - 1, 'obed', 'Včera', 100, 999, 1);
insert into water_entries (client_id, date, ml) values
  ('a1111111-1111-1111-1111-111111111111', current_date, 250), ('a1111111-1111-1111-1111-111111111111', current_date, 500);
reset role;
insert into nutrition_goals (client_id, kcal, protein, water_ml) values ('a1111111-1111-1111-1111-111111111111', 2400, 150, 2500);
set role authenticated;
insert into measurements (client_id, date, weight) values
  ('a1111111-1111-1111-1111-111111111111', current_date - 3, 86.0), ('a1111111-1111-1111-1111-111111111111', current_date - 1, 85.2);
select home_summary(current_date - 7, current_date) -> 'today' as today,
       home_summary(current_date - 7, current_date) -> 'goals' as goals,
       home_summary(current_date - 7, current_date) -> 'weight' ->> 'weight' as weight;
\echo -- Bob nevidí Anniny údaje
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select home_summary(current_date - 7, current_date) -> 'today' as bob_today, home_summary(current_date - 7, current_date) -> 'weight' as bob_weight;
\echo -- anon nesmí (1 chyba)
reset role;
set role anon;
select home_summary(current_date, current_date);
reset role;
