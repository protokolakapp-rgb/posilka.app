\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()), ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now()) on conflict do nothing;
insert into push_tokens (user_id, token) values ('a1111111-1111-1111-1111-111111111111','ExponentPushToken[a]'), ('b2222222-2222-2222-2222-222222222222','ExponentPushToken[b]');
insert into workouts (client_id, created_by, date, title, exercises)
  select u, u, d, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]' from (values ('a1111111-1111-1111-1111-111111111111'::uuid, current_date), ('a1111111-1111-1111-1111-111111111111', current_date),
    ('b2222222-2222-2222-2222-222222222222', current_date), ('c3333333-3333-3333-3333-333333333333', current_date),
    ('a1111111-1111-1111-1111-111111111111', current_date - 3), ('b2222222-2222-2222-2222-222222222222', current_date - 3), ('c3333333-3333-3333-3333-333333333333', current_date - 3)) v(u, d);
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select create_group('Skupina A', null, 'public', 'flame') as ga \gset
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select group_join(:'ga');
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select create_group('Skupina C', null, 'public', 'walk') as gc \gset
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select group_join(:'gc');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
reset role;
select sum(xp) as xp_before from xp_events('a1111111-1111-1111-1111-111111111111') \gset
set role authenticated;
\echo -- cíl 7 dní splněn → odměna Anně i Bobovi, push, odznak; krátký cíl (3 dny) bez odměny
select team_create(:'ga', 'goal', null, 'Společně 3', 'workouts', 3, current_date, 7) as goal \gset
select team_create(:'ga', 'goal', null, 'Krátký', 'workouts', 2, current_date, 3) as short \gset
select (team_get(:'goal'))->>'completed_at' is not null as done, (team_get(:'short'))->>'completed_at' is not null as short_done;
reset role;
select c.title, count(r.*) as rewards, c.settled_at is not null as settled from team_challenges c left join team_rewards r on r.challenge_id = c.id group by c.id order by c.title;
select count(*) as pushes from push_log where title like 'Týmová výzva splněna%';
select tier from achievements_earned where client_id = 'a1111111-1111-1111-1111-111111111111' and key = 'team_player';
select sum(xp) - :xp_before as xp_gain_with_badge from xp_events('a1111111-1111-1111-1111-111111111111');
\echo -- bitva A proti C, skončila včera: A průměr 1, C 0,5 → výhra A (Anna, Bob); C bez odměny
set role authenticated;
select team_create(:'ga', 'battle', :'gc', 'Kdo víc', 'workouts', null, current_date, 7) as battle \gset
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select team_answer(:'battle', true);
reset role;
update team_challenges set starts_on = current_date - 8, ends_on = current_date - 1 where id = :'battle';
select settle_team_challenges() as settled_now, settle_team_challenges() as settled_again;
select u.name, r.kind from team_rewards r join profiles u on u.id = r.user_id where r.challenge_id = :'battle' order by 1;
select count(*) as win_push from push_log where title like 'Vaše skupina vyhrála%';
\echo -- nesplněný cíl po konci: vyhodnocen bez odměny; skupina jednoho člověka: bez odměny
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select team_create(:'ga', 'goal', null, 'Moc', 'workouts', 100, current_date, 7) as big \gset
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select create_group('Sólo', null, 'public', 'walk') as gs \gset
select team_create(:'gs', 'goal', null, 'Sám', 'workouts', 1, current_date - 0, 7) as solo \gset
reset role;
insert into workouts (client_id, created_by, date, title, exercises) values ('d4444444-4444-4444-4444-444444444444','d4444444-4444-4444-4444-444444444444', current_date, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]');
set role authenticated;
select (team_get(:'solo'))->>'completed_at' is not null as solo_done;
reset role;
update team_challenges set starts_on = current_date - 7, ends_on = current_date - 1 where id = :'big';
select settle_team_challenges() as n;
select c.title, count(r.*) as rewards, c.settled_at is not null as settled, c.completed_at is not null as done
  from team_challenges c left join team_rewards r on r.challenge_id = c.id where c.id in (:'big', :'solo') group by c.id order by 1;
\echo -- z aplikace nic z toho nejde volat ani číst
set role authenticated;
select _team_settle(:'goal');
select settle_team_challenges();
select count(*) from team_rewards;
reset role;
