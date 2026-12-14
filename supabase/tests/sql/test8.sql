\set QUIET 1
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
set role authenticated;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
\echo -- trenér nastaví délky 45 a 60:
update profiles set session_durations = '{45,60}', listed = true, city = 'Brno', bio = 'x', specializations = '{silova}' where id = auth.uid();
select session_durations from profiles where id = auth.uid();
\echo -- chyba: nesmyslná délka 5 min
update profiles set session_durations = '{5}' where id = auth.uid();
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
\echo -- Jana navrhne 60 min (ok), 90 min (chyba):
insert into sessions (trainer_id, client_id, start_at, duration, proposed_by) values ('11111111-1111-1111-1111-111111111111', auth.uid(), now() + interval '2 days', 60, auth.uid());
insert into sessions (trainer_id, client_id, start_at, duration, proposed_by) values ('11111111-1111-1111-1111-111111111111', auth.uid(), now() + interval '3 days', 90, auth.uid());
\echo -- Jana nemůže změnit délky trenérovi (0 řádků):
update profiles set session_durations = null where id = '11111111-1111-1111-1111-111111111111';
\echo -- vyhledávání: 60 najde (1), 90 nenajde (0), bez filtru (1); get_trainer vrátí délky
select count(*) from search_trainers(p_duration := 60);
select count(*) from search_trainers(p_duration := 90);
select count(*) from search_trainers();
select session_durations from get_trainer('11111111-1111-1111-1111-111111111111');
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
\echo -- trenér bez omezení → 90 min projde
update profiles set session_durations = '{}' where id = auth.uid();
insert into sessions (trainer_id, client_id, start_at, duration, proposed_by) values (auth.uid(), '22222222-2222-2222-2222-222222222222', now() + interval '4 days', 90, auth.uid());
select count(*) from search_trainers(p_duration := 90);
