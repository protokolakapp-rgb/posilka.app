\set QUIET 1
-- Zkušební vstup (nastavení, převzetí jednou, nováček / už měl permanentku, upozornění týmu, přehled) a členové, kteří přestávají chodit
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna Majitelka','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob Trenér','bob', now(), 'cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril Člen','cyril', now(), 'cs'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana Nováček','dana', now(), 'en'),
  ('e5555555-5555-5555-5555-555555555555','client','Emil Občas','emil', now(), 'cs')
  on conflict do nothing;
insert into push_tokens (token, user_id) values ('tA', 'a1111111-1111-1111-1111-111111111111'), ('tC', 'c3333333-3333-3333-3333-333333333333');
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());
-- Cyril chodil 2× týdně 8 týdnů, naposledy před 20 dny; Emil přišel jen 2× (nepravidelný), Cyril má platnou permanentku
insert into gym_members (gym_id, user_id, status, joined_at) values
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'active', now() - interval '100 days'),
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', 'active', now() - interval '100 days');
insert into gym_passes (gym_id, user_id, kind, title, valid_from, valid_until) values
  ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'time', 'Měsíční', current_date - 40, current_date + 20);
insert into gym_checkins (gym_id, user_id, at)
  select '11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', now() - make_interval(days => 20 + g * 3) from generate_series(0, 17) g;
insert into gym_checkins (gym_id, user_id, at) values
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', now() - interval '30 days'),
  ('11111111-0000-0000-0000-000000000001', 'e5555555-5555-5555-5555-555555555555', now() - interval '60 days');

set role authenticated;
\echo -- Dana: posilovna zkoušku nenabízí (chyba); trenér nastavit nemůže (chyba)
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select t ->> 'on' as on_, t ->> 'state' as state, t -> 'stats' = 'null'::jsonb as no_stats from gym_trial('11111111-0000-0000-0000-000000000001') t;
select gym_trial_claim('11111111-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_trial_set('11111111-0000-0000-0000-000000000001', true, 1, 14, 'Ručník s sebou');
\echo -- Anna zapne 2 vstupy na 14 dní; špatné hodnoty neprojdou (chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_trial_set('11111111-0000-0000-0000-000000000001', true, 5, 14, null);
select gym_trial_set('11111111-0000-0000-0000-000000000001', true, 2, 14, 'Ručník s sebou');
select t ->> 'on' as on_, t ->> 'entries' as entries, t ->> 'days' as days, t ->> 'state' as state, t -> 'stats' ->> 'total' as total
  from gym_trial('11111111-0000-0000-0000-000000000001') t;
\echo -- Cyril už permanentku měl (chyba), Dana si zkoušku vezme: je členkou se 2 vstupy, Anna má push
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_trial('11111111-0000-0000-0000-000000000001') ->> 'state' as cyril;
select gym_trial_claim('11111111-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select gym_trial('11111111-0000-0000-0000-000000000001') ->> 'state' as dana_before;
select gym_trial_claim('11111111-0000-0000-0000-000000000001') is not null as claimed;
select m ->> 'status' as status, m -> 'passes' -> 0 ->> 'title' as pass, m -> 'passes' -> 0 ->> 'entries_left' as left_,
       (m -> 'passes' -> 0 ->> 'valid_until')::date = current_date + 14 as until14, m -> 'passes' -> 0 ->> 'note' as note
  from gym_membership('11111111-0000-0000-0000-000000000001') m;
\echo -- podruhé ne (chyba)
select gym_trial_claim('11111111-0000-0000-0000-000000000001');
reset role;
select title, body from push_log where user_id = 'a1111111-1111-1111-1111-111111111111' order by created_at desc limit 1;
set role authenticated;
\echo -- přehled pro tým: Dana čeká; po vstupu „přišla“; po koupi permanentky „koupila“
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select x ->> 'name' as name, x ->> 'status' as status from jsonb_array_elements(gym_trials_list('11111111-0000-0000-0000-000000000001')) x;
select gym_checkin('11111111-0000-0000-0000-000000000001', null, 'd4444444-4444-4444-4444-444444444444') ->> 'result' as checkin;
select x ->> 'status' as status, x ->> 'visits' as visits from jsonb_array_elements(gym_trials_list('11111111-0000-0000-0000-000000000001')) x;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_pass_add('11111111-0000-0000-0000-000000000001', 'd4444444-4444-4444-4444-444444444444', '{"kind":"entries","title":"10 vstupů","entries":10}') is not null as sold;
select x ->> 'status' as status from jsonb_array_elements(gym_trials_list('11111111-0000-0000-0000-000000000001')) x;
select t -> 'stats' as stats from gym_trial('11111111-0000-0000-0000-000000000001') t;
\echo -- Dana v týmu nic nevidí (chyba)
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select gym_trials_list('11111111-0000-0000-0000-000000000001');

\echo -- přestávají chodit: jen Cyril (pravidelný, 20 dní pryč, má permanentku), Emil ne (nechodil pravidelně), Dana ne (byla dnes)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select x ->> 'name' as name, x ->> 'days' as days, x ->> 'per_week' as per_week, x ->> 'pass' as pass, x ->> 'can_nudge' as trainer_can
  from jsonb_array_elements(gym_members_at_risk('11111111-0000-0000-0000-000000000001')) x;
\echo -- trenér psát nemůže (chyba); Anna pošle „Chybíš nám“, Cyril dostane push; podruhé do 14 dní ne (chyba)
select gym_member_nudge('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_member_nudge('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333');
select gym_member_nudge('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333');
select x ->> 'can_nudge' as can_nudge, x ->> 'nudged_at' is not null as nudged from jsonb_array_elements(gym_members_at_risk('11111111-0000-0000-0000-000000000001')) x;
reset role;
select kind, title, body from push_log where user_id = 'c3333333-3333-3333-3333-333333333333' order by created_at desc limit 1;
\echo -- Cyril přijde → ze seznamu zmizí
set role authenticated;
select gym_checkin('11111111-0000-0000-0000-000000000001', null, 'c3333333-3333-3333-3333-333333333333') ->> 'result' as checkin;
select jsonb_array_length(gym_members_at_risk('11111111-0000-0000-0000-000000000001')) as at_risk;
\echo -- vypnutí zkoušky
select gym_trial_set('11111111-0000-0000-0000-000000000001', false);
select gym_trial('11111111-0000-0000-0000-000000000001') ->> 'on' as on_;
reset role;
select count(*) as activity from _activity_days(current_date - 1) where user_id = 'd4444444-4444-4444-4444-444444444444';
