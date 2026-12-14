\set QUIET 1
reset role;
alter table auth.users add column if not exists email text;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into profiles (id, role, name, birth_year) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna', extract(year from current_date)::int - 14),
  ('b2222222-2222-2222-2222-222222222222','client','Bob', extract(year from current_date)::int - 15),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril', null) on conflict do nothing;
update app_modules set enabled = true where key = 'social';
set role authenticated;
\echo -- Anna (14): odmítnuto (1 chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select social_join('anna', true);
\echo -- Bob (15) a Cyril (bez roku): projde
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select social_join('bob', true) as bob;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select social_join('cyril', true) as cyril;
\echo -- bez potvrzení: chyba
select social_join('cyril2', false);
reset role;
select name, nick is not null as joined from profiles order by name;
