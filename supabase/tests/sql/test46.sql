\set QUIET 1
-- Úklid fotek (media_orphans): co už nikam nepatří a je starší než den
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into profiles (id, role, name, avatar_path) values
  ('a1111111-1111-1111-1111-111111111111', 'client', 'Anna', 'a1111111-1111-1111-1111-111111111111/avatar/new.jpg') on conflict do nothing;
insert into storage.buckets (id, name) values ('media', 'media'), ('other', 'other') on conflict do nothing;
insert into posts (id, author_id, kind, body, photos) values
  ('0f000000-0000-4000-8000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'text', 'ahoj', array['a1111111-1111-1111-1111-111111111111/posts/p1.jpg']);
insert into storage.objects (bucket_id, name, created_at) values
  ('media', 'a1111111-1111-1111-1111-111111111111/posts/p1.jpg', now() - interval '3 days'),       -- v příspěvku → zůstává
  ('media', 'a1111111-1111-1111-1111-111111111111/posts/gone.jpg', now() - interval '3 days'),     -- příspěvek smazaný → pryč
  ('media', 'a1111111-1111-1111-1111-111111111111/posts/fresh.jpg', now() - interval '2 hours'),   -- čerstvá → zatím zůstává
  ('media', 'a1111111-1111-1111-1111-111111111111/avatar/new.jpg', now() - interval '3 days'),     -- profilová → zůstává
  ('media', 'a1111111-1111-1111-1111-111111111111/avatar/old.jpg', now() - interval '3 days'),     -- stará profilová → pryč
  ('media', 'b2222222-2222-2222-2222-222222222222/posts/x.jpg', now() - interval '3 days'),        -- účet neexistuje → pryč
  ('other', 'b2222222-2222-2222-2222-222222222222/x.jpg', now() - interval '3 days');              -- jiný bucket → nic
\echo -- sirotci (3 řádky):
select * from media_orphans() order by 1;
\echo -- limit 1:
select count(*) from media_orphans(1);
\echo -- z aplikace nejde (2 chyby)
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select * from media_orphans();
set role anon;
select * from media_orphans();
reset role;
