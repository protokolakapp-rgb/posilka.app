\set QUIET 1
-- Měsíční souhrn (živě i uložený snímek, upozornění majitelce) a export do CSV (odkaz, jen service_role, vypršení)
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555')
  on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'en'),
  ('c3333333-3333-3333-3333-333333333333','client','Novák; "Cyril"','cyril', now(), 'cs'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','dana', now(), 'cs'),
  ('e5555555-5555-5555-5555-555555555555','client','=Eva','eva', now(), 'cs')
  on conflict do nothing;
insert into push_tokens (token, user_id) values ('tA', 'a1111111-1111-1111-1111-111111111111'), ('tB', 'b2222222-2222-2222-2222-222222222222');
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'trainer');
-- ověřená od začátku minulého měsíce
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358',
  (date_trunc('month', _today()) - interval '1 month')::timestamp at time zone 'Europe/Prague');
select (date_trunc('month', _today()) - interval '1 month')::date as m0, date_trunc('month', _today())::date as m1 \gset
insert into gym_members (gym_id, user_id, status, joined_at, ended_at) values
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'active', (:'m0'::date + 2)::timestamp at time zone 'Europe/Prague', null),
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', 'active', (:'m0'::date + 4)::timestamp at time zone 'Europe/Prague', null),
  ('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', 'ended', (:'m0'::date + 1)::timestamp at time zone 'Europe/Prague',
   (:'m0'::date + 20)::timestamp at time zone 'Europe/Prague');
insert into gym_passes (gym_id, user_id, kind, title, entries_total, entries_left, valid_from, created_by, created_at) values
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'entries', '10 vstupů', 10, 7, :'m0'::date + 2,
   'a1111111-1111-1111-1111-111111111111', (:'m0'::date + 2)::timestamp at time zone 'Europe/Prague');
-- minulý měsíc: Cyril 3× (jednou sám u dveří), Dana 1×; tento měsíc Cyril 1×
insert into gym_checkins (gym_id, user_id, pass_id, at, by_user)
select '11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', (select id from gym_passes limit 1),
       (:'m0'::date + i)::timestamp at time zone 'Europe/Prague' + interval '18 hours',
       case when i = 5 then 'c3333333-3333-3333-3333-333333333333'::uuid else 'a1111111-1111-1111-1111-111111111111'::uuid end
  from generate_series(3, 5) i;
insert into gym_checkins (gym_id, user_id, at, by_user) values
  ('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', (:'m0'::date + 10)::timestamp at time zone 'Europe/Prague' + interval '7 hours', 'a1111111-1111-1111-1111-111111111111'),
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', (:'m1'::date)::timestamp at time zone 'Europe/Prague' + interval '9 hours', 'a1111111-1111-1111-1111-111111111111');

set role authenticated;
\echo -- majitelka: minulý měsíc (4 vstupy, 2 lidé, 1 sám, 3 s permanentkou, nejvíc v 18 h; 3 noví, 1 odešel; 1 permanentka)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select s -> 'data' -> 'visits' ->> 'total' as total, s -> 'data' -> 'visits' ->> 'people' as people, s -> 'data' -> 'visits' ->> 'self' as self,
       s -> 'data' -> 'visits' ->> 'with_pass' as with_pass, s -> 'data' -> 'visits' ->> 'h' as h, s -> 'data' ->> 'partial' as partial,
       s -> 'data' -> 'members' ->> 'joined' as joined, s -> 'data' -> 'members' ->> 'ended' as ended, s -> 'data' -> 'members' ->> 'active' as active,
       s -> 'data' -> 'passes' ->> 'sold' as sold, s ->> 'prev' is null as no_prev, jsonb_array_length(s -> 'months') as months
  from gym_month_summary('11111111-0000-0000-0000-000000000001', :'m0') s;
\echo -- bez měsíce = běžící měsíc (zatím), s předchozím k porovnání
select s ->> 'month' = :'m1' as cur, s -> 'data' ->> 'partial' as partial, s -> 'data' -> 'visits' ->> 'total' as total,
       s -> 'prev' -> 'visits' ->> 'total' as prev_total
  from gym_month_summary('11111111-0000-0000-0000-000000000001') s;
\echo -- trenér souhrn nevidí (chyba), cizí člověk taky ne (chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_month_summary('11111111-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_month_summary('11111111-0000-0000-0000-000000000001');

\echo -- měsíční běh: snímek + upozornění jen majitelce; podruhé nic; běžně (mimo 1. den 9:00) nic
reset role;
select gym_monthly_run(true) as sent_first, gym_monthly_run(true) as sent_again;
select count(*) as reports, min(month) = :'m0' as month_ok, min((data -> 'visits' ->> 'total')::int) as total from gym_monthly_reports;
select title like 'Dojo Vinohrady: souhrn za %' as title_ok, body from push_log where kind = 'clubs';
\echo -- uložený snímek má přednost (i když se data později změní)
delete from gym_checkins where user_id = 'd4444444-4444-4444-4444-444444444444';
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select s -> 'data' -> 'visits' ->> 'total' as stored_total from gym_month_summary('11111111-0000-0000-0000-000000000001', :'m0') s;

\echo -- export: trenér nemůže (chyba), špatný druh (chyba), víc než rok (chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_export_link('11111111-0000-0000-0000-000000000001', 'members');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_export_link('11111111-0000-0000-0000-000000000001', 'everything');
select gym_export_link('11111111-0000-0000-0000-000000000001', 'checkins', _today() - 400, _today());
select gym_export_link('11111111-0000-0000-0000-000000000001', 'members') as t_members \gset
select gym_export_link('11111111-0000-0000-0000-000000000001', 'checkins', :'m0', _today()) as t_checkins \gset
select gym_export_link('11111111-0000-0000-0000-000000000001', 'passes') as t_passes \gset
select length(:'t_members') as token_len;
\echo -- aplikace soubor vyměnit nemůže (chyba)
select gym_export_take(:'t_members');

reset role;
set role service_role;
\echo -- členové: hlavička, uvozovky a středník v uvozovkách, =Eva s apostrofem (vzorec), Dana (ukončená) chybí
select x ->> 'filename' like 'posilka-clenove-%.csv' as fname, x ->> 'csv' as csv from gym_export_take(:'t_members') x;
\echo -- vstupy: Danu (ukončená) nevidí, sám u vstupu vs. recepce
select x ->> 'filename' like 'posilka-vstupy-%.csv' as fname, x ->> 'csv' like '%sám u vstupu%' as has_self,
       array_length(string_to_array(x ->> 'csv', E'\r\n'), 1) as lines, x ->> 'csv' like '%Dana%' as has_dana
  from gym_export_take(:'t_checkins') x;
\echo -- permanentky
select x ->> 'csv' as csv from gym_export_take(:'t_passes') x;
\echo -- neplatný token, vypršelý (10 min) a po 5 staženích null
select gym_export_take('nope') is null as bad;
reset role;
update gym_export_links set created_at = now() - interval '11 minutes' where token = :'t_passes';
update gym_export_links set uses = 5 where token = :'t_checkins';
set role service_role;
select gym_export_take(:'t_passes') is null as expired, gym_export_take(:'t_checkins') is null as used_up;
reset role;
\echo -- staré odkazy se uklidí
update gym_export_links set created_at = now() - interval '2 days';
select gym_monthly_run() >= 0 as ran;
select count(*) as links_left from gym_export_links;
\echo -- anonym nic (chyba)
set role anon;
select gym_month_summary('11111111-0000-0000-0000-000000000001');
reset role;
