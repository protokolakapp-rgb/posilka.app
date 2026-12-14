\set QUIET 1
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
set role authenticated;
-- T trenér (klientka Jana A), U cizí trenér, B Bob bez trenéra (po test2 je Bob u U! → v t7 test2 nespouštíme)
\echo == Jana zapisuje jídlo a vodu
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into food_entries (client_id, meal, name, grams, kcal, protein, carbs, sugars, fat, fiber, source)
  values (auth.uid(), 'snidane', 'Ovesné vločky', 80, 296, 10.4, 48, 1, 5.6, 8, 'custom');
insert into water_entries (client_id, ml) values (auth.uid(), 250), (auth.uid(), 500);
\echo -- součet kcal a vody (296 | 750):
select (select sum(kcal) from food_entries), (select sum(ml) from water_entries);
\echo -- špatné jídlo dne (čekáme chybu):
insert into food_entries (client_id, meal, name, grams, kcal) values (auth.uid(), 'brunch', 'x', 10, 10);
\echo -- Jana má trenéra, ale ten cíle ještě nenastavil → smí (od 20261205170000):
select set_nutrition_goals(auth.uid(), 1800, 120, 180, 60, 30, 50, 2500);
\echo -- Jana nesmí zapsat cíl přímo (čekáme chybu):
insert into nutrition_goals (client_id, kcal) values (auth.uid(), 5000);
\echo -- vlastní potravina:
insert into foods (name, kcal, protein, serving_g) values ('Domácí granola', 450, 12, 60);
select name from foods;
\echo == trenér T
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select kcal from set_nutrition_goals('22222222-2222-2222-2222-222222222222', 1800, 120, 180, 60, 30, 50, 2500);
select kcal, water_ml from set_nutrition_goals('22222222-2222-2222-2222-222222222222', 1900, 130, 180, 60, 30, 50, 3000);
\echo -- trenér vidí Janin jídelníček (1) a cíl (1900):
select count(*) from food_entries; select kcal from nutrition_goals;
\echo -- trenér nevidí Janiny vlastní potraviny (0):
select count(*) from foods;
\echo -- trenér zapíše Janě jídlo:
insert into food_entries (client_id, meal, name, grams, kcal) values ('22222222-2222-2222-2222-222222222222', 'obed', 'Kuře s rýží', 350, 520);
\echo == cizí trenér U
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
\echo -- nic nevidí (0 | 0 | 0):
select (select count(*) from food_entries), (select count(*) from water_entries), (select count(*) from nutrition_goals);
\echo -- nesmí nastavit cíl (čekáme chybu):
select set_nutrition_goals('22222222-2222-2222-2222-222222222222', 1000, 1, 1, 1, 1, 1, 1);
\echo -- nesmí zapsat Janě jídlo (čekáme chybu):
insert into food_entries (client_id, meal, name, grams, kcal) values ('22222222-2222-2222-2222-222222222222', 'obed', 'x', 1, 1);
\echo == Bob bez trenéra si cíl nastaví sám
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select kcal from set_nutrition_goals(auth.uid(), 2200, 150, 250, 70, 30, 60, 3000);
\echo -- Bob nevidí Janino (0):
select count(*) from food_entries;
\echo == anon
reset role; set role anon;
select count(*) from food_entries;
