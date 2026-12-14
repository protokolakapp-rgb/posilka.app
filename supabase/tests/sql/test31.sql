\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()), ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()) on conflict do nothing;
insert into workouts (client_id, created_by, date, title, exercises)
  select 'a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - g, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]' from generate_series(1, 40) g;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- body, pořadí políček, nedostatek bodů
select s->'earned' earned, s->'free' free, s->'owned' owned, s->'can_reset' can_reset from (select my_skills() s) x;
select skill_unlock('str_2');
select (skill_unlock('str_1'))->'free' as f1, (skill_unlock('str_2'))->'free' as f2, (skill_unlock('str_2'))->'free' as f2_again;
select skill_unlock('nic');
\echo -- předmět ze stromu: koupit nejde, nasadit jen odemčený
select buy_cosmetic('bg_str');
select (set_avatar_look('{"skin":"skin_3","hair":"hair_short","top":"top_tee","bg":"bg_str","acc":"acc_none"}'))->'look'->>'bg' as bg;
select set_avatar_look('{"skin":"skin_3","hair":"hair_short","top":"top_str","bg":"bg_str"}');
select 'sk_str' = any (array(select jsonb_array_elements_text(my_titles()->'available'))) as has_title;
select set_title('sk_str');
select set_title('sk_end');
\echo -- mistrovské políčko chce výkon
reset role;
insert into skills_owned (user_id, node) values ('a1111111-1111-1111-1111-111111111111','str_3'), ('a1111111-1111-1111-1111-111111111111','str_4');
set role authenticated;
select skill_unlock('str_5');
reset role;
insert into achievements_earned (client_id, key, tier) values ('a1111111-1111-1111-1111-111111111111','tonnage',3) on conflict do nothing;
set role authenticated;
select (my_skills())->'gates'->'str' as gate_str;
select skill_unlock('str_5');
\echo -- přímý zápis nejde
insert into skills_owned (user_id, node) values ('a1111111-1111-1111-1111-111111111111','end_1');
\echo -- Bob vidí strom Anny
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select skill_levels('a1111111-1111-1111-1111-111111111111') as anna;
select skill_reset();
\echo -- přerozdělení: body zpět, pozadí a titul sundané, podruhé až za 30 dní
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select s->'free' free, s->'owned' owned, s->'can_reset' can_reset from (select skill_reset() s) x;
reset role;
select avatar_look->>'bg' bg, title from profiles where id = 'a1111111-1111-1111-1111-111111111111';
set role authenticated;
select skill_unlock('end_1') is not null;
select skill_reset();
reset role; set role anon;
select my_skills();
reset role;
