\set QUIET 1
-- účty posiloven, fáze 4: členství (kód, žádost), permanentky, vstup přes QR, ukončení a úklid
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444') on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active'),
  ('11111111-0000-0000-0000-000000000002', 'user', 'Jiná', 'Brno', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'en'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), 'cs'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now(), 'cs') on conflict do nothing;
insert into push_tokens (token, user_id) values ('tA', 'a1111111-1111-1111-1111-111111111111'), ('tB', 'b2222222-2222-2222-2222-222222222222'),
  ('tD', 'd4444444-4444-4444-4444-444444444444');
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now()),
  ('11111111-0000-0000-0000-000000000002', '27074358', now());

set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- majitelka vytvoří kód posilovny (stejný při dalším volání, nový na požádání)
select gym_join_code('11111111-0000-0000-0000-000000000001') as code1 \gset
select :'code1' ~ '^[A-Z2-9]{8}$' as code_ok, gym_join_code('11111111-0000-0000-0000-000000000001') = :'code1' as same,
       gym_join_code('11111111-0000-0000-0000-000000000001', true) <> :'code1' as rotated;
select gym_join_code('11111111-0000-0000-0000-000000000001') as code \gset

\echo -- Bob se přidá kódem (hned člen, s mezerou a malými písmeny), starý kód neplatí (1 chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_member_join_code(:'code1');
select gym_member_join_code(lower(substr(:'code', 1, 4) || ' ' || substr(:'code', 5))) = '11111111-0000-0000-0000-000000000001' as joined;
select m ->> 'status' as status, length(m ->> 'token') as token_len from gym_membership('11111111-0000-0000-0000-000000000001') m;
\echo -- Dana požádá (čeká, majitelka dostane push), trenér Cyril nepřijímá (1 chyba), majitelka přijme
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select gym_member_request('11111111-0000-0000-0000-000000000001') as dana;
select gym_membership('11111111-0000-0000-0000-000000000001') ->> 'token' as no_token_yet;
reset role;
select title from push_log where user_id = 'a1111111-1111-1111-1111-111111111111';
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_member_decide('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', true);
select (gym_members_list('11111111-0000-0000-0000-000000000001')) ->> 'join_code' as trainer_sees_code, (gym_members_list('11111111-0000-0000-0000-000000000001')) ->> 'count' as trainer_count;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select jsonb_array_length(l -> 'pending') as pending, l ->> 'count' as members from gym_members_list('11111111-0000-0000-0000-000000000001') l;
select gym_member_decide('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', true);
select x ->> 'name' as name from jsonb_array_elements(gym_members_list('11111111-0000-0000-0000-000000000001', 'da') -> 'members') x;
reset role;
select title from push_log where user_id = 'd4444444-4444-4444-4444-444444444444';
set role authenticated;

\echo -- permanentky: Bob dostane 2 vstupy, Dana měsíční; špatná permanentka (1 chyba), trenér prodávat nesmí (1 chyba)
select gym_pass_add('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', '{"kind":"entries","title":"2 vstupy","entries":2}') is not null as p1;
select gym_pass_add('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444',
  jsonb_build_object('kind', 'time', 'title', 'Měsíční', 'valid_until', current_date + 30)) is not null as p2;
select gym_pass_add('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', '{"kind":"entries","title":"Nic","entries":0}');
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_pass_add('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', '{"kind":"entries","title":"10","entries":10}');

\echo -- vstup (trenér na recepci): Bob kartou → odečte se vstup a push „poslední vstup“; znovu do 10 min = again
reset role;
select token as bob_token from gym_members where user_id = 'b2222222-2222-2222-2222-222222222222' \gset
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select r ->> 'name' as name, r ->> 'result' as result, r -> 'pass' ->> 'entries_left' as left_ from gym_checkin('11111111-0000-0000-0000-000000000001', 'posilka://clen/' || :'bob_token') r;
select r ->> 'result' as again from gym_checkin('11111111-0000-0000-0000-000000000001', :'bob_token') r;
reset role;
select title from push_log where user_id = 'b2222222-2222-2222-2222-222222222222' order by created_at;
update gym_checkins set at = at - interval '1 hour';
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select r ->> 'result' as second, r -> 'pass' ->> 'entries_left' as left_ from gym_checkin('11111111-0000-0000-0000-000000000001', :'bob_token') r;
reset role;
update gym_checkins set at = at - interval '1 hour';
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select r ->> 'result' as third_no_pass from gym_checkin('11111111-0000-0000-0000-000000000001', :'bob_token') r;
\echo -- Dana ručně: časová permanentka se neodečítá
select r ->> 'result' as dana, r -> 'pass' ->> 'kind' as kind from gym_checkin('11111111-0000-0000-0000-000000000001', null, 'd4444444-4444-4444-4444-444444444444') r;
select count(*) as today from gym_visits_today('11111111-0000-0000-0000-000000000001');
\echo -- karta jiné posilovny a neplatný token (2 chyby), cizí člověk seznam členů nevidí (1 chyba)
select gym_checkin('11111111-0000-0000-0000-000000000002', :'bob_token');
select gym_checkin('11111111-0000-0000-0000-000000000001', 'nesmysl');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_members_list('11111111-0000-0000-0000-000000000001');
\echo -- Bob vidí svoje permanentky a návštěvy
select jsonb_array_length(m -> 'visits') as visits, m -> 'passes' -> 0 ->> 'entries_left' as left_, m -> 'passes' -> 0 ->> 'active' as active
  from gym_membership('11111111-0000-0000-0000-000000000001') m;
select x -> 'gym' ->> 'name' as gym, x ->> 'status' as status from my_memberships() x;
\echo -- Bob ukončí členství: posilovna ho nevidí, vstup nejde (1 chyba); po roce se data smažou
select gym_member_leave('11111111-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select (gym_members_list('11111111-0000-0000-0000-000000000001')) ->> 'count' as members_after;
select gym_checkin('11111111-0000-0000-0000-000000000001', :'bob_token');
reset role;
update gym_members set ended_at = now() - interval '400 days' where user_id = 'b2222222-2222-2222-2222-222222222222';
select gym_members_purge();
select (select count(*) from gym_members where user_id = 'b2222222-2222-2222-2222-222222222222') as m,
       (select count(*) from gym_passes where user_id = 'b2222222-2222-2222-2222-222222222222') as p,
       (select count(*) from gym_checkins where user_id = 'b2222222-2222-2222-2222-222222222222') as c;
\echo -- tabulky číst nejde, anon nesmí (2 chyby)
set role authenticated;
select count(*) from gym_passes;
reset role;
set role anon;
select my_memberships();
reset role;
