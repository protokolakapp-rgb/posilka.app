-- Fáze 3a (modul Sociální síť): feed – příspěvky (text, trénink, odznak), reakce, komentáře,
-- nahlášení obsahu a moderování v aplikaci. Nic se nezveřejní samo: příspěvek vždy vytvoří uživatel.
-- Fotky přijdou v dalším kroku (nové APK).

-- ---------- moderátoři a zablokované účty ----------
-- Moderátora přidáš v Supabase: Table editor → app_admins → Insert row → user_id = id účtu (Authentication → Users)
create table if not exists public.app_admins (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;

alter table public.profiles add column if not exists banned_at timestamptz;   -- zablokovaný moderátorem: z komunity zmizí

create or replace function public._is_admin(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = p_user);
$$;

create or replace function public.am_i_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public._is_admin(auth.uid());
$$;

-- v komunitě je jen kdo má zapnutý modul, založený profil a není zablokovaný moderátorem
create or replace function public._social_ready(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.module_on('social', p_user)
     and exists (select 1 from public.profiles
                  where id = p_user and social_ok_at is not null and nick is not null and banned_at is null);
$$;

create or replace function public._require_social()
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('social', auth.uid()) then raise exception 'Komunita je vypnutá.'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and banned_at is not null) then
    raise exception 'Tvůj účet je v komunitě zablokovaný za porušení pravidel.';
  end if;
  if not public._social_ready(auth.uid()) then raise exception 'Nejdřív si v komunitě založ profil.'; end if;
  return auth.uid();
end $$;

-- ---------- příspěvky ----------
create table if not exists public.posts (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null references public.profiles (id) on delete cascade,
  kind          text not null default 'text' check (kind in ('text', 'workout', 'badge')),
  body          text check (body is null or length(body) <= 1000),
  workout_id    uuid references public.workouts (id) on delete set null,
  ref           jsonb not null default '{}'::jsonb,     -- shrnutí tréninku / odznaku v čase zveřejnění
  visibility    text not null default 'friends' check (visibility in ('friends', 'public')),
  created_at    timestamptz not null default now(),
  edited_at     timestamptz,
  hidden_at     timestamptz,                            -- skryto moderátorem
  hidden_reason text
);
create index if not exists posts_author_idx on public.posts (author_id, created_at desc);
create index if not exists posts_public_idx on public.posts (created_at desc) where visibility = 'public' and hidden_at is null;
create unique index if not exists posts_workout_key on public.posts (workout_id) where workout_id is not null;

create table if not exists public.post_reactions (
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  emoji      text not null check (emoji in ('muscle', 'fire', 'clap', 'trophy', 'leg')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.post_comments (
  id            uuid primary key default gen_random_uuid(),
  post_id       uuid not null references public.posts (id) on delete cascade,
  author_id     uuid not null references public.profiles (id) on delete cascade,
  body          text not null check (length(body) between 1 and 500),
  created_at    timestamptz not null default now(),
  hidden_at     timestamptz,
  hidden_reason text
);
create index if not exists post_comments_post_idx on public.post_comments (post_id, created_at);

alter table public.posts          enable row level security;
alter table public.post_reactions enable row level security;
alter table public.post_comments  enable row level security;
revoke all on public.posts, public.post_reactions, public.post_comments from anon, authenticated;

-- ---------- pomocné ----------
-- Smí p_me vidět příspěvek? (autor vždy; jinak neskrytý, autor v komunitě, bez blokování, přítel nebo veřejný)
create or replace function public._can_view_post(p_me uuid, p public.posts)
returns boolean language sql stable security definer set search_path = public as $$
  select p.author_id = p_me or (
    p.hidden_at is null
    and public._social_ready(p.author_id)
    and not public._blocked(p_me, p.author_id)
    and (p.visibility = 'public' or public._relation(p_me, p.author_id) = 'friend'));
$$;

-- Text od uživatele: oříznout, žádné odkazy (spam)
create or replace function public._clean_text(p_text text, p_max int)
returns text language plpgsql immutable as $$
declare t text := nullif(trim(coalesce(p_text, '')), '');
begin
  if t is null then return null; end if;
  if length(t) > p_max then raise exception 'Text je moc dlouhý (nejvýš % znaků).', p_max; end if;
  if t ~* '(https?://|www\.|[a-z0-9-]+\.(cz|com|sk|net|org|ru|ua|io|me|shop|store|link)(/|\s|$))' then
    raise exception 'Odkazy v příspěvcích a komentářích zatím nejdou.';
  end if;
  return t;
end $$;

-- Shrnutí tréninku pro příspěvek (počítá databáze, ať nejde podvádět)
create or replace function public._workout_summary(p_workout uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'date', w.date, 'title', w.title, 'exercises', jsonb_array_length(w.exercises),
    'sets', (select coalesce(sum(coalesce((e ->> 'sets')::int, 0)), 0) from jsonb_array_elements(w.exercises) e),
    'tonnage', (select coalesce(sum(coalesce((e ->> 'sets')::numeric, 0) * coalesce((e ->> 'reps')::numeric, 0)
                                    * coalesce((e ->> 'weight')::numeric, 0)), 0)
                  from jsonb_array_elements(w.exercises) e),
    'names', (select coalesce(jsonb_agg(e ->> 'name'), '[]'::jsonb) from jsonb_array_elements(w.exercises) e),
    'records', (select coalesce(jsonb_agg(jsonb_build_object('name', e ->> 'name', 'weight', (e ->> 'weight')::numeric)), '[]'::jsonb)
                  from jsonb_array_elements(w.exercises) e
                 where coalesce((e ->> 'weight')::numeric, 0) > 0
                   and exists (select 1 from public.workouts o, jsonb_array_elements(o.exercises) oe
                                where o.client_id = w.client_id and o.created_at < w.created_at
                                  and lower(oe ->> 'name') = lower(e ->> 'name'))
                   and (e ->> 'weight')::numeric > (
                       select max(coalesce((oe ->> 'weight')::numeric, 0))
                         from public.workouts o, jsonb_array_elements(o.exercises) oe
                        where o.client_id = w.client_id and o.created_at < w.created_at
                          and lower(oe ->> 'name') = lower(e ->> 'name'))))
  from public.workouts w where w.id = p_workout;
$$;

-- Řádek feedu pro p_me
create or replace function public._post_row(p_me uuid, p public.posts)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'author_id', p.author_id, 'nick', a.nick, 'name', a.name,
    'kind', p.kind, 'body', p.body, 'ref', p.ref, 'visibility', p.visibility,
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

-- ---------- zveřejnění ----------
create or replace function public.create_post(p_kind text, p_body text, p_workout uuid, p_badge text, p_visibility text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  b text := public._clean_text(p_body, 1000);
  r jsonb := '{}'::jsonb;
  id uuid;
  t int;
begin
  if p_visibility not in ('friends', 'public') then p_visibility := 'friends'; end if;
  if (select count(*) from public.posts where author_id = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Moc příspěvků za den – zkus to zítra.';
  end if;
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
    if b is null then raise exception 'Napiš, co chceš sdílet.'; end if;
  end if;
  insert into public.posts (author_id, kind, body, workout_id, ref, visibility)
  values (me, p_kind, b, case when p_kind = 'workout' then p_workout end, r, p_visibility)
  returning posts.id into id;
  return id;
end $$;

create or replace function public.update_post(p_id uuid, p_body text, p_visibility text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  b text := public._clean_text(p_body, 1000);
begin
  update public.posts
     set body = b, visibility = case when p_visibility in ('friends', 'public') then p_visibility else visibility end,
         edited_at = now()
   where id = p_id and author_id = me and (b is not null or kind <> 'text');
  if not found then raise exception 'Příspěvek nenalezen.'; end if;
end $$;

create or replace function public.delete_post(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  delete from public.posts where id = p_id and (author_id = me or public._is_admin(me));
  if not found then raise exception 'Příspěvek nenalezen.'; end if;
end $$;

-- Návrh příspěvku: poslední vlastní trénink za 2 dny, který ještě není sdílený (aplikace ho jen nabídne)
create or replace function public.share_suggestion()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  w uuid;
begin
  select id into w from public.workouts
   where client_id = me and created_by = me and created_at > now() - interval '2 days'
     and not exists (select 1 from public.posts where workout_id = workouts.id)
   order by created_at desc limit 1;
  if w is null then return null; end if;
  return jsonb_build_object('workout_id', w) || public._workout_summary(w);
end $$;

-- ---------- čtení ----------
-- Feed: scope 'friends' = přátelé + já, 'public' = veřejné příspěvky všech. Stránkování podle p_before.
create or replace function public.feed(p_scope text, p_before timestamptz default null, p_limit int default 20)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  return query
    select public._post_row(me, p)
      from public.posts p
     where p.created_at < coalesce(p_before, 'infinity'::timestamptz)
       and case when p_scope = 'public'
                then p.visibility = 'public' and p.hidden_at is null
                else p.author_id = me or public._relation(me, p.author_id) = 'friend' end
       and public._can_view_post(me, p)
     order by p.created_at desc
     limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;

create or replace function public.user_posts(p_user uuid, p_before timestamptz default null)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  return query
    select public._post_row(me, p) from public.posts p
     where p.author_id = p_user and p.created_at < coalesce(p_before, 'infinity'::timestamptz)
       and public._can_view_post(me, p)
     order by p.created_at desc limit 20;
end $$;

create or replace function public.get_post(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  p public.posts;
begin
  select * into p from public.posts where id = p_id;
  if not found or not public._can_view_post(me, p) then raise exception 'Příspěvek není dostupný.'; end if;
  return public._post_row(me, p);
end $$;

-- ---------- reakce a komentáře ----------
create or replace function public.react_post(p_id uuid, p_emoji text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  p public.posts;
  was boolean;
  who record;
  L text;
begin
  select * into p from public.posts where id = p_id;
  if not found or not public._can_view_post(me, p) then raise exception 'Příspěvek není dostupný.'; end if;
  was := exists (select 1 from public.post_reactions where post_id = p_id and user_id = me);
  if p_emoji is null then
    delete from public.post_reactions where post_id = p_id and user_id = me;
    return;
  end if;
  if p_emoji not in ('muscle', 'fire', 'clap', 'trophy', 'leg') then raise exception 'Neznámá reakce.'; end if;
  insert into public.post_reactions (post_id, user_id, emoji) values (p_id, me, p_emoji)
  on conflict (post_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  -- upozornění autorovi jen na první reakci daného člověka
  if not was and p.author_id <> me then
    select name, nick into who from public.profiles where id = me;
    select coalesce(lang, 'cs') into L from public.profiles where id = p.author_id;
    perform public._notify(p.author_id, 'social',
      who.name || ' ' || case p_emoji when 'muscle' then '💪' when 'fire' then '🔥' when 'clap' then '👏' when 'trophy' then '🏆' else '🦵' end,
      public._l(L, 'reaguje na tvůj příspěvek', 'reacted to your post', 'реагує на твій допис', 'реагирует на твой пост'),
      '/post/' || p_id);
  end if;
end $$;

create or replace function public.post_comments_list(p_id uuid)
returns table (id uuid, author_id uuid, nick text, name text, body text, created_at timestamptz, mine boolean, can_delete boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  p public.posts;
begin
  select * into p from public.posts where posts.id = p_id;
  if not found or not public._can_view_post(me, p) then raise exception 'Příspěvek není dostupný.'; end if;
  return query
    select c.id, c.author_id, a.nick, a.name, c.body, c.created_at, c.author_id = me,
           c.author_id = me or p.author_id = me or public._is_admin(me)
      from public.post_comments c join public.profiles a on a.id = c.author_id
     where c.post_id = p_id and c.hidden_at is null and not public._blocked(me, c.author_id)
       and (public._social_ready(c.author_id) or c.author_id = me)
     order by c.created_at;
end $$;

create or replace function public.add_comment(p_id uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  p public.posts;
  b text := public._clean_text(p_body, 500);
  cid uuid;
  who record;
  L text;
begin
  select * into p from public.posts where id = p_id;
  if not found or not public._can_view_post(me, p) then raise exception 'Příspěvek není dostupný.'; end if;
  if b is null then raise exception 'Napiš komentář.'; end if;
  if (select count(*) from public.post_comments where author_id = me and created_at > now() - interval '1 day') >= 100 then
    raise exception 'Moc komentářů za den – zkus to zítra.';
  end if;
  insert into public.post_comments (post_id, author_id, body) values (p_id, me, b) returning id into cid;
  if p.author_id <> me then
    select name, nick into who from public.profiles where id = me;
    select coalesce(lang, 'cs') into L from public.profiles where id = p.author_id;
    perform public._notify(p.author_id, 'social',
      public._l(L, 'Nový komentář', 'New comment', 'Новий коментар', 'Новый комментарий'),
      who.name || ': ' || left(b, 80), '/post/' || p_id);
  end if;
  return cid;
end $$;

create or replace function public.delete_comment(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  delete from public.post_comments c
   where c.id = p_id
     and (c.author_id = me or public._is_admin(me)
          or exists (select 1 from public.posts p where p.id = c.post_id and p.author_id = me));
  if not found then raise exception 'Komentář nenalezen.'; end if;
end $$;

-- ---------- nahlášení obsahu ----------
create or replace function public.report_content(p_kind text, p_id uuid, p_reason text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  target uuid;
begin
  if p_reason is null or p_reason not in ('spam', 'harassment', 'inappropriate', 'fake', 'other') then
    raise exception 'Vyber důvod nahlášení.';
  end if;
  if p_kind = 'post' then
    select author_id into target from public.posts where id = p_id;
  elsif p_kind = 'comment' then
    select author_id into target from public.post_comments where id = p_id;
  else
    raise exception 'Neznámý obsah.';
  end if;
  if target is null or target = me then raise exception 'Obsah nenalezen.'; end if;
  if exists (select 1 from public.reports where reporter_id = me and target_kind = p_kind and target_id = p_id and status = 'open') then
    return;
  end if;
  if (select count(*) from public.reports where reporter_id = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Moc nahlášení najednou – zkus to zítra.';
  end if;
  insert into public.reports (reporter_id, target_user, target_kind, target_id, reason, note)
  values (me, target, p_kind, p_id, p_reason, nullif(left(trim(coalesce(p_note, '')), 500), ''));
end $$;

-- ---------- moderování (jen app_admins) ----------
create or replace function public._require_admin()
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public._is_admin(auth.uid()) then raise exception 'Jen pro moderátory.'; end if;
  return auth.uid();
end $$;

-- Otevřená nahlášení seskupená podle obsahu, nejstarší první
create or replace function public.mod_queue()
returns table (target_kind text, target_id uuid, target_user uuid, nick text, name text, content text,
               reasons text[], notes text[], reports int, first_at timestamptz, banned boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return query
    select r.target_kind, r.target_id, r.target_user, a.nick, a.name,
           case r.target_kind
             when 'post' then (select coalesce(p.body, '') || case when p.kind <> 'text' then ' [' || p.kind || ': ' || coalesce(p.ref ->> 'title', p.ref ->> 'key', '') || ']' else '' end
                                 from public.posts p where p.id = r.target_id)
             when 'comment' then (select c.body from public.post_comments c where c.id = r.target_id)
             else (select coalesce('@' || u.nick, '') || coalesce(' – ' || u.about, '') from public.profiles u where u.id = r.target_user) end,
           array_agg(distinct r.reason), array_remove(array_agg(r.note), null), count(*)::int, min(r.created_at),
           a.banned_at is not null
      from public.reports r left join public.profiles a on a.id = r.target_user
     where r.status = 'open'
     group by r.target_kind, r.target_id, r.target_user, a.nick, a.name, a.banned_at
     order by min(r.created_at);
end $$;

-- akce: dismiss (v pořádku) / hide (skrýt obsah, autorovi přijde důvod) / ban (zablokovat účet v komunitě)
create or replace function public.mod_resolve(p_kind text, p_id uuid, p_action text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_admin();
  target uuid;
  why text := nullif(trim(coalesce(p_reason, '')), '');
  L text;
begin
  if p_action not in ('dismiss', 'hide', 'ban') then raise exception 'Neznámá akce.'; end if;
  select target_user into target from public.reports
   where target_kind = p_kind and target_id = p_id and status = 'open' limit 1;
  if p_action = 'hide' then
    if p_kind = 'post' then
      update public.posts set hidden_at = now(), hidden_reason = why where id = p_id;
    elsif p_kind = 'comment' then
      update public.post_comments set hidden_at = now(), hidden_reason = why where id = p_id;
    end if;
  elsif p_action = 'ban' and target is not null then
    update public.profiles set banned_at = now() where id = target;
  end if;
  update public.reports
     set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end,
         resolution = p_action || coalesce(': ' || why, ''), resolved_at = now()
   where target_kind = p_kind and target_id = p_id and status = 'open';
  -- DSA: autor se dozví, že a proč byl obsah skrytý / účet zablokovaný
  if p_action in ('hide', 'ban') and target is not null then
    select coalesce(lang, 'cs') into L from public.profiles where id = target;
    perform public._notify(target, 'social',
      case p_action when 'hide' then public._l(L, 'Obsah skrytý moderátorem', 'Content hidden by a moderator', 'Вміст приховано модератором', 'Контент скрыт модератором')
                    else public._l(L, 'Účet v komunitě zablokovaný', 'Community account blocked', 'Акаунт у спільноті заблоковано', 'Аккаунт в сообществе заблокирован') end,
      coalesce(why, public._l(L, 'Porušení pravidel komunity.', 'Breach of the community rules.', 'Порушення правил спільноти.', 'Нарушение правил сообщества.')),
      '/friends');
  end if;
end $$;

-- ---------- smazání účtu: nahlášení, která účet podal, zůstanou bez jména (už zajišťuje on delete set null) ----------

-- ---------- oprávnění ----------
revoke execute on function public._is_admin(uuid), public._can_view_post(uuid, public.posts), public._workout_summary(uuid),
  public._post_row(uuid, public.posts), public._require_admin() from public, anon, authenticated;

revoke execute on function public.am_i_admin(), public.create_post(text, text, uuid, text, text), public.update_post(uuid, text, text),
  public.delete_post(uuid), public.share_suggestion(), public.feed(text, timestamptz, int), public.user_posts(uuid, timestamptz),
  public.get_post(uuid), public.react_post(uuid, text), public.post_comments_list(uuid), public.add_comment(uuid, text),
  public.delete_comment(uuid), public.report_content(text, uuid, text, text), public.mod_queue(),
  public.mod_resolve(text, uuid, text, text)
  from public, anon;
grant execute on function public.am_i_admin(), public.create_post(text, text, uuid, text, text), public.update_post(uuid, text, text),
  public.delete_post(uuid), public.share_suggestion(), public.feed(text, timestamptz, int), public.user_posts(uuid, timestamptz),
  public.get_post(uuid), public.react_post(uuid, text), public.post_comments_list(uuid), public.add_comment(uuid, text),
  public.delete_comment(uuid), public.report_content(text, uuid, text, text), public.mod_queue(),
  public.mod_resolve(text, uuid, text, text)
  to authenticated;
