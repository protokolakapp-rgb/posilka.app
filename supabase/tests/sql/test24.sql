\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name) values ('a1111111-1111-1111-1111-111111111111','client','Anna'), ('b2222222-2222-2222-2222-222222222222','client','Bob') on conflict do nothing;
insert into workouts (client_id, created_by, date, title, exercises, created_at) values
 ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - 10, 'Nohy', '[{"name":"Dřep","sets":3,"reps":5,"weight":80}]', now() - interval '10 days'),
 ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - 3, 'Nohy', '[{"name":"Dřep","sets":3,"reps":5,"weight":90}]', now() - interval '3 days');
insert into measurements (client_id, created_by, date, weight, created_at) values
 ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - 9, 80, now() - interval '9 days'),
 ('a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - 2, 78.5, now() - interval '2 days');
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- míry: uložit, přepsat týž den, chyby (prázdné, nesmysl, neznámé pole)
select save_body_measures(current_date - 1, '{"waist": 88.5, "body_fat": 21}') is not null as saved;
select save_body_measures(current_date - 1, '{"waist": 87, "arm": 36}') is not null as resaved;
select waist, arm, body_fat from body_measures;
select save_body_measures(current_date, '{"waist": null}');
select save_body_measures(current_date, '{"waist": 5}');
select save_body_measures(current_date, '{"foo": 5}');
\echo -- časová osa
select day = current_date - 1 as d1, kind, data from my_timeline() order by day desc, at desc;
\echo -- stránkování: po 2
select kind, ref from my_timeline(null, null, null, 2);
select kind, ref from my_timeline((select day from my_timeline(null,null,null,2) offset 1 limit 1), (select at from my_timeline(null,null,null,2) offset 1 limit 1),
  (select kind || ':' || ref from my_timeline(null,null,null,2) offset 1 limit 1), 20);
\echo -- Bob nic nevidí
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select count(*) as bob_rows from body_measures;
select count(*) as bob_tl from my_timeline();
update body_measures set waist = 50;
select count(*) as bob_insert from (select 1) x where false;
insert into body_measures (client_id, created_by, waist) values ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222', 70);
reset role; set role anon;
select my_timeline();
reset role;
