\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name) values ('a1111111-1111-1111-1111-111111111111','client','Anna'), ('b2222222-2222-2222-2222-222222222222','client','Bob') on conflict do nothing;
insert into shop_products (external_id, kind, category, name, short, price_czk, old_price_czk, url, sort) values
  ('G1', 'gear', 'Gumy', 'Odporové gumy sada', '5 gum', 499, 599, 'https://obchod.example.cz/gumy', 1),
  ('S1', 'supplement', 'Protein', 'Syrovátkový protein 1 kg', 'Čokoláda', 799, null, 'https://obchod.example.cz/protein', 2);
insert into shop_products (kind, name, price_czk, url, active) values ('gear', 'Skrytý', 100, 'https://obchod.example.cz/x', false);
\echo -- nesmysly neprojdou: http, sleva vyšší než cena, neznámý druh, nulová cena
insert into shop_products (kind, name, price_czk, url) values ('gear', 'Http', 100, 'http://obchod.example.cz/x');
insert into shop_products (kind, name, price_czk, old_price_czk, url) values ('gear', 'Sleva', 100, 90, 'https://obchod.example.cz/x');
insert into shop_products (kind, name, price_czk, url) values ('food', 'Druh', 100, 'https://obchod.example.cz/x');
insert into shop_products (kind, name, price_czk, url) values ('gear', 'Nula', 0, 'https://obchod.example.cz/x');
select key, enabled from app_modules where key = 'shop';
\echo -- modul vypnutý: nikdo nic nevidí
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select count(*) as off_sees from shop_products;
reset role; update app_modules set enabled = true where key = 'shop';
\echo -- zapnutý: jen aktivní; zápis z aplikace ne
set role authenticated;
select name from shop_products order by sort;
insert into shop_products (kind, name, price_czk, url) values ('gear', 'Hack', 1, 'https://zlo.example/x');
update shop_products set price_czk = 1;
\echo -- uživatel si obchod skryl
update profiles set modules_off = array['shop'] where id = 'a1111111-1111-1111-1111-111111111111';
select count(*) as hidden_sees, module_on('shop') as anna_on from shop_products;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select count(*) as bob_sees from shop_products;
update profiles set modules_off = array['nesmysl'] where id = 'b2222222-2222-2222-2222-222222222222';
reset role; set role anon;
select count(*) from shop_products;
reset role;
\echo -- úprava hlídá čas změny
select (select updated_at from shop_products where external_id = 'G1') < (select now() + interval '1 second') as ok \g /dev/null
update shop_products set price_czk = 449 where external_id = 'G1';
select price_czk from shop_products where external_id = 'G1';
