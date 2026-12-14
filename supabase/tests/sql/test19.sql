\set QUIET 1
reset role;
insert into auth.users values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Adam','adam', now()),
  ('b2222222-2222-2222-2222-222222222222','client','Bára','bara', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now());
insert into push_tokens (user_id, token) select id, 'tok-' || left(id::text, 1) from profiles where id::text ~ '^[abcd]';
insert into friendships (requester, addressee, status) values
  ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted'),
  ('a1111111-1111-1111-1111-111111111111','c3333333-3333-3333-3333-333333333333','accepted');
-- tréninky tento týden (pondělí = _week_of(dnes))
insert into workouts (client_id, created_by, date, title, exercises)
select u, u, public._today(), 'T', '[{"name":"Dřep","sets":5,"reps":5,"weight":100}]'::jsonb
  from (values ('a1111111-1111-1111-1111-111111111111'::uuid), ('b2222222-2222-2222-2222-222222222222'::uuid), ('b2222222-2222-2222-2222-222222222222'::uuid), ('d4444444-4444-4444-4444-444444444444'::uuid)) x(u);
-- Bára i minulý týden (zlepšení)
insert into workouts (client_id, created_by, date, title, exercises)
values ('b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', public._week_of(public._today()) - 3, 'Min', '[{"name":"Dřep","sets":5,"reps":5,"weight":100}]');
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- chyby: start v minulosti, 2 dny, cíl moc vysoký, prázdný název (4)
select create_group_challenge('X', 'workouts', 3, public._today() - 1, 7, 'friends', '{}');
select create_group_challenge('X', 'workouts', 3, public._today(), 2, 'friends', '{}');
select create_group_challenge('X', 'workouts', 30, public._today(), 7, 'friends', '{}');
select create_group_challenge(' ', 'workouts', 3, public._today(), 7, 'friends', '{}');
\echo -- A vytvoří výzvu na 7 dní (1 trénink), pozve B a D (D není přítel → nepozve)
reset role; select count(*) as p0 from push_log \gset
set role authenticated;
select create_group_challenge('Týden v posilce', 'workouts', 1, public._today(), 7, 'friends',
  array['b2222222-2222-2222-2222-222222222222','d4444444-4444-4444-4444-444444444444']::uuid[]) as gc \gset
reset role; select count(*) - :p0 as invite_pushes, max(title) as title from push_log where id > 0; set role authenticated;
select x->>'title', x->>'my_status', x->>'my_value', x->>'my_done', x->>'joined' from group_challenges_list('mine') x;
\echo -- B: pozvánka, přijme; je splněno hned (má trénink)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select x->>'my_status' from group_challenges_list('mine') x;
select join_group_challenge(:'gc');
select jsonb_path_query_array(group_challenge(:'gc'), '$.members[*] ? (@.status == "joined").nick') as joined, (group_challenge(:'gc'))->>'done' as done;
\echo -- C (přítel A, nepozvaný) vidí výzvu přátel; D (cizí) ji nevidí (chyba)
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select x->>'title' from group_challenges_list('friends') x;
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select count(*) as d_sees from group_challenges_list('friends');
select group_challenge(:'gc');
\echo -- XP: výzva 7 dní + 2 účastníci → +50 pro A i B
reset role;
select (select coalesce(sum(xp),0) from xp_events('a1111111-1111-1111-1111-111111111111') where xp = 50 and day = public._today()) >= 50 as a_xp;
\echo -- krátká výzva (3 dny) XP nedá
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select create_group_challenge('Krátká', 'workouts', 1, public._today(), 3, 'public', array['b2222222-2222-2222-2222-222222222222']::uuid[]) as gc2 \gset
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select join_group_challenge(:'gc2');
reset role;
select count(*) as fifty_rows from xp_events('b2222222-2222-2222-2222-222222222222') where xp = 50 and day = public._today();
set role authenticated;
\echo -- veřejnou výzvu vidí i D v 'public'
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select x->>'title' from group_challenges_list('public') x;
\echo -- žebříček: vypnutý → nic; zapnutý pro přátele
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select count(*) as off_rows from ranking('friends', 'week', 'workouts');
select set_ranking('friends');
select rank, nick, value, me from ranking('friends', 'week', 'workouts');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select set_ranking('public');
select rank, nick, value, me from ranking('friends', 'week', 'workouts');
select rank, nick, value from ranking('friends', 'week', 'progress');
select rank, nick, value from ranking('friends', 'month', 'xp');
\echo -- celá Posilka: D public, A jen přátelé → A tam není
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select set_ranking('public');
select rank, nick, value from ranking('public', 'week', 'workouts');
\echo -- autor smaže výzvu
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select leave_group_challenge(:'gc2');
select count(*) as left_mine from group_challenges_list('mine');
\echo -- tabulky přímo ne (2 chyby), anonym ne (1)
select * from group_challenges; select * from group_challenge_members;
reset role; set role anon; select ranking('friends','week','xp');
