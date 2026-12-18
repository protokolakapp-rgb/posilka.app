\set QUIET 1
-- Trenéři: balíčky tréninků (odečet ručně i po termínu, platby, dluh), šablona od trenéra (vlastník = klient), pozornost „dluží / končí“
reset role;
update app_modules set enabled = true where key = 'trainers';
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('c3333333-3333-3333-3333-333333333333'),
  ('e5555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into profiles (id, role, name, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Trenér Adam','cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cs'),
  ('e5555555-5555-5555-5555-555555555555','client','Cizí Eva','cs') on conflict do nothing;
update profiles set trainer_at = now() where id in ('a1111111-1111-1111-1111-111111111111', 'e5555555-5555-5555-5555-555555555555');
update profiles set trainer_id = 'a1111111-1111-1111-1111-111111111111' where id = 'c3333333-3333-3333-3333-333333333333';
insert into push_tokens (token, user_id) values ('tC', 'c3333333-3333-3333-3333-333333333333');

set role authenticated;
\echo -- trenér založí balíček 3 tréninky za 3000 Kč, zaplaceno 1000; cizí trenérka nemůže (chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select coach_package_save('c3333333-3333-3333-3333-333333333333', '{"title": "3 tréninky", "sessions": 3, "price": 3000, "paid": 1000}') as pk \gset
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select coach_package_save('c3333333-3333-3333-3333-333333333333', '{"title": "Moje", "sessions": 3}');
select jsonb_array_length(coach_packages('c3333333-3333-3333-3333-333333333333'));
\echo -- klient vidí svůj balíček
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select x ->> 'title' as title, x ->> 'left' as left_, x ->> 'paid' as paid, x ->> 'owed' as owed from jsonb_array_elements(coach_packages()) x;
select coach_package_use(:'pk');
\echo -- trenér: pozornost „dluží 2000“; dva odečty → zbývá 1 (push klientovi), vrátit → 2
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select (select string_agg(i ->> 'kind' || coalesce(':' || (i ->> 'amount'), '') || coalesce(':' || (i ->> 'left'), ''), ', ') from jsonb_array_elements(x -> 'items') i) as items
  from jsonb_array_elements(trainer_attention()) x;
select coach_package_use(:'pk') ->> 'left' as l1;
select coach_package_use(:'pk') ->> 'left' as l2;
select coach_package_use(:'pk', -1) ->> 'left' as undo;
reset role;
select title from push_log where kind = 'coach' and user_id = 'c3333333-3333-3333-3333-333333333333' order by created_at;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- doplatek: dluh 0; platbu jde smazat
select coach_payment_add(:'pk', 2000, 'hotově') \g /dev/null
select x ->> 'owed' as owed, jsonb_array_length(x -> 'payments') as payments from jsonb_array_elements(coach_packages('c3333333-3333-3333-3333-333333333333')) x;
select coach_payment_add(:'pk', 0);

\echo -- proběhlý potvrzený termín odečte trénink sám a jen jednou
reset role;
insert into sessions (trainer_id, client_id, start_at, duration, status, proposed_by)
values ('a1111111-1111-1111-1111-111111111111', 'c3333333-3333-3333-3333-333333333333', now() - interval '3 hours', 60, 'confirmed', 'a1111111-1111-1111-1111-111111111111');
select coach_packages_tick() as first, coach_packages_tick() as again;
select count(*) as uses, count(session_id) as from_session from coach_package_uses;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select x ->> 'left' as left_, x ->> 'used' as used from jsonb_array_elements(coach_packages('c3333333-3333-3333-3333-333333333333')) x;
select (select string_agg(i ->> 'kind' || coalesce(':' || (i ->> 'left'), ''), ', ') from jsonb_array_elements(x -> 'items') i) as items_after
  from jsonb_array_elements(trainer_attention()) x;
\echo -- uzavřený balíček: odečíst nejde (chyba)
select coach_package_close(:'pk') \g /dev/null
select coach_package_use(:'pk');

\echo -- šablona od trenéra: klient ji má jako svou (s poznámkou), trenérovu nevidí; cizí šablonu poslat nejde (chyba)
insert into workout_templates (name, exercises) values ('Nohy A', '[{"name":"Dřep","sets":5,"reps":5,"weight":80}]');
select id as tpl from workout_templates where name = 'Nohy A' \gset
select coach_template_send('c3333333-3333-3333-3333-333333333333', :'tpl', 'Začni lehčí váhou.') is not null as sent;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select name, from_trainer is not null as from_trainer, trainer_note from workout_templates;
select x ->> 'name' as name, x ->> 'trainer' as trainer from jsonb_array_elements(my_coach_templates()) x;
select coach_template_send('c3333333-3333-3333-3333-333333333333', :'tpl');
\echo -- klient si sám „od trenéra“ nenastaví (spouštěč to smaže)
insert into workout_templates (name, exercises, from_trainer, trainer_note) values ('Podvrh', '[{"name":"Dřep","sets":1,"reps":1,"weight":1}]', 'a1111111-1111-1111-1111-111111111111', 'x');
select name, from_trainer is null as no_trainer, trainer_note is null as no_note from workout_templates where name = 'Podvrh';
reset role;
select title from push_log where kind = 'coach' and title like 'Trenér ti poslal%';
\echo -- vypnutý modul: klient nic, trenér nic (chyba)
update app_modules set enabled = false where key = 'trainers';
set role authenticated;
select jsonb_array_length(coach_packages()) as off;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select coach_package_save('c3333333-3333-3333-3333-333333333333', '{"title": "X", "sessions": 1}');
reset role;
\echo -- anonym nic (chyba)
set role anon;
select coach_packages();
reset role;
