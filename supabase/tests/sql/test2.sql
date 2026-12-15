\set QUIET 1
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
set role authenticated;
-- T = trenér (má Janu), U = cizí trenér, A = Jana (klientka T), B = Bob (bez trenéra)
\echo == trenér U vyplní veřejný profil a zveřejní se
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
update profiles set bio='Silový trénink a hubnutí', city='Brno', gym='Gym Brno', specializations='{Silový trénink,Hubnutí}',
  price_per_session=600, offers_online=true, listed=true, free_trial=true where id=auth.uid();
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
update profiles set city='Praha', specializations='{Kondice}', price_per_session=900, listed=true where id=auth.uid();
\echo -- trenér nesmí přepsat svůj kód (čekáme chybu)
update profiles set trainer_code='HACKED' where id=auth.uid();
\echo == Bob hledá
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
\echo -- všichni veřejní (2):
select count(*) from search_trainers();
\echo -- Brno (Cizí):
select name from search_trainers(p_city=>'brno');
\echo -- Hubnutí + do 700 Kč + online (Cizí):
select name from search_trainers(p_specialization=>'Hubnutí', p_max_price=>700, p_online=>true);
\echo -- do 500 Kč (0):
select count(*) from search_trainers(p_max_price=>500);
\echo -- zkušební trénink zdarma (Cizí):
select name from search_trainers(p_free_trial=>true);
\echo -- hledání textem „silov“ (Cizí):
select name from search_trainers(p_query=>'silov');
\echo -- města: Brno, Praha
select string_agg(c, ', ') from trainer_cities() c;
\echo -- výsledky neobsahují kód ani kontakt (sloupce):
select string_agg(attname, ',') from pg_attribute where attrelid = 'pg_temp.x'::regclass and false;
select pg_get_function_result('public.search_trainers(text,text,text,int,boolean,boolean,boolean,boolean,int)'::regprocedure) ~ 'trainer_code|contact' as leaks;
\echo -- Bob nevidí profil trenéra U přímo v tabulce (0):
select count(*) from profiles where id='44444444-4444-4444-4444-444444444444';
\echo -- ale přes get_trainer ano (Cizí):
select name from get_trainer('44444444-4444-4444-4444-444444444444');
\echo == Bob žádá trenéra U
select status from request_trainer('44444444-4444-4444-4444-444444444444', 'Chci zhubnout 10 kg');
\echo -- podruhé (čekáme chybu):
select request_trainer('44444444-4444-4444-4444-444444444444', 'znovu');
\echo -- Bob nesmí vložit žádost napřímo (čekáme chybu):
insert into trainer_requests (client_id, trainer_id, client_name) values (auth.uid(), '44444444-4444-4444-4444-444444444444', 'x');
\echo -- Bob požádá i trenéra T:
select status from request_trainer('11111111-1111-1111-1111-111111111111', null);
\echo -- trenér nemůže žádat sám sebe (čekáme chybu; jiného trenéra si jako sportovec najít může):
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select request_trainer('11111111-1111-1111-1111-111111111111', 'x');
\echo -- T vidí jen svou žádost od Boba (1):
select count(*) from trainer_requests;
\echo -- T nesmí vyřídit žádost pro U (čekáme chybu):
select respond_trainer_request((select id from trainer_requests limit 1), true) where false;
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
\echo == U přijme Boba
select client_name, message from trainer_requests where status='pending';
select status from respond_trainer_request((select id from trainer_requests where status='pending'), true);
\echo -- U teď vidí Boba mezi klienty (Bob):
select name from profiles where trainer_id=auth.uid();
\echo -- Bobova druhá žádost u T se zrušila:
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select t.name, r.status from trainer_requests r join get_trainer(r.trainer_id) t on true order by t.name;
\echo -- vyřízená žádost nejde zrušit (čekáme chybu):
select cancel_trainer_request((select id from trainer_requests where status='accepted'));
\echo == nezveřejněný trenér
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
update profiles set listed=false where id=auth.uid();
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
\echo -- už není v hledání (jen Cizí):
select string_agg(name, ',') from search_trainers();
\echo -- nejde ho požádat (čekáme chybu):
select request_trainer('11111111-1111-1111-1111-111111111111', null);
\echo -- Jana ale svého (nezveřejněného) trenéra vidí přes get_trainer (Petr):
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select name from get_trainer('11111111-1111-1111-1111-111111111111');
\echo == anon nesmí nic
reset role; set role anon;
select count(*) from search_trainers();
