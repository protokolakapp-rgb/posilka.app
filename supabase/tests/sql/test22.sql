\set QUIET 1
reset role;
alter table auth.users add column if not exists email text;
insert into auth.users (id, email) values ('a1111111-1111-1111-1111-111111111111','owner@x.cz'), ('b2222222-2222-2222-2222-222222222222','adm@x.cz'),
  ('c3333333-3333-3333-3333-333333333333','user@x.cz') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Majitel','owner', now()),
  ('b2222222-2222-2222-2222-222222222222','client','Adminka','adminka', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now());
insert into app_admins (user_id, level) values ('a1111111-1111-1111-1111-111111111111','owner');
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select my_admin() as owner_level;
\echo -- vlastník jmenuje admina, vidí e-maily
select admin_set_admin('b2222222-2222-2222-2222-222222222222', true);
select nick, admin, email from admin_users('') order by nick;
select admin_set_module('trainers', true); select admin_set_module('trainers', false);
select (admin_stats())->>'users' as users, (admin_stats())->>'admins' as admins;
\echo -- admin: e-maily nevidí, moduly ani adminy nesmí (2 chyby), vlastníka nezablokuje (chyba), Cyrila ano
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select my_admin() as admin_level;
select nick, email from admin_users('cyr');
select admin_set_module('trainers', true);
select admin_set_admin('c3333333-3333-3333-3333-333333333333', true);
select admin_set_ban('a1111111-1111-1111-1111-111111111111', true);
select admin_set_ban('c3333333-3333-3333-3333-333333333333', true);
select nick, banned from admin_users('cyr');
select admin_set_ban('c3333333-3333-3333-3333-333333333333', false);
\echo -- sezóny: chyby (bez názvu, špatné datum, bez cílů) a uložení + úprava
select admin_save_season('{"title":{"cs":""},"starts_on":"2027-03-01","ends_on":"2027-03-31","goals":[{"metric":"workouts","target":10}]}');
select admin_save_season('{"title":{"cs":"Jaro"},"starts_on":"2027-03-31","ends_on":"2027-03-01","goals":[{"metric":"workouts","target":10}]}');
select admin_save_season('{"title":{"cs":"Jaro"},"starts_on":"2027-03-01","ends_on":"2027-03-31","goals":[]}');
select admin_save_season('{"title":{"cs":"Jarní restart","en":"Spring restart"},"icon":"leaf","starts_on":"2027-03-01","ends_on":"2027-03-31","goals":[{"metric":"workouts","target":10},{"metric":"active_days","target":20}]}') as sid \gset
select admin_save_season(jsonb_build_object('id', :'sid', 'title', '{"cs":"Jarní restart 2"}'::jsonb, 'starts_on','2027-03-01','ends_on','2027-04-15','goals', '[{"metric":"tonnage","target":20000}]'::jsonb)) = :'sid' as same;
select x->'title'->>'cs', x->>'ends_on', x->'goals' from admin_seasons() x where x->>'id' = :'sid';
select admin_delete_season(:'sid');
\echo -- běžný uživatel: nic (chyby)
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select my_admin() is null as no_level;
select admin_stats();
select admin_users('');
\echo -- vlastník neodebere sám sebe (chyba); odebere admina
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select admin_set_admin('a1111111-1111-1111-1111-111111111111', false);
select admin_set_admin('b2222222-2222-2222-2222-222222222222', false);
select count(*) as admins_left from admin_users('') where admin is not null;
