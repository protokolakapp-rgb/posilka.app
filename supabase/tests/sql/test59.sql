\set QUIET 1
-- Živá obsazenost: gym_live (zaokrouhlení, málo dat, skrytí majitelem, tým vidí proč); výsledky nezávisí na denní době
reset role;
update app_modules set enabled = true where key in ('social', 'clubs');
insert into auth.users (id) select ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid from generate_series(1, 20) i on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at)
  select ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'client', 'Člen ' || i, 'clen' || i, now() from generate_series(1, 20) i
  on conflict do nothing;
insert into gyms (id, source, name, city, status) values ('11111111-0000-0000-0000-000000000001', 'user', 'Dojo Vinohrady', 'Praha', 'active'),
  ('11111111-0000-0000-0000-000000000002', 'user', 'Málo vstupů', 'Brno', 'active');
-- 1 = majitel, 20 = jen sportovec
insert into gym_staff (gym_id, user_id, role) values ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'owner'),
  ('11111111-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'owner');
insert into gym_profiles (gym_id, ico, verified_at) values ('11111111-0000-0000-0000-000000000001', '27074358', now()),
  ('11111111-0000-0000-0000-000000000002', '27074358', now());
-- posledních 8 týdnů: stejný den v týdnu, 30 min před teď, 10 různých lidí → obvykle teď asi 10
insert into gym_checkins (gym_id, user_id, at)
  select '11111111-0000-0000-0000-000000000001', ('00000000-0000-0000-0000-' || lpad((u + 1)::text, 12, '0'))::uuid, now() - k * interval '7 days' - interval '30 minutes'
    from generate_series(1, 8) k, generate_series(1, 10) u;
-- teď: 12 lidí za posledních 90 minut (ten samý člověk dvakrát se počítá jednou)
insert into gym_checkins (gym_id, user_id, at)
  select '11111111-0000-0000-0000-000000000001', ('00000000-0000-0000-0000-' || lpad((u + 1)::text, 12, '0'))::uuid, now() - interval '20 minutes'
    from generate_series(1, 12) u;
insert into gym_checkins (gym_id, user_id, at) values ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', now() - interval '5 minutes');
-- druhá posilovna: jen 2 vstupy (dnes)
insert into gym_checkins (gym_id, user_id, at) values ('11111111-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', now()),
  ('11111111-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', now());

set role authenticated;
\echo -- sportovec: teď asi 10 (12 zaokrouhleno na 5), 19 hodin, úroveň jedna ze tří
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000020',false) \g /dev/null
select l ->> 'now' as now_, l ->> 'staff' as staff, jsonb_array_length(l -> 'hours') as hours,
       l ->> 'level' in ('quiet', 'normal', 'busy') as level_ok, (l ->> 'hour')::int between 0 and 24 as hour_ok
  from gym_live('11111111-0000-0000-0000-000000000001') l;
\echo -- málo vstupů: sportovec nic, majitel vidí proč
select gym_live('11111111-0000-0000-0000-000000000002') is null as hidden_for_athlete;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false) \g /dev/null
select gym_live('11111111-0000-0000-0000-000000000002') as owner_sees;
\echo -- majitel skryje obsazenost: sportovec nic, majitel dál vidí s show=false
select gym_live_set('11111111-0000-0000-0000-000000000001', false);
select l ->> 'show' as show_, l ->> 'now' as now_ from gym_live('11111111-0000-0000-0000-000000000001') l;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000020',false) \g /dev/null
select gym_live('11111111-0000-0000-0000-000000000001') is null as hidden;
\echo -- jen pár lidí teď: místo čísla null
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false) \g /dev/null
select gym_live_set('11111111-0000-0000-0000-000000000001', true);
reset role;
delete from gym_checkins where at > now() - interval '90 minutes' and user_id <> '00000000-0000-0000-0000-000000000002' and gym_id = '11111111-0000-0000-0000-000000000001';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000020',false) \g /dev/null
select l -> 'now' = 'null'::jsonb as few_hidden from gym_live('11111111-0000-0000-0000-000000000001') l;
\echo -- sportovec nastavení nezmění (1 chyba)
select gym_live_set('11111111-0000-0000-0000-000000000001', false);
