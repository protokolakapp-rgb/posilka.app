\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()), ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now()) on conflict do nothing;
insert into workouts (client_id, created_by, date, title, exercises)
  select u, u, current_date, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]' from (values ('a1111111-1111-1111-1111-111111111111'::uuid), ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333')) v(u);
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select create_group('Skupina A', null, 'public', 'flame') as ga \gset
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select group_join(:'ga');
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select create_group('Skupina C', null, 'public', 'walk') as gc \gset
\echo -- člen (Bob) zakládat nesmí; Anna: společný cíl 3 tréninky → splněno; chyby: délka, začátek
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select team_create(:'ga', 'goal', null, 'Dáme to', 'workouts', 3, current_date, 7);
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select team_create(:'ga', 'goal', null, 'Společně 3', 'workouts', 3, current_date, 7) as goal \gset
select team_create(:'ga', 'goal', null, 'Moc dlouhé', 'workouts', 3, current_date, 90);
select team_create(:'ga', 'goal', null, 'Včera', 'workouts', 3, current_date - 1, 7);
select (team_get(:'goal'))->'a'->>'total' as total, (team_get(:'goal'))->>'completed_at' is not null as done;
\echo -- souboj A proti C: čeká; Bob (člen C ne) nemůže přijmout; Cyril přijme; průměry 1,5 vs 1
select team_create(:'ga', 'battle', :'gc', 'Kdo víc', 'workouts', null, current_date, 7) as battle \gset
select (team_get(:'battle'))->>'status' as status;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select team_answer(:'battle', true);
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select team_answer(:'battle', true);
select (t->'a'->>'avg') a_avg, (t->'b'->>'avg') b_avg, t->>'my_side' side, jsonb_array_length(t->'top_a') top_a from (select team_get(:'battle') t) x;
select count(*) as c_list from team_list(:'gc');
\echo -- Dana (nikde) vidí veřejné skupiny → vidí výzvu; limit 3 výzvy
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select (team_get(:'battle'))->>'my_side' as dana_side;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select team_create(:'ga', 'goal', null, 'Třetí', 'tonnage', 1000, current_date, 7) is not null as third;
select team_create(:'ga', 'goal', null, 'Čtvrtá', 'tonnage', 1000, current_date, 7);
select team_cancel(:'goal');
select count(*) as a_list from team_list(:'ga');
reset role; set role anon;
select team_list(null);
reset role;
