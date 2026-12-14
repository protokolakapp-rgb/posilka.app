\set QUIET 1
reset role;
alter table auth.users add column if not exists email text;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now()) on conflict do nothing;
insert into friendships (requester, addressee, status) values
  ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted'),
  ('a1111111-1111-1111-1111-111111111111','d4444444-4444-4444-4444-444444444444','accepted');
insert into app_admins (user_id, level) values ('d4444444-4444-4444-4444-444444444444','admin') on conflict do nothing;
insert into push_tokens (user_id, token) values ('b2222222-2222-2222-2222-222222222222','ExponentPushToken[bob]');

set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- Anna píše Bobovi (přítel); Cyrilovi nesmí (chyba)
select dm_open('b2222222-2222-2222-2222-222222222222') is not null as opened \gset
select dm_open('b2222222-2222-2222-2222-222222222222') as t \gset
select dm_open('c3333333-3333-3333-3333-333333333333');
select dm_send(:'t', '  Ahoj Bobe 💪  ') is not null as sent1;
select dm_send(:'t', 'Jdeš zítra?') is not null as sent2;
select dm_send(:'t', '   ');
select name, last_body, last_mine, unread, can_write from dm_threads();
\echo -- přímo tabulky číst nejde (chyba), řádek konverzace ano
select count(*) from dm_messages;
select count(*) as my_thread_rows from dm_threads;

reset role;
\echo -- push: jen 1 (druhá zpráva do 3 minut nepřečtená), bez textu v logu
select count(*) as pushes, max(coalesce(body, '-')) as logged_body from push_log where kind = 'messages';
set role authenticated;

select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
\echo -- Bob: 2 nepřečtené, přečte, odpoví
select dm_unread() as bob_unread;
select body, mine from dm_messages(:'t') order by created_at;
select dm_read(:'t');
select dm_unread() as bob_unread_after;
select dm_send(:'t', 'Jasně, v 6') as bob_msg \gset
select (dm_thread(:'t'))->'other'->>'name' as other, (dm_thread(:'t'))->>'can_write' as can_write;

select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
\echo -- Cyril cizí konverzaci nevidí (3 chyby), nic v seznamu
select dm_messages(:'t');
select dm_send(:'t', 'haha');
select dm_thread(:'t');
select count(*) as cyril_threads from dm_threads();
select count(*) as cyril_rows from dm_threads;

select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- Anna: nahlásí Bobovu zprávu, svou nahlásit nejde (chyba), smaže svou zprávu
select report_content('message', :'bob_msg', 'harassment', 'test');
select report_content('message', (select id from dm_messages(:'t') where mine limit 1), 'spam', null);
select dm_delete((select id from dm_messages(:'t') where mine order by created_at limit 1));
select coalesce(body, '(smazaná)') as body, deleted from dm_messages(:'t') order by created_at;
select dm_delete(:'bob_msg');

select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
\echo -- moderátorka: vidí zprávu ve frontě a kontext, skryje ji
select target_kind, nick, content from mod_queue();
select sender, coalesce(body, '-') as body, reported from mod_message_context(:'bob_msg');
select mod_resolve('message', :'bob_msg', 'hide', 'Obtěžování');

select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select coalesce(body, '-') as body, hidden from dm_messages(:'t') where not mine;
\echo -- konec přátelství: psát nejde (chyba), historie zůstane
reset role;
delete from friendships where requester = 'a1111111-1111-1111-1111-111111111111' and addressee = 'b2222222-2222-2222-2222-222222222222';
set role authenticated;
select dm_send(:'t', 'Haló?');
select (dm_thread(:'t'))->>'reason' as reason, count(*) as msgs from dm_messages(:'t');
\echo -- blokování: konverzace zmizí, psát ani číst nejde (2 chyby)
reset role;
insert into friendships (requester, addressee, status) values ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted');
insert into blocks (blocker_id, blocked_id) values ('b2222222-2222-2222-2222-222222222222','a1111111-1111-1111-1111-111111111111');
set role authenticated;
select count(*) as anna_threads from dm_threads();
select dm_send(:'t', 'Haló?');
select dm_messages(:'t');
reset role;
delete from blocks;
set role authenticated;
\echo -- smazat konverzaci u sebe: zmizí Anně, Bobovi zůstane
select dm_clear(:'t');
select count(*) as anna_threads, dm_unread() as anna_unread from dm_threads();
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select count(*) as bob_threads from dm_threads();
\echo -- modul komunity vypnutý: dm_unread 0, dm_threads chyba
reset role;
update profiles set modules_off = array['social'] where id = 'b2222222-2222-2222-2222-222222222222';
set role authenticated;
select dm_unread() as off_unread;
select dm_threads();
\echo -- anonym nic
reset role; set role anon;
select dm_unread();
reset role;
