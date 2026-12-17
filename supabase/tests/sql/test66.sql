\set QUIET 1
-- Tréninkové plány od posilovny: zveřejnění (tým), kontrola dnů a cviků, prohlížení, uložení jako šablony, úprava a smazání
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333')
  on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), 'cs')
  on conflict do nothing;
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());

set role authenticated;
\echo -- trenér Bob zveřejní plán na 2 dny; prázdný den a nesmyslné série neprojdou (2 chyby)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_plan_save('11111111-0000-0000-0000-000000000001', null, '{"title": "Začátečník 2× týdně", "description": "Celé tělo", "level": "beginner", "per_week": 2,
  "days": [{"name": "Den A", "exercises": [{"name": "Dřep", "sets": 3, "reps": 10, "weight": 40, "extra": "pryč"}, {"name": "Bench press", "sets": 3, "reps": 10}]},
           {"name": "Den B", "exercises": [{"name": "Mrtvý tah", "sets": 3, "reps": 8, "weight": 60}]}]}') is not null as saved;
select gym_plan_save('11111111-0000-0000-0000-000000000001', null, '{"title": "Prázdný", "days": [{"name": "Den A", "exercises": []}]}');
select gym_plan_save('11111111-0000-0000-0000-000000000001', null, '{"title": "Nesmysl", "days": [{"name": "Den A", "exercises": [{"name": "Dřep", "sets": 99, "reps": 10}]}]}');
reset role;
select id as plan from gym_plans \gset
select days -> 0 -> 'exercises' -> 0 as first_ex, days -> 0 -> 'exercises' -> 1 ->> 'weight' as default_weight from gym_plans;

set role authenticated;
\echo -- Cyril (cizí) plán vidí, upravit ani zveřejnit nemůže (2 chyby), uloží si ho jako 2 šablony
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select l ->> 'can_add' as can_add, l -> 'list' -> 0 ->> 'title' as title, l -> 'list' -> 0 -> 'author' ->> 'name' as author,
       l -> 'list' -> 0 ->> 'can_edit' as can_edit, jsonb_array_length(l -> 'list' -> 0 -> 'days') as days
  from gym_plans_list('11111111-0000-0000-0000-000000000001') l;
select gym_plan_save('11111111-0000-0000-0000-000000000001', :'plan', '{"title": "Hack", "days": [{"name": "X", "exercises": [{"name": "Dřep", "sets": 1, "reps": 1}]}]}');
select gym_plan_save('11111111-0000-0000-0000-000000000001', null, '{"title": "Můj", "days": [{"name": "X", "exercises": [{"name": "Dřep", "sets": 1, "reps": 1}]}]}');
select gym_plan_copy(:'plan') as templates;
select string_agg(name || ':' || jsonb_array_length(exercises), ', ' order by name) as mine from workout_templates;
reset role;
select copies from gym_plans;
select count(*) as cyril_templates from workout_templates where owner_id = 'c3333333-3333-3333-3333-333333333333';

set role authenticated;
\echo -- majitelka plán upraví (kopie Cyrila se nezmění) a pak smaže; smazaný už uložit nejde (chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_plan_save('11111111-0000-0000-0000-000000000001', :'plan', '{"title": "Začátečník 2× týdně", "level": "intermediate", "per_week": 2,
  "days": [{"name": "Den A", "exercises": [{"name": "Výpady", "sets": 3, "reps": 12}]}]}') = :'plan' as same;
reset role;
select level, jsonb_array_length(days) as days from gym_plans;
select count(*) filter (where exercises -> 0 ->> 'name' = 'Dřep') as copy_kept from workout_templates;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_plan_delete(:'plan');
select jsonb_array_length(l -> 'list') as listed from gym_plans_list('11111111-0000-0000-0000-000000000001') l;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_plan_copy(:'plan');
\echo -- anonym nic (chyba)
set role anon;
select gym_plans_list('11111111-0000-0000-0000-000000000001');
reset role;
