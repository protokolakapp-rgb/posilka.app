\set QUIET 1
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
set role authenticated;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222'); select register_push_token('ExponentPushToken[jana]', 'android');
select pg_temp.as_user('11111111-1111-1111-1111-111111111111'); select register_push_token('ExponentPushToken[petr]', 'android');
reset role;
delete from push_log;
\echo == připomínky
insert into sessions (id, trainer_id, client_id, start_at, status, proposed_by, place) values
  ('dddddddd-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222', now() + interval '20 hours', 'confirmed', '11111111-1111-1111-1111-111111111111', 'Gym'),
  ('dddddddd-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222', now() + interval '30 minutes', 'confirmed', '11111111-1111-1111-1111-111111111111', null),
  ('dddddddd-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222', now() + interval '2 hours', 'confirmed', '11111111-1111-1111-1111-111111111111', null),
  ('dddddddd-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222', now() + interval '20 hours', 'proposed', '11111111-1111-1111-1111-111111111111', null);
delete from push_log;
\echo -- poprvé: den předem (1), hodinu předem (1) = 2 termíny, termín za 2 h ani návrh nic
select send_session_reminders();
select p.name, l.kind, l.title, l.body from push_log l join profiles p on p.id = l.user_id order by l.id;
\echo -- podruhé nic (0)
select send_session_reminders();
\echo -- přesun termínu → připomínky znovu; Jana má připomínky vypnuté → jen Petr
update profiles set notify_prefs = '{"reminders": false}' where id = '22222222-2222-2222-2222-222222222222';
update sessions set start_at = now() + interval '22 hours' where id = 'dddddddd-0000-0000-0000-000000000001';
delete from push_log;
select send_session_reminders();
select p.name, l.title from push_log l join profiles p on p.id = l.user_id order by l.id;
\echo -- klient ani anon funkci volat nesmí (2 chyby)
set role authenticated; select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select send_session_reminders();
reset role; set role anon; select send_session_reminders();
reset role;
\echo == odznaky trenéra
insert into auth.users values ('55555555-5555-5555-5555-555555555555'), ('66666666-6666-6666-6666-666666666666') on conflict do nothing;
insert into profiles (id, role, name, trainer_id) values
  ('55555555-5555-5555-5555-555555555555','client','Klára Malá','11111111-1111-1111-1111-111111111111'),
  ('66666666-6666-6666-6666-666666666666','client','Eva Dlouhá','11111111-1111-1111-1111-111111111111');
update profiles set listed = true, bio = 'Trenér', city = 'Brno', specializations = '{silova}', price_per_session = 600 where id = '11111111-1111-1111-1111-111111111111';
insert into sessions (trainer_id, client_id, start_at, status, proposed_by)
  select '11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222', date_trunc('month', now()) - interval '1 month' + (g || ' hours')::interval, 'confirmed', '11111111-1111-1111-1111-111111111111'
  from generate_series(1, 20) g;
set role authenticated; select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
\echo -- refresh trenéra: mentor 1 (3 klienti), plný kalendář, vizitka
select key, tier from refresh_achievements() order by key, tier;
\echo -- ukazatele trenéra:
select achievement_progress(auth.uid())->'metrics';
\echo -- Petr nevidí odznaky jako klient (žádné klientské klíče):
select count(*) from achievements_earned where client_id = auth.uid() and key in ('first_workout','streak_weeks');
\echo -- Hybatel: výzva splněná klientkou se trenérovi započítá
select title from create_challenge('Jeden trénink', 'workouts', 1, current_date, current_date + 3, null);
select pg_temp.as_user('55555555-5555-5555-5555-555555555555');
select count(*) from join_challenge((select id from challenges where title = 'Jeden trénink'));
insert into workouts (client_id, title, exercises) values (auth.uid(), 'K', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]');
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select (achievement_progress(auth.uid())->'metrics'->>'mover') as hybatel;
\echo -- klient vidí jen své (trenérovy odznaky ne):
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select count(*) from achievements_earned where client_id = '11111111-1111-1111-1111-111111111111';
\echo -- klient nesmí číst přehled trenéra (chyba):
select achievement_progress('11111111-1111-1111-1111-111111111111');
reset role;
\echo -- text upozornění pro trenérské odznaky:
select _ach_title('mentor', 2), _ach_title('mover', 1), _ach_title('full_calendar', 1);
