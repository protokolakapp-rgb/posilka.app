\set QUIET 1
-- Věrnostní odměny: vyhlášení, počítání návštěv (dny), poukaz s upozorněním, uplatnění na recepci, ukončení
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333')
  on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active');
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), 'cs')
  on conflict do nothing;
insert into push_tokens (token, user_id) values ('tC', 'c3333333-3333-3333-3333-333333333333');
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'owner'),
  ('11111111-0000-0000-0000-000000000001', 'b2222222-2222-2222-2222-222222222222', 'trainer');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now());
insert into gym_members (gym_id, user_id, status) values ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', 'active');

set role authenticated;
\echo -- Anna vyhlásí „každé 3 návštěvy protein shake“; 2 návštěvy neprojdou (chyba), člen vyhlásit nemůže (chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_reward_save('11111111-0000-0000-0000-000000000001', 'Protein shake zdarma', 3) is not null as created;
select gym_reward_save('11111111-0000-0000-0000-000000000001', 'Moc často', 2);
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select gym_reward_save('11111111-0000-0000-0000-000000000001', 'Moje', 5);
reset role;
update gym_rewards set created_at = now() - interval '10 days';
\echo -- vstup před vyhlášením se nepočítá; dva vstupy v jednom dni = jedna návštěva
insert into gym_checkins (gym_id, user_id, at) values ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', now() - interval '12 days');
insert into gym_checkins (gym_id, user_id, at) values ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', now() - interval '5 days');
insert into gym_checkins (gym_id, user_id, at) values ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', now() - interval '3 days');
insert into gym_checkins (gym_id, user_id, at) values ('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333', now() - interval '3 days' + interval '1 minute');
select count(*) as vouchers_after_2_days from gym_reward_vouchers;
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select r -> 'programs' -> 0 ->> 'have' as have, r -> 'programs' -> 0 ->> 'every' as every_, jsonb_array_length(r -> 'vouchers') as vouchers from my_gym_rewards('11111111-0000-0000-0000-000000000001') r;
reset role;
\echo -- třetí návštěva (přes recepci) → poukaz + upozornění
set role authenticated;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select gym_checkin('11111111-0000-0000-0000-000000000001', null, 'c3333333-3333-3333-3333-333333333333') ->> 'result' as checkin;
reset role;
select milestone, used_at is null as unused from gym_reward_vouchers;
select title, body from push_log where kind = 'gym_rewards';
select id as vou from gym_reward_vouchers \gset

set role authenticated;
\echo -- Cyril vidí poukaz (i na Přehledu), postup se vynuloval; sám ho uplatnit nemůže (chyba)
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select r -> 'programs' -> 0 ->> 'have' as have, r -> 'vouchers' -> 0 ->> 'title' as voucher from my_gym_rewards('11111111-0000-0000-0000-000000000001') r;
select v ->> 'title' as title, v -> 'gym' ->> 'name' as gym from my_vouchers() v;
select gym_voucher_use(:'vou');
\echo -- trenér na recepci vidí poukaz člena a uplatní ho; podruhé to nejde (chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select jsonb_array_length(r -> 'vouchers') as vouchers from gym_member_rewards('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333') r;
select gym_voucher_use(:'vou');
select gym_voucher_use(:'vou');
select r ->> 'used' as used, jsonb_array_length(r -> 'vouchers') as left_ from gym_member_rewards('11111111-0000-0000-0000-000000000001', 'c3333333-3333-3333-3333-333333333333') r;
\echo -- seznam odměn se statistikou; trenér odměnu ukončit nemůže (chyba), majitelka ano
select l ->> 'can_edit' as can_edit, l -> 'list' -> 0 ->> 'earned' as earned, l -> 'list' -> 0 ->> 'used' as used from gym_rewards_list('11111111-0000-0000-0000-000000000001') l;
select gym_reward_end((select (gym_rewards_list('11111111-0000-0000-0000-000000000001') -> 'list' -> 0 ->> 'id')::uuid));
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_reward_end((select (gym_rewards_list('11111111-0000-0000-0000-000000000001') -> 'list' -> 0 ->> 'id')::uuid));
select l ->> 'can_edit' as can_edit, jsonb_array_length(l -> 'list') as active from gym_rewards_list('11111111-0000-0000-0000-000000000001') l;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select count(*) as my_vouchers from my_vouchers();
\echo -- anonym nic (chyba)
set role anon;
select my_vouchers();
reset role;
