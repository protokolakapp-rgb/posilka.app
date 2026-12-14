\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name) values ('a1111111-1111-1111-1111-111111111111','client','Anna'), ('b2222222-2222-2222-2222-222222222222','client','Bob') on conflict do nothing;
select key, enabled from app_modules where key = 'mealplan';
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- Anna plánuje: dnes, za týden; podvržený autor se přepíše
insert into meal_plan_items (owner_id, day, meal, name, grams, kcal, protein, ingredients)
values ('b2222222-2222-2222-2222-222222222222', current_date, 'obed', 'Kuře s rýží', 400, 620, 45, '[{"name":"Kuřecí prsa","grams":150},{"name":"Rýže","grams":100}]');
insert into meal_plan_items (day, meal, name, grams, kcal, ingredients) values (current_date + 7, 'snidane', 'Ovesné vločky', 80, 296, '[{"name":"Ovesné vločky","grams":80}]');
select name, owner_id = 'a1111111-1111-1111-1111-111111111111' as mine from meal_plan_items order by day;
\echo -- chyby: moc daleko dopředu, špatné suroviny (2 chyby)
insert into meal_plan_items (day, meal, name, grams, kcal) values (current_date + 61, 'obed', 'X', 100, 100);
insert into meal_plan_items (day, meal, name, grams, kcal, ingredients) values (current_date, 'obed', 'X', 100, 100, '[{"name":"","grams":0}]');
\echo -- snědeno: záznam v deníku ze stejného dne; jiný den / cizí záznam neprojde (2 chyby)
insert into food_entries (client_id, created_by, date, meal, name, grams, kcal) values ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date, 'obed', 'Kuře s rýží', 400, 620);
update meal_plan_items set done_entry = (select id from food_entries where name = 'Kuře s rýží') where name = 'Kuře s rýží';
update meal_plan_items set done_entry = (select id from food_entries where name = 'Kuře s rýží') where name = 'Ovesné vločky';
reset role;
insert into food_entries (client_id, created_by, date, meal, name, grams, kcal) values ('b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', current_date, 'obed', 'Bobův oběd', 100, 100);
update meal_plan_items set done_entry = (select id from food_entries where name = 'Bobův oběd') where name = 'Kuře s rýží';
set role authenticated;
select name, done_entry is not null as done from meal_plan_items order by day;
\echo -- smazání záznamu v deníku vrátí položku do plánu, autor zůstane
delete from food_entries where name = 'Kuře s rýží';
select name, done_entry is null as undone, owner_id = 'a1111111-1111-1111-1111-111111111111' as mine from meal_plan_items where name = 'Kuře s rýží';
\echo -- autor nejde změnit
update meal_plan_items set owner_id = 'b2222222-2222-2222-2222-222222222222' where name = 'Ovesné vločky';
select count(*) as still_mine from meal_plan_items where owner_id = 'a1111111-1111-1111-1111-111111111111';
\echo -- nákupní seznam
insert into shopping_items (key, name, amount_g, uses, from_plan) values ('rýže', 'Rýže', 100, 1, true), ('mléko', 'Mléko', null, 1, false);
update shopping_items set checked = true where key = 'mléko';
select name, checked from shopping_items order by name;
\echo -- Bob nic z toho nevidí ani nezmění
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select count(*) as bob_plan from meal_plan_items;
select count(*) as bob_shop from shopping_items;
update meal_plan_items set name = 'hack'; delete from shopping_items;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select count(*) as anna_plan, count(*) filter (where name = 'hack') as hacked from meal_plan_items;
\echo -- vypnutý modul (sám sobě): nic nevidí ani nevloží (1 chyba)
update profiles set modules_off = array['mealplan'] where id = 'a1111111-1111-1111-1111-111111111111';
select count(*) as off_plan from meal_plan_items;
insert into meal_plan_items (day, meal, name, grams, kcal) values (current_date, 'obed', 'Y', 100, 100);
update profiles set modules_off = '{}' where id = 'a1111111-1111-1111-1111-111111111111';
\echo -- vypnutý modul pro celou aplikaci
reset role; update app_modules set enabled = false where key = 'mealplan'; set role authenticated;
select count(*) as app_off from meal_plan_items;
reset role; update app_modules set enabled = true where key = 'mealplan'; set role authenticated;
\echo -- anonym nic (1 chyba)
reset role; set role anon;
select count(*) from meal_plan_items;
reset role;
\echo -- smazání účtu smaže plán i seznam
delete from profiles where id = 'a1111111-1111-1111-1111-111111111111';
select (select count(*) from meal_plan_items) as plan_left, (select count(*) from shopping_items) as shop_left;
