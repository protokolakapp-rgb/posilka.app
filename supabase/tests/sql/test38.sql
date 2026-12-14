\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()) on conflict do nothing;
\echo -- po migracích: první požadavek (posilovny) a hned druhý (posilovny + obce)
select count(*) as requests, count(*) filter (where endpoint is not null) as with_endpoint from gym_imports;
\echo -- odpověď s obcemi a posilovnami: okraj Prahy = Praha, u Jesenice = Jesenice, adresa z OSM má přednost
insert into net._http_response (id, status_code, content)
select (select request_id from gym_imports order by id desc limit 1), 200, jsonb_build_object('elements',
  '[{"type":"node","id":1,"lat":50.0875,"lon":14.4213,"tags":{"place":"city","name":"Praha","population":"1357326"}},
    {"type":"node","id":2,"lat":50.1361,"lon":14.6283,"tags":{"place":"village","name":"Zeleneč","population":"3200"}},
    {"type":"node","id":3,"lat":49.9681,"lon":14.5133,"tags":{"place":"town","name":"Jesenice","population":"11000"}},
    {"type":"node","id":4,"lat":49.1951,"lon":16.6068,"tags":{"place":"city","name":"Brno","population":"400000"}},
    {"type":"node","id":5,"lat":49.0,"lon":15.0,"tags":{"place":"village"}},
    {"type":"node","id":101,"lat":50.1060,"lon":14.5800,"tags":{"leisure":"fitness_centre","name":"Gym Černý Most"}},
    {"type":"node","id":102,"lat":49.9700,"lon":14.5150,"tags":{"leisure":"fitness_centre","name":"Fit Jesenice"}},
    {"type":"way","id":103,"center":{"lat":49.2100,"lon":16.6000},"tags":{"leisure":"fitness_centre","name":"Brno Gym"}},
    {"type":"node","id":104,"lat":50.08,"lon":14.45,"tags":{"leisure":"fitness_centre","name":"Fitness Žižkov","addr:city":"Praha 3"}},
    {"type":"node","id":105,"lat":48.0,"lon":12.0,"tags":{"leisure":"fitness_centre","name":"Daleko"}}]'::jsonb)::text;
select gyms_osm_ingest() as gyms_in;
select places from gym_imports order by id desc limit 1;
select name, city, area from gyms order by name;
\echo -- hledání podle dopočítané obce + zobrazení
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select x->>'name' name, x->>'city' city from gyms_search('praha') x order by 1;
select x->>'name' name from gyms_search('jesenice') x;
reset role;
\echo -- tick: import má jen 4 posilovny a 4 obce → není úplný → nový pokus až za hodinu
select gyms_osm_tick() as tick_now;
update gym_imports set requested_at = requested_at - interval '2 hours';
select gyms_osm_tick() as tick_later;
select endpoint from gym_imports order by id desc limit 1;
\echo -- chybová stránka s kódem 200 a useknutá odpověď se nepoužijí
insert into net._http_response (id, status_code, content) select (select request_id from gym_imports order by id desc limit 1), 200, '<html>Error</html>';
select gyms_osm_ingest(); select error from gym_imports order by id desc limit 1;
update gym_imports set requested_at = requested_at - interval '2 hours';
select gyms_osm_tick() \g /dev/null
insert into net._http_response (id, status_code, content) select (select request_id from gym_imports order by id desc limit 1), 200,
  '{"remark":"runtime error: Query timed out in \"query\" at line 1 after 180 seconds.","elements":[{"type":"node","id":999,"lat":50,"lon":14,"tags":{"leisure":"fitness_centre","name":"Useknutá"}}]}';
select gyms_osm_ingest(); select left(error, 30) as err from gym_imports order by id desc limit 1;
select count(*) as no_partial from gyms where name = 'Useknutá';
\echo -- nejvýš 12 pokusů za 2 dny, server mimo seznam nejde
update gym_imports set requested_at = now() - interval '2 hours' where requested_at > now() - interval '2 hours';
insert into gym_imports (request_id, requested_at, done_at, error) select null, now() - interval '3 hours', now(), 'x' from generate_series(1, 12);
select gyms_osm_tick() as gave_up;
select gyms_osm_request('https://zlo.example/api');
\echo -- úplný import (≥ 100 posiloven, ≥ 1000 obcí) → tick dál nežádá
insert into gym_imports (request_id, requested_at, done_at, found, places) values (null, now() - interval '3 hours', now(), 500, 6000);
select gyms_osm_tick() as tick_ok;
\echo -- aplikace nemá přístup k obcím ani k ticku
set role authenticated;
select count(*) from gym_places;
select gyms_osm_tick();
