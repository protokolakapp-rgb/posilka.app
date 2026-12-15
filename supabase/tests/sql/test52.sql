\set QUIET 1
-- účty posiloven, fáze 5: výzvy posilovny (každý sám / společný cíl), odměny, žebříček posilovny
reset role;
update app_modules set enabled = true where key in ('social', 'clubs', 'gamification');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'en'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), 'cs'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now(), 'cs'),
  ('e5555555-5555-5555-5555-555555555555','client','Eva','eva', now(), 'cs') on conflict do nothing;
update profiles set home_gym = '11111111-0000-0000-0000-000000000001' where id = 'd4444444-4444-4444-4444-444444444444';
insert into push_tokens (token, user_id) values ('tB', 'b2222222-2222-2222-2222-222222222222'), ('tD', 'd4444444-4444-4444-4444-444444444444'),
  ('tE', 'e5555555-5555-5555-5555-555555555555'), ('tC', 'c3333333-3333-3333-3333-333333333333');
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());
insert into gym_members (gym_id, user_id, status, joined_at) values ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'active', now());
insert into workouts (client_id, created_by, date, title, exercises)
  select u, u, current_date, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]'
    from (values ('b2222222-2222-2222-2222-222222222222'::uuid), ('b2222222-2222-2222-2222-222222222222'), ('d4444444-4444-4444-4444-444444444444'),
                 ('e5555555-5555-5555-5555-555555555555')) v(u);
select sum(xp) as bob_xp0 from xp_events('b2222222-2222-2222-2222-222222222222') \gset

set role authenticated;
\echo -- trenér Cyril založí výzvu „každý sám“ (2 tréninky, 7 dní) → push Bobovi (člen) a Daně (moje posilovna), ne Evě
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_challenge_create('11111111-0000-0000-0000-000000000001',
  jsonb_build_object('kind', 'personal', 'metric', 'workouts', 'title', '  Dva tréninky  ', 'target', 2, 'starts_on', current_date, 'days', 7)) as ch1 \gset
reset role;
select u.name, l.title, l.body from push_log l join profiles u on u.id = l.user_id order by u.name;
set role authenticated;

\echo -- Eva výzvu vidí, ale přidat se nesmí (1 chyba); Bob ani nikdo mimo tým výzvu nezaloží (1 chyba), nesmysl neprojde (1 chyba)
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select jsonb_array_length(l -> 'challenges') as eva_sees, l ->> 'eligible' as eva_eligible, l ->> 'can_create' as eva_create
  from gym_challenges_list('11111111-0000-0000-0000-000000000001') l;
select gym_challenge_join(:'ch1');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_challenge_create('11111111-0000-0000-0000-000000000001',
  jsonb_build_object('kind', 'personal', 'metric', 'workouts', 'title', 'Bob', 'target', 2, 'starts_on', current_date, 'days', 7));
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_challenge_create('11111111-0000-0000-0000-000000000001',
  jsonb_build_object('kind', 'personal', 'metric', 'workouts', 'title', 'Nic', 'target', 0, 'starts_on', current_date, 'days', 7));

\echo -- Bob (dvakrát) a Dana se přidají; pořadí účastníků
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_challenge_join(:'ch1'); select gym_challenge_join(:'ch1');
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select gym_challenge_join(:'ch1');
select g ->> 'title' as title, g ->> 'participants' as n, g ->> 'mine' as mine, g ->> 'done' as done, g ->> 'status' as status from gym_challenge_get(:'ch1') g;
select x ->> 'name' as name, x ->> 'v' as v, x ->> 'done' as done, x ->> 'me' as me from jsonb_array_elements(gym_challenge_get(:'ch1') -> 'people') x;

\echo -- majitelka: společný cíl (3 tréninky) a krátká výzva na 3 dny
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_challenge_create('11111111-0000-0000-0000-000000000001',
  jsonb_build_object('kind', 'together', 'metric', 'workouts', 'title', 'Společně', 'target', 3, 'starts_on', current_date, 'days', 14)) as ch2 \gset
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_challenge_create('11111111-0000-0000-0000-000000000001',
  jsonb_build_object('kind', 'personal', 'metric', 'workouts', 'title', 'Krátká', 'target', 1, 'starts_on', current_date, 'days', 3)) as ch3 \gset
\echo -- čtvrtá běžící výzva neprojde (1 chyba)
select gym_challenge_create('11111111-0000-0000-0000-000000000001',
  jsonb_build_object('kind', 'personal', 'metric', 'load', 'title', 'Zátěž', 'target', 1000, 'starts_on', current_date, 'days', 7));
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_challenge_join(:'ch2'); select gym_challenge_join(:'ch3');
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select gym_challenge_join(:'ch2');
select g ->> 'total' as total, g ->> 'completed' as completed from gym_challenge_get(:'ch2') g;
select (my_gym_challenge()) ->> 'title' as dana_home_row;

