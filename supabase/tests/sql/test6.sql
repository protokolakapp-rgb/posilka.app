\set QUIET 1
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
set role authenticated;
\echo == tokeny
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select register_push_token('ExponentPushToken[jana-1]', 'android');
\echo -- chyba: neplatný token
select register_push_token('nesmysl', 'android');
\echo -- chyba: Jana tokeny nevidí
select count(*) from push_tokens;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select register_push_token('ExponentPushToken[petr-1]', 'android');
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select register_push_token('ExponentPushToken[bob-1]', 'android');
\echo == termín: Petr navrhne → Jana dostane upozornění
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into sessions (id, trainer_id, client_id, start_at, place) values
  ('cccccccc-0000-0000-0000-000000000001', auth.uid(), '22222222-2222-2222-2222-222222222222', '2026-12-08 17:00+00', 'Gym');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select status from set_session_status('cccccccc-0000-0000-0000-000000000001', 'confirmed');
\echo -- Jana vypne termíny; Petr zruší → Jana nic nedostane
update profiles set notify_prefs = '{"sessions": false}' where id = auth.uid();
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select status from set_session_status('cccccccc-0000-0000-0000-000000000001', 'cancelled');
\echo == pochvala, trénink od trenéra, vlastní trénink
select key from send_kudos('22222222-2222-2222-2222-222222222222', 'Skvělá práce', 'Jen tak dál');
insert into workouts (client_id, title, exercises) values ('22222222-2222-2222-2222-222222222222', 'Od Petra', '[{"name":"Dřep","sets":5,"reps":5,"weight":60}]');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into workouts (client_id, title, exercises) values (auth.uid(), 'Sama', '[{"name":"Dřep","sets":5,"reps":5,"weight":70}]');
\echo == výzva pro všechny
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select title from create_challenge('Prosinec', 'workouts', 5, current_date, current_date + 10, null);
\echo == žádost Boba a přijetí
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select status from request_trainer('11111111-1111-1111-1111-111111111111', 'Chci zhubnout');
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select status from respond_trainer_request((select id from trainer_requests where client_id = '33333333-3333-3333-3333-333333333333'), true);
reset role;
\echo == odeslaná upozornění (komu, druh, titulek, text, odkaz):
select p.name, l.kind, l.title, l.body, l.url from push_log l join profiles p on p.id = l.user_id order by l.id;
\echo -- volání Expo (počet, adresa, první zpráva):
select count(*), min(url) from net.calls;
select body->0->>'to' as komu, body->0->'data'->>'url' as odkaz, body->0->>'channelId' as kanal from net.calls order by id limit 1;
\echo == odhlášení tokenu
set role authenticated;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select unregister_push_token('ExponentPushToken[jana-1]');
\echo -- cizí token odhlásit nejde (Petrův zůstává):
select unregister_push_token('ExponentPushToken[petr-1]');
reset role;
select token from push_tokens order by token;
\echo == aktivita z hodinek
set role authenticated;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into activity_days (client_id, date, steps, avg_hr, sleep_min, exercises, sources) values
  (auth.uid(), current_date, 8500, 72, 430, '[{"type":"Běh","minutes":35}]', '{com.garmin.android.apps.connectmobile}')
  on conflict (client_id, date) do update set steps = excluded.steps;
insert into activity_days (client_id, date, steps) values (auth.uid(), current_date, 9100)
  on conflict (client_id, date) do update set steps = excluded.steps;
select steps from activity_days;
\echo -- chyba: Jana nezapíše aktivitu Bobovi
insert into activity_days (client_id, date, steps) values ('33333333-3333-3333-3333-333333333333', current_date, 1);
\echo -- chyba: nesmyslné kroky
insert into activity_days (client_id, date, steps) values (auth.uid(), current_date - 1, 999999);
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
\echo -- trenér vidí Janinu aktivitu (1):
select count(*) from activity_days;
\echo -- trenér ji nezmění (0 řádků):
update activity_days set steps = 1;
select steps from activity_days;
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
\echo -- cizí trenér nic (0):
select count(*) from activity_days;
reset role; set role anon;
\echo -- anon: chyba
select count(*) from activity_days;
