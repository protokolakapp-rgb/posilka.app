\set QUIET 1
reset role;
insert into auth.users values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Adam','adam', now()),
  ('b2222222-2222-2222-2222-222222222222','client','Bára','bara', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now());
-- A a B trénovali, C ne (C se do základu nepočítá)
insert into workouts (client_id, created_by, date, title, exercises) values
  ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date, 'T', '[{"name":"Dřep","sets":5,"reps":5,"weight":100}]'),
  ('b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', current_date, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]');
-- A má nejvyšší úroveň Rekordmana a Návrat
insert into achievements_earned (client_id, key, tier)
select 'a1111111-1111-1111-1111-111111111111', 'records', t.tier from achievement_tiers t where t.key = 'records' on conflict do nothing;
insert into achievements_earned (client_id, key, tier) values ('a1111111-1111-1111-1111-111111111111', 'comeback', 1) on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- vzácnost: základ 2 (A, B), první trénink mají oba = 100 %, rekordman 1 = 50 %
select key, tier, holders, base, pct from badge_rarity() where key in ('first_workout', 'records', 'comeback') order by key, tier;
\echo -- tituly A
select my_titles();
\echo -- nastavit neodemčený (chyba), odemčený ano
select set_title('legend');
select set_title('record_breaker');
\echo -- titul u jména: profil a příspěvek
select (person_profile('a1111111-1111-1111-1111-111111111111'))->>'title' as profile_title;
select create_post('text', 'ahoj', null, null, 'friends') is not null as posted;
select f->>'title' as post_title from feed('friends') f;
\echo -- gamifikace vypnutá → titul se neukazuje
reset role; update profiles set modules_off = '{gamification}' where nick = 'adam'; set role authenticated;
select (person_profile('a1111111-1111-1111-1111-111111111111'))->>'title' as hidden_title;
reset role; update profiles set modules_off = '{}' where nick = 'adam'; set role authenticated;
\echo -- žebříček vrací titul
select set_ranking('friends');
select nick, title from ranking('friends', 'week', 'workouts');
\echo -- anonym nic (2 chyby)
reset role; set role anon; select badge_rarity(); select my_titles();