\echo -- vyhodnocení: Bob splnil „každý sám“, oba přispěli ke společnému cíli; krátká výzva bez odměny; podruhé nic navíc
reset role;
select gym_challenges_settle() as settled;
select c.title, u.name from gym_challenge_rewards w join gym_challenges c on c.id = w.challenge_id join profiles u on u.id = w.user_id order by c.title, u.name;
select gym_challenges_settle() is not null as again, count(*) as rewards from gym_challenge_rewards;
select sum(xp) - :bob_xp0 as bob_xp_gain from xp_events('b2222222-2222-2222-2222-222222222222');
select u.name, l.title, l.body from push_log l join profiles u on u.id = l.user_id where l.title like '%challenge%' or l.title like '%výzva%' or l.title like '%Výzva%' order by u.name, l.body;
select (select count(*) from gym_challenge_members where completed_at is not null and challenge_id = :'ch3') as short_done;
set role authenticated;

\echo -- odchod: Dana z běžící výzvy ano, ze skončené ne (1 chyba)
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select gym_challenge_leave(:'ch1');
reset role;
update gym_challenges set starts_on = current_date - 20, ends_on = current_date - 14 where id = :'ch2';
set role authenticated;
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select gym_challenge_leave(:'ch2');

\echo -- zrušení: Bob ne (1 chyba), trenér svoji ano; zrušenou vidí jen tým
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_challenge_cancel(:'ch3');
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_challenge_cancel(:'ch3');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select string_agg(x ->> 'title', ', ' order by x ->> 'title') as bob_list from jsonb_array_elements(gym_challenges_list('11111111-0000-0000-0000-000000000001') -> 'challenges') x;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select string_agg(x ->> 'title' || ':' || (x ->> 'status'), ', ' order by x ->> 'title') as anna_list from jsonb_array_elements(gym_challenges_list('11111111-0000-0000-0000-000000000001') -> 'challenges') x;

\echo -- po zrušení: za den nejvýš 3 nové (1 chyba), druhý den znovu, ale zase jen 3 běžící (1 chyba)
select gym_challenge_create('11111111-0000-0000-0000-000000000001',
  jsonb_build_object('kind', 'personal', 'metric', 'load', 'title', 'Zátěž', 'target', 1000, 'starts_on', current_date + 7, 'days', 7));
reset role;
update gym_challenges set created_at = created_at - interval '2 days';
set role authenticated;
select gym_challenge_create('11111111-0000-0000-0000-000000000001',
  jsonb_build_object('kind', 'personal', 'metric', 'load', 'title', 'Zátěž', 'target', 1000, 'starts_on', current_date + 7, 'days', 7)) is not null as ch4;
select gym_challenge_create('11111111-0000-0000-0000-000000000001',
  jsonb_build_object('kind', 'together', 'metric', 'tonnage', 'title', 'Tuny', 'target', 50000, 'starts_on', current_date, 'days', 30)) is not null as ch5;
select gym_challenge_create('11111111-0000-0000-0000-000000000001',
  jsonb_build_object('kind', 'personal', 'metric', 'minutes', 'title', 'Minuty', 'target', 600, 'starts_on', current_date, 'days', 7));

\echo -- žebříček: Bob se přidá, Eva ne (1 chyba) a nevidí ho (1 chyba); Dana vidí, i když v něm není; neznámá kategorie (1 chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_ranking_set('11111111-0000-0000-0000-000000000001', true);
select (gym_challenges_list('11111111-0000-0000-0000-000000000001')) ->> 'ranking' as bob_ranking;
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select gym_ranking_set('11111111-0000-0000-0000-000000000001', true);
select * from gym_ranking('11111111-0000-0000-0000-000000000001', 'week', 'workouts');
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select rank, name, value, me from gym_ranking('11111111-0000-0000-0000-000000000001', 'week', 'workouts');
select * from gym_ranking('11111111-0000-0000-0000-000000000001', 'week', 'tonnage');
\echo -- Bob ukončí členství → ze žebříčku zmizí
reset role;
update gym_members set status = 'ended', ended_at = now() where user_id = 'b2222222-2222-2222-2222-222222222222';
set role authenticated;
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select count(*) as after_leave from gym_ranking('11111111-0000-0000-0000-000000000001', 'week', 'workouts');
\echo -- tabulky z aplikace číst nejdou
select count(*) from gym_challenges;
