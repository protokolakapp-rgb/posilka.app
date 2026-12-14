\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now()),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril',null, null) on conflict do nothing;
insert into workouts (client_id, created_by, date, title, exercises)
  select 'a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - g, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":50}]' from generate_series(1, 12) g;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- peněženka, koupě, nedostatek železa, zamčená úroveň, neznámý
select (my_wallet() - 'owned' - 'look') as w;
select (buy_cosmetic('bg_orange'))->>'iron' as after_buy;
select (buy_cosmetic('bg_orange'))->>'iron' as again_no_charge;
select buy_cosmetic('acc_crown');
select buy_cosmetic('top_gold');
select buy_cosmetic('nic');
\echo -- vzhled: zdarma + koupené OK; nekoupené, špatná část, chybí povinné → chyby
select (set_avatar_look('{"skin":"skin_3","hair":"hair_short","hair_color":"hc_brown","top":"top_tee","bg":"bg_orange","acc":"acc_none"}'))->'look'->>'bg' as look_bg;
select set_avatar_look('{"skin":"skin_3","hair":"hair_short","top":"top_tee","bg":"bg_fire"}');
select set_avatar_look('{"skin":"hair_short","hair":"hair_short","top":"top_tee","bg":"bg_plain"}');
select set_avatar_look('{"skin":"skin_3","hair":"hair_short"}');
\echo -- přímý zápis do vlastněných nejde
insert into cosmetics_owned (user_id, key, price) values ('a1111111-1111-1111-1111-111111111111', 'acc_crown', 0);
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
\echo -- Bob vidí Annin vzhled (komunita), Cyril (mimo komunitu) ne; Bob vidí sám sebe bez vzhledu → nic
select count(*) as bob_sees from avatar_looks(array['a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222']::uuid[]);
reset role;
insert into blocks (blocker_id, blocked_id) values ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222');
set role authenticated;
select count(*) as bob_blocked from avatar_looks(array['a1111111-1111-1111-1111-111111111111']::uuid[]);
reset role;
update profiles set avatar_look = '{"skin":"skin_1","hair":"hair_none","top":"top_tee","bg":"bg_plain"}' where id = 'a1111111-1111-1111-1111-111111111111';
update profiles set social_ok_at = null where id = 'a1111111-1111-1111-1111-111111111111';
delete from blocks;
set role authenticated;
select count(*) as outside_community from avatar_looks(array['a1111111-1111-1111-1111-111111111111']::uuid[]);
reset role; set role anon;
select my_wallet();
reset role;
