\set QUIET 1
-- Samoobslužný vstup: kiosk (tým čte kartu, bez permanentky nic), kód u dveří (mění se po 30 s), nastavení
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444')
  on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril Novák','cyril', now(), 'cs'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now(), 'cs')
  on conflict do nothing;
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());
insert into gym_members (gym_id, user_id, status, token) values
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'active', 'cccccccccccccccccccccccccccccccc'),
  ('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', 'active', 'dddddddddddddddddddddddddddddddd');
insert into gym_passes (gym_id, user_id, kind, title, entries_total, entries_left, valid_from, created_by) values
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'entries', '10 vstupů', 10, 10, _today(), 'a1111111-1111-1111-1111-111111111111');

set role authenticated;
\echo -- kiosk (Bob): Cyril s permanentkou projde, Dana bez permanentky ne a nic se nezapíše
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select r ->> 'result' as cyril, r -> 'pass' ->> 'entries_left' as left_, r ->> 'saved' as saved from gym_kiosk_checkin('11111111-0000-0000-0000-000000000001', 'posilka://clen/cccccccccccccccccccccccccccccccc') r;
select r ->> 'result' as dana, r ->> 'saved' as saved from gym_kiosk_checkin('11111111-0000-0000-0000-000000000001', 'dddddddddddddddddddddddddddddddd') r;
\echo -- cizí karta (chyba); recepce Danu bez permanentky zapíše jako dřív
select gym_kiosk_checkin('11111111-0000-0000-0000-000000000001', 'ffffffffffffffffffffffffffffffff');
select r ->> 'result' as reception_dana, r ->> 'saved' as saved from gym_checkin('11111111-0000-0000-0000-000000000001', null, 'd4444444-4444-4444-4444-444444444444') r;
reset role;
select string_agg(p.name || ':' || (c.by_user = 'b2222222-2222-2222-2222-222222222222'), ', ' order by p.name) as checkins from gym_checkins c join profiles p on p.id = c.user_id;

set role authenticated;
\echo -- kód u dveří je vypnutý (chyba), trenér ho zapnout nemůže (chyba), majitelka ano
select gym_door_code('11111111-0000-0000-0000-000000000001');
select gym_door_set('11111111-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_door_set('11111111-0000-0000-0000-000000000001', true);
select s ->> 'self_checkin' as on_, s ->> 'can_edit' as can_edit from gym_door_settings('11111111-0000-0000-0000-000000000001') s;
select c ->> 'code' as code, c ->> 'url' like 'posilka://vstup/11111111-0000-0000-0000-000000000001/%' as url_ok, (c ->> 'valid_s')::int between 1 and 30 as valid
  from gym_door_code('11111111-0000-0000-0000-000000000001') c \gset
select :'url_ok' as url_ok, :'valid' as valid, length(:'code') as code_len;

\echo -- Cyril naskenuje kód: do 10 minut podruhé „again“; špatný kód (chyba); Dana bez permanentky „no_pass“ bez zápisu
reset role;
delete from gym_checkins;
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_self_checkin_on('11111111-0000-0000-0000-000000000001') as on_for_member;
select r ->> 'result' as first, r -> 'pass' ->> 'entries_left' as left_ from gym_self_checkin('11111111-0000-0000-0000-000000000001', :'code') r;
select r ->> 'result' as second from gym_self_checkin('11111111-0000-0000-0000-000000000001', :'code') r;
select gym_self_checkin('11111111-0000-0000-0000-000000000001', 'zzzzzzzzzz');
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select r ->> 'result' as dana, r ->> 'saved' as saved from gym_self_checkin('11111111-0000-0000-0000-000000000001', :'code') r;
reset role;
select count(*) as checkins, bool_and(by_user = user_id) as by_self from gym_checkins;
\echo -- kód z minulého okna (před 30 s) platí, starší ne
select _door_code(door_secret, now() - interval '30 seconds') as prev, _door_code(door_secret, now() - interval '90 seconds') as old from gym_profiles \gset
delete from gym_checkins;
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select r ->> 'result' as prev_ok from gym_self_checkin('11111111-0000-0000-0000-000000000001', :'prev') r;
reset role;
delete from gym_checkins;
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_self_checkin('11111111-0000-0000-0000-000000000001', :'old');
\echo -- vypnutí zneplatní kód (nové tajemství) a samoobsluha nejde (chyba); člen, který není člen (Bob), nemůže (chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_door_set('11111111-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_self_checkin('11111111-0000-0000-0000-000000000001', (select gym_door_code('11111111-0000-0000-0000-000000000001') ->> 'code'));
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_door_set('11111111-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_self_checkin('11111111-0000-0000-0000-000000000001', :'code');
select gym_self_checkin_on('11111111-0000-0000-0000-000000000001') as on_after;
\echo -- anonym nic (chyba)
set role anon;
select gym_self_checkin('11111111-0000-0000-0000-000000000001', 'x');
reset role;
