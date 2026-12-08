-- Fáze 3b: fotky v příspěvcích a fotka profilu (Supabase Storage, soukromý bucket „media“).
-- Fotky se na telefonu zmenší a znovu uloží jako JPEG (bez EXIF, tedy bez polohy).
-- Cesty: <uid>/posts/<uuid>.jpg, <uid>/avatar/<uuid>.jpg. Číst jde jen přes podepsané odkazy (platí 1 h)
-- a jen to, co by člověk viděl i v aplikaci (příspěvek podle viditelnosti, fotku profilu v komunitě).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 5 * 1024 * 1024, array['image/jpeg', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

alter table public.profiles add column if not exists avatar_path text;
alter table public.posts add column if not exists photos text[] not null default '{}';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'posts_photos_max') then
    alter table public.posts add constraint posts_photos_max check (cardinality(photos) <= 4);
  end if;
end $$;

-- ---------- kdo smí fotku číst ----------
create or replace function public._media_visible(p_me uuid, p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_me is not null and (
    split_part(p_name, '/', 1) = p_me::text
    or exists (select 1 from public.posts p where p_name = any (p.photos)
                and (public._can_view_post(p_me, p) or public._is_admin(p_me)))   -- moderátor vidí i nahlášené
    or exists (select 1 from public.profiles u
                where u.avatar_path = p_name and public._social_ready(u.id) and public._social_ready(p_me)
                  and not public._blocked(p_me, u.id)));
$$;
revoke execute on function public._media_visible(uuid, text) from public, anon;
grant execute on function public._media_visible(uuid, text) to authenticated;

create or replace function public._media_uploader(p_me uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_me is not null and public._social_ready(p_me);
$$;
revoke execute on function public._media_uploader(uuid) from public, anon;
grant execute on function public._media_uploader(uuid) to authenticated;

drop policy if exists media_select on storage.objects;
drop policy if exists media_insert on storage.objects;
drop policy if exists media_delete on storage.objects;
create policy media_select on storage.objects for select to authenticated
  using (bucket_id = 'media' and public._media_visible(auth.uid(), name));
create policy media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media'
              and (storage.foldername(name))[1] = auth.uid()::text
              and (storage.foldername(name))[2] in ('posts', 'avatar')
              and public._media_uploader(auth.uid()));
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

-- Je soubor nahraný v mé složce?
create or replace function public._own_media(p_me uuid, p_name text, p_folder text)
returns boolean language sql stable security definer set search_path = public, storage as $$
  select p_name like p_me::text || '/' || p_folder || '/%'
     and exists (select 1 from storage.objects o where o.bucket_id = 'media' and o.name = p_name);
$$;
revoke execute on function public._own_media(uuid, text, text) from public, anon, authenticated;

-- ---------- fotka profilu ----------
-- Vrátí předchozí cestu, aby ji aplikace mohla smazat z úložiště.
create or replace function public.set_avatar(p_path text)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  old text;
begin
  if p_path is not null and not public._own_media(me, p_path, 'avatar') then raise exception 'Fotka nenalezena.'; end if;
  select avatar_path into old from public.profiles where id = me;
  update public.profiles set avatar_path = p_path where id = me;
  return old;
end $$;
revoke execute on function public.set_avatar(text) from public, anon;
grant execute on function public.set_avatar(text) to authenticated;

-- ---------- příspěvky s fotkami ----------
drop function if exists public.create_post(text, text, uuid, text, text);
create or replace function public.create_post(p_kind text, p_body text, p_workout uuid, p_badge text, p_visibility text,
                                              p_photos text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  b text := public._clean_text(p_body, 1000);
  r jsonb := '{}'::jsonb;
  ph text[] := coalesce(p_photos, '{}');
  x text;
  id uuid;
  t int;
begin
  if p_visibility not in ('friends', 'public') then p_visibility := 'friends'; end if;
  if (select count(*) from public.posts where author_id = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Moc příspěvků za den – zkus to zítra.';
  end if;
  if cardinality(ph) > 4 then raise exception 'Nejvýš 4 fotky v jednom příspěvku.'; end if;
  foreach x in array ph loop
    if not public._own_media(me, x, 'posts') or exists (select 1 from public.posts where x = any (photos)) then
      raise exception 'Fotka nenalezena.';
    end if;
  end loop;
  if p_kind = 'workout' then
    if not exists (select 1 from public.workouts where workouts.id = p_workout and client_id = me) then
      raise exception 'Trénink nenalezen.';
    end if;
    if exists (select 1 from public.posts where workout_id = p_workout) then
      raise exception 'Tenhle trénink už je sdílený.';
    end if;
    r := public._workout_summary(p_workout);
  elsif p_kind = 'badge' then
    select max(tier) into t from public.achievements_earned where client_id = me and key = p_badge;
    if t is null or p_badge in ('kudos', 'goal_done', 'challenge') then raise exception 'Odznak nenalezen.'; end if;
    r := jsonb_build_object('key', p_badge, 'tier', t,
                            'tiers', (select count(*) from public.achievement_tiers where key = p_badge));
    p_workout := null;
  else
    p_kind := 'text'; p_workout := null;
    if b is null and cardinality(ph) = 0 then raise exception 'Napiš, co chceš sdílet.'; end if;
  end if;
  insert into public.posts (author_id, kind, body, workout_id, ref, visibility, photos)
  values (me, p_kind, b, case when p_kind = 'workout' then p_workout end, r, p_visibility, ph)
  returning posts.id into id;
  return id;
end $$;
revoke execute on function public.create_post(text, text, uuid, text, text, text[]) from public, anon;
grant execute on function public.create_post(text, text, uuid, text, text, text[]) to authenticated;

-- smazání vrací fotky, aby je aplikace smazala z úložiště
drop function if exists public.delete_post(uuid);
create or replace function public.delete_post(p_id uuid)
returns text[] language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  ph text[];
begin
  delete from public.posts where id = p_id and (author_id = me or public._is_admin(me)) returning photos into ph;
  if not found then raise exception 'Příspěvek nenalezen.'; end if;
  return ph;
end $$;
revoke execute on function public.delete_post(uuid) from public, anon;
grant execute on function public.delete_post(uuid) to authenticated;

-- řádek feedu s fotkami a fotkou autora
create or replace function public._post_row(p_me uuid, p public.posts)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'author_id', p.author_id, 'nick', a.nick, 'name', a.name, 'avatar', a.avatar_path,
    'kind', p.kind, 'body', p.body, 'ref', p.ref, 'visibility', p.visibility, 'photos', to_jsonb(p.photos),
    'created_at', p.created_at, 'edited_at', p.edited_at, 'hidden', p.hidden_at is not null,
    'reactions', (select coalesce(jsonb_object_agg(emoji, n), '{}'::jsonb)
                    from (select emoji, count(*) n from public.post_reactions r
                           where r.post_id = p.id and not public._blocked(p_me, r.user_id) group by emoji) x),
    'my_reaction', (select emoji from public.post_reactions where post_id = p.id and user_id = p_me),
    'comments', (select count(*) from public.post_comments c
                  where c.post_id = p.id and c.hidden_at is null and not public._blocked(p_me, c.author_id)),
    'mine', p.author_id = p_me)
  from public.profiles a where a.id = p.author_id;
$$;
revoke execute on function public._post_row(uuid, public.posts) from public, anon, authenticated;

-- ---------- fotka u lidí (profil, hledání, přátelé, komentáře) ----------
alter function public.person_profile(uuid) rename to _person_profile_base;
revoke execute on function public._person_profile_base(uuid) from public, anon, authenticated;
create or replace function public.person_profile(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public._person_profile_base(p_id)
         || jsonb_build_object('avatar', (select avatar_path from public.profiles where id = p_id));
$$;
revoke execute on function public.person_profile(uuid) from public, anon;
grant execute on function public.person_profile(uuid) to authenticated;

drop function if exists public.search_people(text);
create or replace function public.search_people(p_q text)
returns table (id uuid, nick text, name text, relation text, xp int, avatar text)
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  q text := public._clean_nick(p_q);
begin
  if length(q) < 2 then return; end if;
  return query
    select p.id, p.nick, p.name, public._relation(me, p.id),
           case when public._can_see(me, p.id, 'level') and public.module_on('gamification', p.id)
                then (public._xp(p.id) ->> 'total')::int end,
           p.avatar_path
      from public.profiles p
     where p.id <> me
       and p.nick is not null and p.social_ok_at is not null and p.banned_at is null
       and (p.nick like q || '%' or lower(p.name) like '%' || q || '%')
       and (p.discoverable or public._relation(me, p.id) = 'friend')
       and public.module_on('social', p.id)
       and not public._blocked(me, p.id)
     order by (p.nick = q) desc, (p.nick like q || '%') desc, p.nick
     limit 20;
end $$;
revoke execute on function public.search_people(text) from public, anon;
grant execute on function public.search_people(text) to authenticated;

drop function if exists public.my_friends();
create or replace function public.my_friends()
returns table (id uuid, nick text, name text, relation text, since timestamptz, xp int, avatar text)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  return query
    select p.id, p.nick, p.name, public._relation(me, p.id), coalesce(f.responded_at, f.created_at),
           case when public._can_see(me, p.id, 'level') and public.module_on('gamification', p.id)
                then (public._xp(p.id) ->> 'total')::int end,
           p.avatar_path
      from public.friendships f
      join public.profiles p on p.id = case when f.requester = me then f.addressee else f.requester end
     where (f.requester = me or f.addressee = me)
       and (f.status in ('accepted', 'pending') or (f.status = 'declined' and f.requester = me))
       and public._social_ready(p.id)
       and not public._blocked(me, p.id)
     order by p.nick;
end $$;
revoke execute on function public.my_friends() from public, anon;
grant execute on function public.my_friends() to authenticated;

drop function if exists public.post_comments_list(uuid);
create or replace function public.post_comments_list(p_id uuid)
returns table (id uuid, author_id uuid, nick text, name text, body text, created_at timestamptz, mine boolean,
               can_delete boolean, avatar text)
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  p public.posts;
begin
  select * into p from public.posts where posts.id = p_id;
  if not found or not public._can_view_post(me, p) then raise exception 'Příspěvek není dostupný.'; end if;
  return query
    select c.id, c.author_id, a.nick, a.name, c.body, c.created_at, c.author_id = me,
           c.author_id = me or p.author_id = me or public._is_admin(me), a.avatar_path
      from public.post_comments c join public.profiles a on a.id = c.author_id
     where c.post_id = p_id and c.hidden_at is null and not public._blocked(me, c.author_id)
       and (public._social_ready(c.author_id) or c.author_id = me)
     order by c.created_at;
end $$;
revoke execute on function public.post_comments_list(uuid) from public, anon;
grant execute on function public.post_comments_list(uuid) to authenticated;

-- moderátor vidí u nahlášeného příspěvku i počet fotek
create or replace function public.mod_post_photos(p_id uuid)
returns text[] language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return (select photos from public.posts where id = p_id);
end $$;
revoke execute on function public.mod_post_photos(uuid) from public, anon;
grant execute on function public.mod_post_photos(uuid) to authenticated;
