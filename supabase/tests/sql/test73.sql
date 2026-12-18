\set QUIET 1
-- Programy na víc týdnů: jen vlastník (RLS, vlastník vynucený triggerem), kontrola dnů, limity 10 programů / 3 běžící
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna'), ('b2222222-2222-2222-2222-222222222222','client','Bob') on conflict do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- Anna vytvoří program; owner_id z požadavku se ignoruje
insert into training_programs (owner_id, name, days, increment, deload_every, state) values
  ('b2222222-2222-2222-2222-222222222222', 'Síla', '[{"name":"Den A","exercises":[{"name":"Dřep","sets":3,"reps":5,"weight":100}]},{"name":"Den B","exercises":[{"name":"Mrtvý tah","sets":1,"reps":5,"weight":120}]}]',
   2.5, 4, '{"weights":{"dřep":100,"mrtvý tah":120},"next":0,"done":0}') returning (owner_id = 'a1111111-1111-1111-1111-111111111111') as own;
\echo -- posun stavu (aplikace po tréninku)
update training_programs set state = jsonb_set(jsonb_set(state, '{next}', '1'), '{weights,dřep}', '102.5') where name = 'Síla';
select state -> 'weights' ->> 'dřep' as squat, state ->> 'next' as next, updated_at >= created_at as touched from training_programs;
\echo -- špatné dny a špatný přírůstek (2 chyby)
insert into training_programs (name, days) values ('X', '[]');
insert into training_programs (name, days, increment) values ('Y', '[{"name":"A","exercises":[{"name":"Dřep","sets":3,"reps":5,"weight":0}]}]', 50);
\echo -- vlastníka změnit nejde (zůstane Anna)
update training_programs set owner_id = 'b2222222-2222-2222-2222-222222222222' where name = 'Síla';
reset role;
select count(*) filter (where owner_id = 'a1111111-1111-1111-1111-111111111111') as anna from training_programs;
set role authenticated;
\echo -- Bob Annin program nevidí ani nezmění
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select count(*) as bob_sees from training_programs;
update training_programs set name = 'hack';
delete from training_programs;
\echo -- 3 běžící programy navíc: čtvrtý běžící neprojde (chyba), pozastavený ano
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into training_programs (name, days) select 'P' || g, '[{"name":"A","exercises":[{"name":"Dřep","sets":3,"reps":5,"weight":0}]}]' from generate_series(2, 3) g;
insert into training_programs (name, days) values ('P4', '[{"name":"A","exercises":[{"name":"Dřep","sets":3,"reps":5,"weight":0}]}]');
insert into training_programs (name, days, active) select 'Q' || g, '[{"name":"A","exercises":[{"name":"Dřep","sets":3,"reps":5,"weight":0}]}]', false from generate_series(1, 7) g;
\echo -- jedenáctý program (chyba)
insert into training_programs (name, days, active) values ('Q8', '[{"name":"A","exercises":[{"name":"Dřep","sets":3,"reps":5,"weight":0}]}]', false);
select count(*) as total, count(*) filter (where active) as running, (select name from training_programs where name = 'Síla') as name from training_programs;
reset role;
select count(*) as activity from _activity_days(current_date - 1) where user_id = 'a1111111-1111-1111-1111-111111111111';
