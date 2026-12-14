\set QUIET 1
reset role;
alter table auth.users add column if not exists email text;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()) on conflict do nothing;
insert into friendships (requester, addressee, status) values
  ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted');
insert into push_tokens (user_id, token) values ('b2222222-2222-2222-2222-222222222222','ExponentPushToken[bob]');

set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select dm_open('b2222222-2222-2222-2222-222222222222') as t \gset
\echo -- Anna: stejná zpráva 3× se stejným klíčem = 1 zpráva, stejné id
select dm_send(:'t', 'Ahoj', '11111111-0000-4000-8000-000000000001') as m1 \gset
select dm_send(:'t', 'Ahoj', '11111111-0000-4000-8000-000000000001') = :'m1' as same_id;
select dm_send(:'t', 'Ahoj jinak', '11111111-0000-4000-8000-000000000001') = :'m1' as same_id_other_text;
\echo -- nový klíč = nová zpráva; starý tvar bez klíče funguje (starší aplikace)
select dm_send(:'t', 'Jdeš?', '11111111-0000-4000-8000-000000000002') <> :'m1' as new_msg;
select dm_send(:'t', 'Bez klíče') is not null as old_call;
select dm_send(p_thread => :'t', p_body => 'Pojmenovaně') is not null as named_call;
select count(*) as anna_msgs from dm_messages(:'t');

reset role;
\echo -- push jen jeden, v tabulce 4 zprávy
select count(*) as pushes from push_log where kind = 'messages';
select count(*) as rows, count(client_id) as with_key from dm_messages;
set role authenticated;

select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
\echo -- Bob se stejným klíčem jako Anna: jeho vlastní nová zpráva (klíč je jen pro odesílatele)
select dm_send(:'t', 'Jo', '11111111-0000-4000-8000-000000000001') <> :'m1' as bob_own;
select string_agg(body, ' | ' order by created_at) as bodies from dm_messages(:'t');

select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
\echo -- Cyril (cizí) s Anniným klíčem: chyba, nic se nevrátí ani neuloží (2 chyby)
select dm_send(:'t', 'haha', '11111111-0000-4000-8000-000000000001');
select dm_send(:'t', 'haha');
\echo -- prázdná zpráva s klíčem: chyba
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select dm_send(:'t', '  ', '11111111-0000-4000-8000-000000000009');
reset role;
\echo -- anon nesmí
set role anon;
select dm_send(:'t', 'x', '11111111-0000-4000-8000-000000000003');
reset role;
select count(*) as total from dm_messages;
