\set QUIET 1
-- Program od trenéra: pošle klientovi (vlastník = klient, push), vidí postup, upraví jen svůj, smaže jen neodcvičený; klient ho posouvá a smaže
reset role;
update app_modules set enabled = true where key = 'trainers';
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('c3333333-3333-3333-3333-333333333333'),
  ('e5555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into profiles (id, role, name, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Trenér Adam','cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','en'),
  ('e5555555-5555-5555-5555-555555555555','client','Cizí Eva','cs') on conflict do nothing;
update profiles set trainer_at = now() where id in ('a1111111-1111-1111-1111-111111111111', 'e5555555-5555-5555-5555-555555555555');
update profiles set trainer_id = 'a1111111-1111-1111-1111-111111111111' where id = 'c3333333-3333-3333-3333-333333333333';
insert into push_tokens (token, user_id) values ('tC', 'c3333333-3333-3333-3333-333333333333');

set role authenticated;
\echo -- trenér pošle program; cizí trenérka ne (chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select coach_program_save('c3333333-3333-3333-3333-333333333333', null, 'Síla 3×', '[{"name":"Den A","exercises":[{"name":"Dřep","sets":5,"reps":5,"weight":80}]},{"name":"Den B","exercises":[{"name":"Bench","sets":5,"reps":5,"weight":60}]}]',
  2.5, 4, '{"weights":{"dřep":80,"bench":60},"next":0,"done":0}', 'Začni v klidu') as pid \gset
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select coach_client_programs('c3333333-3333-3333-3333-333333333333');
\echo -- klient: program je jeho, s trenérem a vzkazem; push v angličtině
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select name, from_trainer = 'a1111111-1111-1111-1111-111111111111' as from_t, trainer_note, active from training_programs;
reset role;
select title, body, url like '/program/%' as url from push_log where user_id = 'c3333333-3333-3333-3333-333333333333';
set role authenticated;
\echo -- klient cvičí: posune stav; přepsat trenéra / vzkaz nejde (zůstane), vlastní program bez trenéra
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
update training_programs set state = '{"weights":{"dřep":82.5,"bench":60},"next":1,"done":1}', from_trainer = null, trainer_note = 'x' where id = :'pid';
insert into training_programs (name, days, from_trainer, trainer_note) values ('Můj', '[{"name":"A","exercises":[{"name":"Shyby","sets":3,"reps":8,"weight":0}]}]',
  'a1111111-1111-1111-1111-111111111111', 'podvrh');
select name, from_trainer is not null as from_t, trainer_note, state ->> 'done' as done from training_programs order by created_at;
select id as mid from training_programs where name = 'Můj' \gset
\echo -- trenér vidí oba programy, upraví svůj (stav z aplikace), cizí ne (chyba); smazat odcvičený nejde (chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select x ->> 'name' as name, x ->> 'mine' as mine, x -> 'state' ->> 'done' as done from jsonb_array_elements(coach_client_programs('c3333333-3333-3333-3333-333333333333')) x order by x ->> 'created_at';
select coach_program_save('c3333333-3333-3333-3333-333333333333', :'pid', 'Síla 3× v2', '[{"name":"Den A","exercises":[{"name":"Dřep","sets":5,"reps":5,"weight":80}]}]',
  2.5, 0, '{"weights":{"dřep":82.5},"next":0,"done":1}', 'Jen dřep') = :'pid' as same;
select coach_program_save('c3333333-3333-3333-3333-333333333333', :'mid', 'hack', '[{"name":"A","exercises":[{"name":"Dřep","sets":1,"reps":1,"weight":1}]}]', 2.5, 0, '{}');
select coach_program_delete(:'pid');
reset role;
select name, trainer_note, deload_every, state ->> 'dřep' is null as ok_state, state -> 'weights' ->> 'dřep' as squat from training_programs where id = :'pid';
select count(*) as pushes from push_log where user_id = 'c3333333-3333-3333-3333-333333333333';
set role authenticated;
\echo -- nový neodcvičený program trenér smazat může; klient může smazat i trenérův
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select coach_program_save('c3333333-3333-3333-3333-333333333333', null, 'Omyl', '[{"name":"A","exercises":[{"name":"Dřep","sets":1,"reps":1,"weight":1}]}]', 2.5, 0, '{}') as p2 \gset
select coach_program_delete(:'p2');
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
delete from training_programs where id = :'pid';
select count(*) as left_ from training_programs;
