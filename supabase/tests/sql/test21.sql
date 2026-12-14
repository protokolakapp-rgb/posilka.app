\set QUIET 1
reset role;
insert into auth.users values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at, lang, ranking) values
  ('a1111111-1111-1111-1111-111111111111','client','Adam','adam', now(), 'cs', 'friends'),
  ('b2222222-2222-2222-2222-222222222222','client','Bára','bara', now(), 'en', 'friends');
insert into friendships (requester, addressee, status) values ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted');
-- malá testovací sezóna, která běží
insert into seasons (key, title, starts_on, ends_on) values ('test_s', '{"cs":"Testovací","en":"Test season"}', public._today() - 1, public._today() + 5);
insert into season_goals select id, 1, 'workouts', 2 from seasons where key = 'test_s';
insert into season_goals select id, 2, 'active_days', 1 from seasons where key = 'test_s';
insert into workouts (client_id, created_by, date, title, exercises) values
  ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', public._today(), 'T', '[{"name":"Dřep","sets":5,"reps":5,"weight":100}]');
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- seznam: zimní + testovací běží (novoroční začíná za > 14 dní → není)
select x->>'key' as key, x->>'title' as title, x->>'joined' as joined, x->'goals' as goals from seasons_list() x order by x->>'key';
reset role; select id as sid from seasons where key = 'test_s' \gset
set role authenticated;
select join_season(:'sid');
select x->'goals' as goals, x->>'completed_at' is null as not_done from seasons_list() x where x->>'key' = 'test_s';
\echo -- druhý trénink → splněno, odznak „season“, XP +100
reset role; insert into workouts (client_id, created_by, date, title, exercises) values
  ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', public._today(), 'T2', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]'); set role authenticated;
select x->>'completed_at' is not null as done, x->>'finished' as finished from seasons_list() x where x->>'key' = 'test_s';
reset role;
select key, tier, label, seen from achievements_earned where client_id = 'a1111111-1111-1111-1111-111111111111' and key = 'season';
select count(*) as season_xp_rows from season_members where completed_at is not null;
set role authenticated;
\echo -- B (anglicky) vidí anglický název; v sezónním žebříčku jen účastníci (B ne)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select x->>'title' from seasons_list() x where x->>'key' = 'test_s';
select nick, value from ranking('friends', 'season', 'workouts');
select join_season(:'sid');
select nick, value from ranking('friends', 'season', 'workouts');
\echo -- odejít jde, skončená sezóna nejde přidat (chyba)
select leave_season(:'sid');
reset role; update seasons set starts_on = public._today() - 30, ends_on = public._today() - 10 where key = 'test_s'; set role authenticated;
select join_season(:'sid');
\echo -- gamifikace vypnutá → nic
reset role; update profiles set modules_off = '{gamification}' where nick = 'bara'; set role authenticated;
select count(*) as off_list from seasons_list();
\echo -- tabulky přímo ne (3 chyby)
select * from seasons; select * from season_goals; select * from season_members;
