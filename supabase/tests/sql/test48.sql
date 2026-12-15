\set QUIET 1
-- účty posiloven, fáze 1: žádost s IČO, schválení adminem, oficiální profil, štítek Ověřeno
reset role;
alter table auth.users add column if not exists email text;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('e5555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), 'cs'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), 'en'),
  ('e5555555-5555-5555-5555-555555555555','client','Eva','eva', now(), 'cs') on conflict do nothing;
insert into push_tokens (token, user_id) values ('tA', 'a1111111-1111-1111-1111-111111111111'), ('tB', 'b2222222-2222-2222-2222-222222222222');
insert into app_admins (user_id, level) values ('e5555555-5555-5555-5555-555555555555','admin');
insert into gyms (id, source, name, city, status) values
  ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active'),
  ('11111111-0000-0000-0000-000000000002', 'user', 'Gym Brno', 'Brno', 'active');
\echo -- kontrolní číslice IČO
select _ico_ok('27074358') as ok, _ico_ok('27074359') as bad_digit, _ico_ok('2707435') as short, _ico_ok('00000001') as zero_r1;

set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- špatné IČO, chybí kontakt, špatný vztah (3 chyby)
select gym_claim_create('11111111-0000-0000-0000-000000000001', 'owner', '27074359', null, 'anna@dojo.cz', null);
select gym_claim_create('11111111-0000-0000-0000-000000000001', 'owner', '27074358', null, '  ', null);
select gym_claim_create('11111111-0000-0000-0000-000000000001', 'boss', '27074358', null, 'anna@dojo.cz', null);
\echo -- žádost projde (IČO s mezerou), druhá na stejnou posilovnu ne (1 chyba)
select gym_claim_create('11111111-0000-0000-0000-000000000001', 'owner', '2707 4358', 'Dojo s.r.o.', 'anna@dojo.cz', 'Jsem majitelka') is not null as created;
select gym_claim_create('11111111-0000-0000-0000-000000000001', 'operator', '27074358', null, 'anna@dojo.cz', null);
select gym_official('11111111-0000-0000-0000-000000000001') - 'my_claim' as before, gym_official('11111111-0000-0000-0000-000000000001') -> 'my_claim' ->> 'status' as claim;
select jsonb_array_length(my_gyms() -> 'claims') as my_claims, jsonb_array_length(my_gyms() -> 'staff') as my_staff;
\echo -- profil upravit ještě nejde (1 chyba), tabulky číst nejde (1 chyba), admin funkce ne (1 chyba)
select gym_profile_save('11111111-0000-0000-0000-000000000001', '{"description":"x"}');
select count(*) from gym_claims;
select count(*) from admin_gym_claims();

\echo -- admin vidí žádost a schválí ji
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select x ->> 'ico' as ico, x -> 'gym' ->> 'name' as gym, x -> 'user' ->> 'email' as email_hidden, x ->> 'others' as others from admin_gym_claims() x;
select admin_gym_claim_decide((select (x ->> 'id')::uuid from admin_gym_claims() x), true);
reset role;
select title, body, url from push_log where user_id = 'a1111111-1111-1111-1111-111111111111';
select role from gym_staff;
select ico, company, verified_at is not null as verified from gym_profiles;
set role authenticated;

\echo -- Anna je správkyně: upraví profil (web bez https, Instagram s @), špatný e-mail neprojde (1 chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select gym_profile_save('11111111-0000-0000-0000-000000000001',
  '{"description":"BJJ a judo pro všechny","opening_hours":"Po–Pá 16–21","prices":"Vstup 200 Kč","phone":"+420 777 123 456","website":"dojo.example.cz","instagram":"@dojo.vinohrady"}');
select gym_profile_save('11111111-0000-0000-0000-000000000001', '{"email":"bez-zavinace"}');
select my_gyms() -> 'staff' -> 0 ->> 'role' as role, my_gyms() -> 'staff' -> 0 ->> 'verified' as verified;
select gym_claim_create('11111111-0000-0000-0000-000000000001', 'owner', '27074358', null, 'anna@dojo.cz', null);

\echo -- Bob vidí oficiální profil a štítek Ověřeno, nemůže ho upravit (1 chyba)
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select o -> 'official' ->> 'website' as web, o -> 'official' ->> 'instagram' as ig, o -> 'official' ->> 'phone' as phone, o ->> 'my_role' as role, o ->> 'can_claim' as can_claim
  from gym_official('11111111-0000-0000-0000-000000000001') o;
select x ->> 'name' as name, x ->> 'verified' as verified from gyms_search('dojo') x;
select gym_profile_save('11111111-0000-0000-0000-000000000001', '{"description":"hack"}');
\echo -- Bob žádá o Brno a pak žádost zruší; zamítnutí s důvodem (anglický push)
select gym_claim_cancel(gym_claim_create('11111111-0000-0000-0000-000000000002', 'operator', '27074358', null, '+420 600 000 000', null));
select gym_claim_create('11111111-0000-0000-0000-000000000002', 'operator', '27074358', null, '+420 600 000 000', null) is not null as again;
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select admin_gym_claim_decide((select (x ->> 'id')::uuid from admin_gym_claims() x), false, 'IČO patří jiné firmě.');
reset role;
select title, body from push_log where user_id = 'b2222222-2222-2222-2222-222222222222';
set role authenticated;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select my_gyms() -> 'claims' -> 0 ->> 'status' as status, my_gyms() -> 'claims' -> 0 ->> 'reason' as reason;

\echo -- modul vypnutý: nic oficiálního, žádost nejde (1 chyba)
reset role;
update app_modules set enabled = false where key = 'clubs';
set role authenticated;
select gym_official('11111111-0000-0000-0000-000000000001') as off_official;
select x ->> 'verified' as verified_off from gyms_search('dojo') x;
select gym_claim_create('11111111-0000-0000-0000-000000000002', 'owner', '27074358', null, 'bob@gym.cz', null);
\echo -- anon nesmí (1 chyba)
reset role;
set role anon;
select my_gyms();
reset role;
