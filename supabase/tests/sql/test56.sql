\set QUIET 1
-- statistiky pro adminy: aktivní uživatelé, registrace, cesta nováčka, návratnost, části aplikace, posilovny
reset role;
alter table auth.users add column if not exists created_at timestamptz not null default now();
-- ve šabloně už nějací uživatelé jsou – počítáme jen rozdíly vůči nim
delete from auth.users where id not in (select id from profiles);
insert into auth.users (id, created_at) values
  ('a1111111-1111-1111-1111-111111111111', now() - interval '20 days'),   -- Anna: profil, trénink 1. den i ve 2. týdnu
  ('b2222222-2222-2222-2222-222222222222', now() - interval '20 days'),   -- Bob: profil, jen jídlo 1. den
  ('c3333333-3333-3333-3333-333333333333', now() - interval '2 days'),    -- Cyril: registrace bez profilu
  ('d4444444-4444-4444-4444-444444444444', now() - interval '3 days');    -- Dana: admin, nic nezapsala
update auth.users set created_at = now() - interval '200 days' where id not in
  ('a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222', 'c3333333-3333-3333-3333-333333333333', 'd4444444-4444-4444-4444-444444444444');
insert into profiles (id, role, name) values ('a1111111-1111-1111-1111-111111111111','client','Anna'), ('b2222222-2222-2222-2222-222222222222','client','Bob'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana');
update profiles set modules_off = '{social}' where id = 'b2222222-2222-2222-2222-222222222222';
insert into app_admins (user_id, level) values ('d4444444-4444-4444-4444-444444444444', 'admin');
-- zápisy (created_at = kdy člověk aplikaci použil)
insert into workouts (client_id, created_by, date, title, exercises, created_at) values
  ('a1111111-1111-1111-1111-111111111111', 'a1111111-1111-1111-1111-111111111111', current_date - 20, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]', now() - interval '20 days'),
  ('a1111111-1111-1111-1111-111111111111', 'a1111111-1111-1111-1111-111111111111', current_date - 10, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]', now() - interval '10 days'),
  ('a1111111-1111-1111-1111-111111111111', 'a1111111-1111-1111-1111-111111111111', current_date, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]', now());
insert into food_entries (client_id, created_by, date, meal, name, grams, kcal, created_at)
  values ('b2222222-2222-2222-2222-222222222222', 'b2222222-2222-2222-2222-222222222222', current_date - 20, 'snidane', 'Ovesná kaše', 200, 300, now() - interval '20 days');

set role authenticated;
\echo -- běžný uživatel statistiky nevidí (1 chyba)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select admin_analytics();
\echo -- admin
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select s ->> 'dau' as dau, s ->> 'wau' as wau, s ->> 'mau' as mau, jsonb_array_length(s -> 'daily') as days, jsonb_array_length(s -> 'signups') as weeks,
       (select sum((x ->> 'n')::int) from jsonb_array_elements(s -> 'signups') x) as signups_12w,
       (select sum((x ->> 'profile')::int) from jsonb_array_elements(s -> 'signups') x) as with_profile
  from admin_analytics() s;
select f ->> 'registered' as registered, f ->> 'profile' as profile, f ->> 'first_entry' as first_entry, f ->> 'week2_base' as week2_base, f ->> 'week2' as week2
  from (select admin_analytics() -> 'funnel' as f) t;
select s -> 'features' ->> 'strength' as strength, s -> 'features' ->> 'food' as food, s -> 'features' ->> 'sport' as sport,
       s -> 'modules_off' ->> 'social' as social_off, s -> 'gyms' ->> 'verified' as gyms
  from admin_analytics() s;
\echo -- návratnost: kohorta Anny a Boba (2 lidé s profilem); aktivní v 1. nebo 2. týdnu po registraci byla jen Anna
select (x ->> 'n')::int as n, coalesce((x -> 'w' ->> '1')::int, 0) + coalesce((x -> 'w' ->> '2')::int, 0) as active_w1_w2
  from jsonb_array_elements(admin_analytics() -> 'retention') x where (x ->> 'n')::int > 0;
