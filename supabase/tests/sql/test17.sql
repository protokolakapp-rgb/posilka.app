\set QUIET 1
reset role;
insert into auth.users values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'),
  ('c3333333-3333-3333-3333-333333333333'), ('d4444444-4444-4444-4444-444444444444') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at) values
  ('a1111111-1111-1111-1111-111111111111','client','Adam','adam', now()),
  ('b2222222-2222-2222-2222-222222222222','client','Bára','bara', now()),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now()),
  ('d4444444-4444-4444-4444-444444444444','client','Dana (moderátor)','dana', now());
insert into push_tokens (user_id, token) select id, 'tok-' || left(id::text, 1) from profiles where id::text ~ '^[abcd]';
insert into app_admins values ('d4444444-4444-4444-4444-444444444444');
insert into friendships (requester, addressee, status) values ('a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','accepted');
insert into workouts (id, client_id, created_by, date, title, exercises, created_at) values
  ('e0000000-0000-0000-0000-000000000001','a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - 5, 'Staré', '[{"name":"Dřep","sets":3,"reps":5,"weight":90}]', now() - interval '5 days'),
  ('e0000000-0000-0000-0000-000000000002','a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date, 'Nohy', '[{"name":"Dřep","sets":5,"reps":5,"weight":100}]', now()),
  ('e0000000-0000-0000-0000-000000000003','b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', current_date, 'Bára', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]', now());
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo -- návrh sdílení: dnešní trénink s rekordem
select s->>'title' as title, s->'records' as records, s->>'tonnage' as tonnage from share_suggestion() s;
\echo -- chyby: prázdný text, odkaz, cizí trénink (3)
select create_post('text', '  ', null, null, 'friends');
select create_post('text', 'koukni na www.supl.cz', null, null, 'friends');
select create_post('workout', null, 'e0000000-0000-0000-0000-000000000003', null, 'friends');
select create_post('workout', 'Nohy hotové 💪', 'e0000000-0000-0000-0000-000000000002', null, 'friends') is not null as ok1;
\echo -- podruhé stejný trénink (chyba)
select create_post('workout', null, 'e0000000-0000-0000-0000-000000000002', null, 'friends');
select create_post('text', 'Veřejný pozdrav', null, null, 'public') is not null as ok2;
select share_suggestion() is null as no_more_suggestion;
\echo -- B (přítel) vidí oba, C (cizí) jen veřejný ve "všichni" a nic v "přátelé"
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select f->>'nick', f->>'kind', f->>'body', f->'ref'->'records' from feed('friends') f;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select count(*) as c_friends from feed('friends');
select f->>'body' as c_public from feed('public') f;
reset role; select id as wpost from posts where kind = 'workout' \gset
select id as tpost from posts where kind = 'text' \gset
set role authenticated;
\echo -- C nemůže reagovat na příspěvek jen pro přátele (chyba), na veřejný ano
select react_post(:'wpost', 'fire');
select react_post(:'tpost', 'fire');
\echo -- B reaguje 2× (push jen jednou) a komentuje
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
reset role; select count(*) as p0 from push_log \gset
set role authenticated;
select react_post(:'wpost', 'muscle');
select react_post(:'wpost', 'trophy');
select add_comment(:'wpost', 'Pecka!') is not null as commented;
reset role; select count(*) - :p0 as new_pushes from push_log; select title, body from push_log order by id desc limit 2; set role authenticated;
select f->'reactions' as reactions, f->>'my_reaction' as mine, f->>'comments' as comments from feed('friends') f where f->>'kind' = 'workout';
\echo -- C nahlásí veřejný příspěvek
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select report_content('post', :'tpost', 'spam', 'reklama');
select add_comment(:'tpost', 'Ahoj') is not null as c_comment;
\echo -- moderování: B není admin (chyba), D vidí frontu a skryje příspěvek
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select mod_queue();
select am_i_admin() as b_admin;
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select am_i_admin() as d_admin;
select target_kind, nick, content, reasons, notes, reports from mod_queue();
select mod_resolve('post', :'tpost', 'hide', 'Reklama');
select count(*) as queue_after from mod_queue();
reset role; select title, body from push_log order by id desc limit 1; set role authenticated;
\echo -- skrytý příspěvek: C ho nevidí, autor A ano (hidden=true)
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select count(*) as c_public_after from feed('public');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select f->>'body', f->>'hidden' from feed('friends') f order by f->>'body';
\echo -- komentáře: A (autor příspěvku) smí smazat komentář B
select body, mine, can_delete from post_comments_list(:'wpost');
\echo -- zákaz účtu C: zmizí, nic nemůže (chyba)
reset role; select id as ccom from post_comments where body = 'Ahoj' \gset
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select report_content('comment', :'ccom', 'spam', null);
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
reset role; insert into reports (reporter_id, target_user, target_kind, target_id, reason) values ('b2222222-2222-2222-2222-222222222222','c3333333-3333-3333-3333-333333333333','user','c3333333-3333-3333-3333-333333333333','harassment'); set role authenticated;
select mod_resolve('user', 'c3333333-3333-3333-3333-333333333333', 'ban', null);
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select feed('public');
\echo -- tabulky přímo nejdou (3 chyby)
select * from posts; select * from post_comments; select * from app_admins;
\echo -- smazání příspěvku: B cizí nesmaže (chyba), A svůj ano
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select delete_post(:'wpost');
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select delete_post(:'wpost');
select count(*) as left_posts from feed('friends');
