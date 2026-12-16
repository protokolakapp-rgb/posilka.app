\set QUIET 1
-- Připomínky členům (konec permanentky, chybíš nám) a cílené novinky (členové, bez permanentky, nechodí)
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555')
  on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active');
insert into profiles (id, role, name, nick, social_ok_at, home_gym, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), null, 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), null, 'cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), null, 'en'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now(), '11111111-0000-0000-0000-000000000001', 'cs'),
  ('e5555555-5555-5555-5555-555555555555','client','Eva','eva', now(), null, 'cs')
  on conflict do nothing;
insert into push_tokens (token, user_id) values ('tB', 'b2222222-2222-2222-2222-222222222222'), ('tC', 'c3333333-3333-3333-3333-333333333333'),
  ('tD', 'd4444444-4444-4444-4444-444444444444'), ('tE', 'e5555555-5555-5555-5555-555555555555');
-- Anna majitelka; Bob člen (permanentka končí za 3 dny, chodí), Cyril člen (bez permanentky, naposledy před 21 dny),
-- Eva členka (časová permanentka končí za 3 dny, ale má už novou), Dana jen „moje posilovna“
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());
insert into gym_members (gym_id, user_id, status) values
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'active'),
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'active'),
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', 'active');
insert into gym_passes (gym_id, user_id, kind, title, valid_from, valid_until, entries_total, entries_left) values
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'time', 'Měsíční', current_date - 27, current_date + 3, null, null),
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', 'time', 'Měsíční', current_date - 27, current_date + 3, null, null),
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', 'time', 'Další měsíc', current_date + 4, current_date + 33, null, null);
insert into gym_checkins (gym_id, user_id, at) values
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', now() - interval '1 day'),
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', ((current_date - 21) + time '18:00') at time zone 'Europe/Prague'),
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', now() - interval '2 days');
-- lekce zítra s volným místem (přihlašování otevřené)
insert into gym_classes (id, gym_id, title, weekday, start_time, duration_min, capacity, book_days) values
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Kruháč', 1, '18:00', 60, 10, 7);
insert into class_sessions (class_id, gym_id, starts_at, duration_min, capacity, title) values
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() + interval '1 day', 60, 10, 'Kruháč');

\echo -- výchozí nastavení: konec permanentky zapnutý, chybíš nám vypnutý
reset role;
select gym_reminders_run(true) as sent_default;
select kind, title, body from push_log where kind = 'gym_reminders' order by title;
\echo -- podruhé se nic neposílá
select gym_reminders_run(true) as sent_again;

\echo -- majitelka zapne „chybíš nám“ (Cyril dostane anglicky s volnou lekcí)
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_reminders_save('11111111-0000-0000-0000-000000000001', true, true);
reset role;
select gym_reminders_run(true) as sent_comeback;
select title, body like 'Free spot: Kruháč%' as with_class from push_log where kind = 'gym_reminders' and user_id = 'c3333333-3333-3333-3333-333333333333';
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select r ->> 'pass_end' as pass_end, r ->> 'comeback' as comeback, r -> 'sent_30' as sent from gym_reminders('11111111-0000-0000-0000-000000000001') r;

\echo -- Cyril teď nepřišel 35 dní
reset role;
update gym_checkins set at = now() - interval '35 days' where user_id = 'c3333333-3333-3333-3333-333333333333';
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- kolik lidí dostane novinku podle „komu“
select gym_news_audience('11111111-0000-0000-0000-000000000001') as audience;
\echo -- cílená novinka pro nechodící (Cyril): veřejně ji nikdo jiný nevidí
select gym_news_create('11111111-0000-0000-0000-000000000001', 'Vrať se k nám', 'Tento týden vstup zdarma', 'inactive') is not null as created;
select gym_news_create('11111111-0000-0000-0000-000000000001', 'Vánoční otevírací doba', null) is not null as created_all;
reset role;
select title, audience, recipients from gym_news order by created_at;
select count(*) as pushes_inactive from push_log where kind = 'gym_news' and title = 'Dojo Vinohrady' and body = 'Vrať se k nám';
select count(*) as pushes_all from push_log where kind = 'gym_news' and body = 'Vánoční otevírací doba';
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select string_agg(x ->> 'title', ' | ' order by x ->> 'title') as cyril_sees from gym_news_list('11111111-0000-0000-0000-000000000001') x;
select my_gym_news() ->> 'title' as cyril_home;
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select string_agg(x ->> 'title', ' | ') as dana_sees, bool_and(x -> 'recipients' = 'null'::jsonb) as no_counts from gym_news_list('11111111-0000-0000-0000-000000000001') x;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select string_agg((x ->> 'audience') || ':' || (x ->> 'recipients'), ', ' order by x ->> 'audience') as owner_sees from gym_news_list('11111111-0000-0000-0000-000000000001') x;

\echo -- člen nastavení ani počty nevidí (3 chyby), špatné „komu“ (1 chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_reminders('11111111-0000-0000-0000-000000000001');
select gym_reminders_save('11111111-0000-0000-0000-000000000001', false, false);
select gym_news_audience('11111111-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_news_create('11111111-0000-0000-0000-000000000001', 'Test', null, 'vip');
\echo -- odeslání nejde zavolat z aplikace (1 chyba)
select gym_reminders_run(true);
