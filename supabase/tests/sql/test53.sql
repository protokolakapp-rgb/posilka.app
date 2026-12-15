\set QUIET 1
-- fáze 6: trenér jako role jednoho účtu (Stát se trenérem, vlastní trenér, odznaky, XP, ověření štítkem, přestat být trenérem)
reset role;
alter table auth.users add column if not exists email text;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into profiles (id, role, name, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna', 'cs'), ('b2222222-2222-2222-2222-222222222222','client','Bob', 'cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril', 'cs'), ('d4444444-4444-4444-4444-444444444444','client','Dana', 'cs');
insert into app_admins (user_id, level) values ('d4444444-4444-4444-4444-444444444444', 'admin');
insert into push_tokens (token, user_id) values ('tA', 'a1111111-1111-1111-1111-111111111111');

set role authenticated;
\echo -- Anna se stane trenérkou: kód, stav; vlastní kód použít nejde (1 chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select role, trainer_at is not null as trainer, trainer_code ~ '^[A-Z2-9]{6}$' as code_ok from trainer_become();
select trainer_code as anna_code from profiles where id = auth.uid() \gset
select s ->> 'trainer' as trainer, s ->> 'verified' as verified, s ->> 'clients' as clients from my_trainer_state() s;
select join_trainer(:'anna_code');
update profiles set listed = true, bio = 'Silový trénink', city = 'Praha' where id = auth.uid();

\echo -- Bob se k ní připojí; Cyril se stane trenérem a Anna je jeho klientka (jeden účet, víc rolí)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select join_trainer(lower(:'anna_code')) as bob_trainer;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select (trainer_become()).trainer_code as cyril_code \gset
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select join_trainer(:'cyril_code') as anna_trainer;
select (select name from profiles where trainer_id = auth.uid()) as anna_clients, (select count(*) from profiles where id = auth.uid() and trainer_id is not null) as has_trainer;
select string_agg(name || ':' || verified, ',') as listed from search_trainers();

\echo -- Anna trénuje sama: sportovní odznaky i XP jako každý; trenérské ukazatele v Režimu Trenér
insert into workouts (client_id, title, exercises) values (auth.uid(), 'Já', '[{"name":"Dřep","sets":5,"reps":5,"weight":60}]');
select count(*) > 0 as athlete_badges from achievements_earned where client_id = auth.uid() and key not in ('mentor', 'full_calendar', 'profile_card', 'mover');
select (achievement_progress(auth.uid(), true) -> 'metrics' ->> 'mentor') as mentor_metric,
       (achievement_progress(auth.uid()) -> 'metrics') ? 'mentor' as athlete_has_mentor,
       (achievement_progress(auth.uid()) -> 'xp' ->> 'total')::int > 0 as athlete_xp;
reset role;
select sum(xp) as anna_xp0 from xp_events('a1111111-1111-1111-1111-111111111111') \gset
insert into achievements_earned (client_id, key, tier) values ('a1111111-1111-1111-1111-111111111111', 'mentor', 1);
select coalesce(sum(xp), 0) - :anna_xp0 as trainer_badge_xp from xp_events('a1111111-1111-1111-1111-111111111111');
set role authenticated;

\echo -- žebříček klientů: Anna jako trenérka vidí Boba, jako klientka Cyrila svůj
reset role; update profiles set leaderboard_opt_in = true where id in ('a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222'); set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select string_agg(name, ',') as as_trainer from leaderboard('trainer');
select string_agg(name, ',') as as_client from leaderboard();

\echo -- ověření: krátká poznámka (1 chyba), žádost, podruhé (1 chyba); Bob není trenér (1 chyba)
select trainer_verify_request('krátké');
select trainer_verify_request('Licence trenéra fitness II. třídy, 5 let praxe') is not null as sent;
select trainer_verify_request('Licence trenéra fitness II. třídy, 5 let praxe');
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select trainer_verify_request('Jsem taky trenér, fakt že jo');
\echo -- admin: Bob ne (1 chyba), Dana vidí žádost a schválí; Anna dostane push a štítek
select admin_trainer_requests();
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select jsonb_array_length(r) as pending, r -> 0 -> 'user' ->> 'name' as who, r -> 0 -> 'user' ->> 'clients' as clients from admin_trainer_requests() r;
select admin_trainer_decide((select (admin_trainer_requests() -> 0 ->> 'id')::uuid), true);
select (admin_stats()) ->> 'trainers' as trainers, (admin_stats()) ->> 'trainer_requests' as waiting;
select name, role from admin_users('') order by name;
reset role;
select title from push_log where user_id = 'a1111111-1111-1111-1111-111111111111';
set role authenticated;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select name, verified from get_trainer('a1111111-1111-1111-1111-111111111111');

\echo -- Anna přestane být trenérkou: Bob bez trenéra, štítek i kód pryč, její vlastní trenér zůstává
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select trainer_at is null as no_trainer, trainer_code is null as no_code, trainer_verified_at is null as no_badge, trainer_id is not null as keeps_coach from switch_to_athlete();
reset role;
select trainer_id is null as bob_free from profiles where id = 'b2222222-2222-2222-2222-222222222222';
set role authenticated;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select count(*) as anna_gone from search_trainers() where name = 'Anna';

\echo -- starší aplikace: registrace s rolí trenéra = sportovec + role trenéra; vypnutí trenéři: nový trenér nevznikne (2 chyby)
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
insert into profiles (id, role, name) values ('e5555555-5555-5555-5555-555555555555', 'trainer', 'Eva');
select role, trainer_at is not null as trainer, trainer_code is not null as code from profiles where id = auth.uid();
reset role;
update app_modules set enabled = false where key = 'trainers';
set role authenticated;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select trainer_become();
reset role;
insert into auth.users (id) values ('f6666666-6666-6666-6666-666666666666');
set role authenticated;
select set_config('request.jwt.claim.sub','f6666666-6666-6666-6666-666666666666',false) \g /dev/null
insert into profiles (id, role, name) values ('f6666666-6666-6666-6666-666666666666', 'trainer', 'Filip');
\echo -- tabulka žádostí z aplikace číst nejde (1 chyba)
select count(*) from trainer_verifications;
