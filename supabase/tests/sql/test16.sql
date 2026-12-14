\set QUIET 1
reset role;
insert into auth.users values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at, privacy) values
  ('a1111111-1111-1111-1111-111111111111','client','Adam','adam', now(), '{"level":"public","badges":"friends","workouts":"friends","weight":"me"}'),
  ('b2222222-2222-2222-2222-222222222222','client','Bára','bara', now(), '{"level":"public","badges":"friends","workouts":"friends","weight":"me"}'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), '{"level":"public","badges":"me","workouts":"me","weight":"me"}');
insert into friendships (requester, addressee, status) values
  ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted'),
  ('a1111111-1111-1111-1111-111111111111','c3333333-3333-3333-3333-333333333333','accepted');
insert into workouts (client_id, created_by, date, title, exercises, created_at) values
  ('b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', current_date - 20, 'Staré', '[{"name":"Dřep","sets":3,"reps":5,"weight":90}]', now() - interval '20 days'),
  ('b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', current_date - 2, 'Nohy', '[{"name":"Dřep","sets":3,"reps":5,"weight":85}]', now() - interval '2 days'),
  ('b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', current_date, 'Nohy 2', '[{"name":"dřep","sets":5,"reps":5,"weight":100},{"name":"Bench","sets":3,"reps":5,"weight":60}]', now()),
  ('c3333333-3333-3333-3333-333333333333','c3333333-3333-3333-3333-333333333333', current_date, 'Tajné', '[{"name":"Dřep","sets":3,"reps":5,"weight":100}]', now());
-- Adam zapsal trénink Báře (jako trenér)
insert into workouts (client_id, created_by, date, title, exercises, created_at) values
  ('b2222222-2222-2222-2222-222222222222','a1111111-1111-1111-1111-111111111111', current_date - 1, 'Od Adama', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]', now() - interval '1 day');
insert into achievements_earned (client_id, key, tier) values ('b2222222-2222-2222-2222-222222222222','first_workout',1), ('c3333333-3333-3333-3333-333333333333','first_workout',1);
insert into push_log (user_id, kind, title) values ('a1111111-1111-1111-1111-111111111111','friends','x');
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- aktivita: Bára 4 tréninky v 14 dnech? (Nohy, Nohy 2, Od Adama) + odznak; Cyril nic (soukromí)
select nick, kind, data->>'title' as title, data->'records' as records from friends_activity(10);
\echo -- smazání bez potvrzení (chyba)
select delete_my_account('ano');
select delete_my_account('smazat');
reset role;
select count(*) as adam_profiles from profiles where id = 'a1111111-1111-1111-1111-111111111111';
select count(*) as adam_users from auth.users where id = 'a1111111-1111-1111-1111-111111111111';
select title, created_by::text like 'b2%' as kept_for_bara from workouts where title = 'Od Adama';
select count(*) as friendships_left from friendships;
select count(*) as pushlog_left from push_log where user_id = 'a1111111-1111-1111-1111-111111111111';
\echo -- anonym
set role anon;
select friends_activity(5);
