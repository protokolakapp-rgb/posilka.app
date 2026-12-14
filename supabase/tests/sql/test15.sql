\set QUIET 1
reset role;
insert into auth.users values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444') on conflict do nothing;
insert into profiles (id, role, name) values
  ('a1111111-1111-1111-1111-111111111111','client','Adam Novák'),
  ('b2222222-2222-2222-2222-222222222222','client','Bára Malá'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana');
insert into push_tokens (user_id, token) select id, 'tok-' || left(id::text, 1) from profiles where id::text ~ '^[abcd]';
insert into workouts (client_id, created_by, date, exercises) values
  ('b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', current_date, '[{"name":"Dřep","sets":5,"reps":5,"weight":100},{"name":"Bench","sets":3,"reps":5,"weight":70}]'),
  ('b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', current_date - 3, '[{"name":"dřep","sets":3,"reps":3,"weight":110}]');
insert into measurements (client_id, created_by, date, weight) values ('b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', current_date, 62);
set role authenticated;

\echo -- A: bez profilu v komunitě → chyba
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select search_people('ba');
\echo -- špatné přezdívky / bez potvrzení (3 chyby), volná
select social_join('adam', false);
select social_join('Á!', true);
select social_join('admin', true);
select nick_free('@Adam'), nick_free('a');
select social_join('@Adam', true);
\echo -- B, C, D se přidají; C nechce být k nalezení
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select social_join('bara.mala', true);
\echo -- obsazená
select social_join('adam', true);
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select social_join('cyril', true);
select update_social_profile('cyril', 'Běhám', '{"level":"me","badges":"public","workouts":"x"}', false);
select privacy, discoverable from profiles where id = auth.uid();
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select social_join('dana', true);

\echo -- A hledá: bára jménem i přezdívkou; cyril není k nalezení
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select nick, relation, xp is not null as has_xp from search_people('mal');
select nick from search_people('@bar');
select count(*) as cyril from search_people('cyr');
\echo -- přes QR kód ho najde
reset role;
select friend_code as cc from profiles where nick = 'cyril' \gset
set role authenticated;
select person_by_code(:'cc') = 'c3333333-3333-3333-3333-333333333333' as qr_ok;
\echo -- profil Báry pro cizího: level ano, tréninky a váha ne
select p->>'relation' as rel, p ? 'xp' as xp, p ? 'workouts' as workouts, p ? 'weight' as weight, p->'hidden' as hidden
  from person_profile('b2222222-2222-2222-2222-222222222222') p;
\echo -- žádost A → B, push B
select send_friend_request('b2222222-2222-2222-2222-222222222222');
select send_friend_request('b2222222-2222-2222-2222-222222222222');
select send_friend_request('a1111111-1111-1111-1111-111111111111');
reset role; select user_id = 'b2222222-2222-2222-2222-222222222222' as to_b, kind, title, body, url like '/person/a1%' as url from push_log order by created_at desc limit 1; set role authenticated;
\echo -- B vidí příchozí, přijme; A dostane push
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select nick, relation from my_friends();
select respond_friend_request('a1111111-1111-1111-1111-111111111111', true);
reset role; select user_id::text like 'a1%' as to_a, title from push_log order by created_at desc limit 1; set role authenticated;
\echo -- A teď vidí tréninky a rekordy Báry (dřep 110 – jedno jméno bez ohledu na velikost)
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select p->>'relation' as rel, p->'workouts'->>'total' as total, p->'workouts'->'records' as records, p->'workouts'->'recent'->0->>'tonnage' as tonnage, p ? 'weight' as weight, p->>'friends' as friends
  from person_profile('b2222222-2222-2222-2222-222222222222') p;
\echo -- D pošle A žádost, A odmítne; D dál vidí "odeslaná", nová žádost nic nepošle
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select send_friend_request('a1111111-1111-1111-1111-111111111111');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select respond_friend_request('d4444444-4444-4444-4444-444444444444', false);
select nick, relation from my_friends() order by nick;
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
reset role; select count(*) as pushes_before from push_log \gset
set role authenticated;
select send_friend_request('a1111111-1111-1111-1111-111111111111');
select cancel_friend_request('a1111111-1111-1111-1111-111111111111');
select nick, relation from my_friends();
reset role; select count(*) - :pushes_before as new_pushes from push_log; set role authenticated;
\echo -- A si to rozmyslí a pošle D žádost sám
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select send_friend_request('d4444444-4444-4444-4444-444444444444');
\echo -- D: vzájemná žádost = rovnou přátelé
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select send_friend_request('a1111111-1111-1111-1111-111111111111');
\echo -- B zablokuje A: přátelství zmizí, A Báru nenajde ani neotevře (chyby 2), nepošle žádost
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select block_user('a1111111-1111-1111-1111-111111111111');
select nick from my_blocks();
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select count(*) as found from search_people('bara');
select person_profile('b2222222-2222-2222-2222-222222222222');
select send_friend_request('b2222222-2222-2222-2222-222222222222');
select nick, relation from my_friends();
\echo -- nahlášení (bez důvodu chyba, podruhé se nezdvojí)
select report_user('b2222222-2222-2222-2222-222222222222', 'nic', null);
select report_user('c3333333-3333-3333-3333-333333333333', 'spam', 'reklama');
select report_user('c3333333-3333-3333-3333-333333333333', 'spam', 'znovu');
reset role; select reason, note, status from reports; set role authenticated;
\echo -- přímé čtení tabulek zakázané (3 chyby)
select * from friendships;
select * from blocks;
select * from reports;
\echo -- B odblokuje
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select unblock_user('a1111111-1111-1111-1111-111111111111');
select count(*) from my_blocks();
\echo -- sociální modul vypnutý u D → A ho nevidí a D nic nemůže (chyba)
update profiles set modules_off = '{social}' where id = auth.uid() and false;
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
update profiles set modules_off = '{social}' where id = auth.uid();
select my_friends();
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select nick, relation from my_friends();
\echo -- vlastní profil ukazuje kód a soukromí
select p->>'relation', p->'privacy', length(p->>'friend_code') from person_profile('a1111111-1111-1111-1111-111111111111') p;
\echo -- anonym nic
reset role; set role anon;
select search_people('ad');
