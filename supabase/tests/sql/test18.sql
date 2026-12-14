\set QUIET 1
reset role;
insert into auth.users values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Adam','adam', now()),
  ('b2222222-2222-2222-2222-222222222222','client','Bára','bara', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now());
insert into friendships (requester, addressee, status) values ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted');
select id from storage.buckets;
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- nahrání: do vlastní složky ano, do cizí ne (chyba), mimo posts/avatar ne (chyba)
insert into storage.objects (bucket_id, name, owner) values ('media', 'a1111111-1111-1111-1111-111111111111/posts/p1.jpg', auth.uid());
insert into storage.objects (bucket_id, name, owner) values ('media', 'a1111111-1111-1111-1111-111111111111/posts/p2.jpg', auth.uid());
insert into storage.objects (bucket_id, name, owner) values ('media', 'a1111111-1111-1111-1111-111111111111/avatar/a1.jpg', auth.uid());
insert into storage.objects (bucket_id, name, owner) values ('media', 'b2222222-2222-2222-2222-222222222222/posts/x.jpg', auth.uid());
insert into storage.objects (bucket_id, name, owner) values ('media', 'a1111111-1111-1111-1111-111111111111/jine/x.jpg', auth.uid());
\echo -- příspěvek jen s fotkou (pro přátele), cizí cesta (chyba), 5 fotek (chyba)
select create_post('text', null, null, null, 'friends', array['a1111111-1111-1111-1111-111111111111/posts/p1.jpg']) is not null as ok;
select create_post('text', 'x', null, null, 'friends', array['b2222222-2222-2222-2222-222222222222/posts/x.jpg']);
select create_post('text', 'x', null, null, 'friends', array['a','b','c','d','e']);
\echo -- stará aplikace (5 parametrů) pořád funguje
select create_post('text', 'bez fotky', null, null, 'friends') is not null as old_ok;
select set_avatar('a1111111-1111-1111-1111-111111111111/avatar/a1.jpg') is null as first_avatar;
select set_avatar('b2222222-2222-2222-2222-222222222222/avatar/z.jpg');
\echo -- B (přítel): vidí fotku příspěvku i avatar; C (cizí): jen avatar
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select name from storage.objects order by name;
select f->'photos' as photos, f->>'avatar' as avatar from feed('friends') f where f->'photos' <> '[]';
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select name from storage.objects order by name;
select nick, avatar from search_people('ada');
\echo -- C nemůže smazat cizí soubor (0 řádků)
delete from storage.objects where name like 'a111%';
reset role; select count(*) as objects from storage.objects; set role authenticated;
\echo -- A smaže příspěvek, dostane cesty fotek
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
reset role; select id as pid from posts where cardinality(photos) = 1 \gset
set role authenticated;
select delete_post(:'pid');
select p->>'avatar' as my_avatar from person_profile('a1111111-1111-1111-1111-111111111111') p;
select nick, avatar from my_friends();
