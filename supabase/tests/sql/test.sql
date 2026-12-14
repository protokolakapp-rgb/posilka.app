\set ON_ERROR_STOP 0
\set QUIET 1
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
\echo == profily
set role authenticated;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into profiles (id, role, name) values ('11111111-1111-1111-1111-111111111111','trainer','Petr');
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
insert into profiles (id, role, name) values ('44444444-4444-4444-4444-444444444444','trainer','Cizí');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into profiles (id, role, name, goal) values ('22222222-2222-2222-2222-222222222222','client','Jana','Zhubnout');
\echo -- klient se nesmí vydávat za jiného (čekáme chybu)
insert into profiles (id, role, name) values ('33333333-3333-3333-3333-333333333333','client','Podvod');
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
\echo -- klient B nesmí rovnou nastavit trainer_id (čekáme chybu)
insert into profiles (id, role, name, trainer_id) values ('33333333-3333-3333-3333-333333333333','client','Bob','11111111-1111-1111-1111-111111111111');
insert into profiles (id, role, name) values ('33333333-3333-3333-3333-333333333333','client','Bob');
reset role;
\echo -- kódy trenérů (2 řádky, 6 znaků), klient bez kódu:
select name, length(trainer_code) from profiles where role='trainer' order by name;
select count(*) as klient_s_kodem from profiles where role='client' and trainer_code is not null;
select trainer_code as kod from profiles where name='Petr' \gset
set role authenticated;
\echo == připojení ke trenérovi
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
\echo -- špatný kód (čekáme chybu)
select join_trainer('XXXXXX');
select join_trainer(lower(:'kod')) as pripojen_k;
\echo -- klient nesmí přímo změnit trainer_id (čekáme chybu)
update profiles set trainer_id = '44444444-4444-4444-4444-444444444444' where id = auth.uid();
update profiles set goal = 'Zhubnout 5 kg' where id = auth.uid();
\echo -- klient vidí sebe + trenéra (2):
select count(*) from profiles;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
\echo -- trenér vidí sebe + klientku Janu, ne Boba ani cizího trenéra (2):
select string_agg(name, ', ' order by name) from profiles;
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
\echo -- cizí trenér vidí jen sebe (1):
select count(*) from profiles;
\echo == plán
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
\echo -- cizí trenér nesmí psát plán (čekáme chybu)
select update_client_plan('22222222-2222-2222-2222-222222222222','x','x');
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select update_client_plan('22222222-2222-2222-2222-222222222222','Zhubnout 5 kg','3x týdně celé tělo');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
\echo -- klient nesmí přímo měnit plán (čekáme chybu)
update profiles set plan = 'nic' where id = auth.uid();
select plan from profiles where id = auth.uid();
\echo == tréninky a měření
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into workouts (client_id, title, exercises) values ('22222222-2222-2222-2222-222222222222','Nohy','[{"name":"Dřep","sets":5,"reps":5,"weight":60}]');
\echo -- trenér nesmí zapsat trénink cizímu klientovi Bobovi (čekáme chybu)
insert into workouts (client_id, title) values ('33333333-3333-3333-3333-333333333333','X');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into workouts (client_id, title, exercises) values (auth.uid(),'Sám','[{"name":"Dřep","sets":3,"reps":5,"weight":60}]');
insert into measurements (client_id, weight) values (auth.uid(), 71.5);
\echo -- klient vidí 2 tréninky:
select count(*) from workouts;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
\echo -- Bob nevidí cizí tréninky ani měření (0, 0):
select (select count(*) from workouts), (select count(*) from measurements);
\echo -- Bob nesmí zapsat trénink Janě (čekáme chybu)
insert into workouts (client_id, title) values ('22222222-2222-2222-2222-222222222222','X');
\echo == termíny
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into sessions (id, trainer_id, client_id, start_at) values ('aaaaaaaa-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111', auth.uid(), now() + interval '1 day');
\echo -- klient nesmí navrhnout termín cizímu trenérovi (čekáme chybu)
insert into sessions (trainer_id, client_id, start_at) values ('44444444-4444-4444-4444-444444444444', auth.uid(), now() + interval '1 day');
\echo -- klient nesmí potvrdit vlastní návrh (čekáme chybu)
select set_session_status('aaaaaaaa-0000-0000-0000-000000000001','confirmed');
\echo -- klient nesmí stav měnit přímo (čekáme chybu)
update sessions set status='confirmed';
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
\echo -- cizí trenér termín nevidí ani nepotvrdí (0 + chyba)
select count(*) from sessions;
select set_session_status('aaaaaaaa-0000-0000-0000-000000000001','confirmed');
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select status from set_session_status('aaaaaaaa-0000-0000-0000-000000000001','confirmed');
\echo -- už potvrzený nejde odmítnout (čekáme chybu)
select set_session_status('aaaaaaaa-0000-0000-0000-000000000001','declined');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select status from set_session_status('aaaaaaaa-0000-0000-0000-000000000001','cancelled');
\echo == anon nic nevidí
reset role; set role anon; select pg_temp.as_user('');
select count(*) from profiles;
