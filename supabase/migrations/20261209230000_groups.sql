-- Fáze 7a: skupiny, feed skupiny, žebříček skupiny, nahlášení skupiny.
-- Veřejná skupina: kdokoli v komunitě ji najde a přidá se hned. Soukromá: není v hledání, dostaneš se k ní jen kódem pozvánky
-- a vstup schvaluje správce (rozhodnutí Nezmy).
-- Zakládat může kdokoli v komunitě (nejvýš 3 vlastní skupiny), zakladatel = správce. Vše jen přes funkce.

create table if not exists public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 3 and 60),
  about       text check (about is null or length(about) <= 500),
  kind        text not null default 'public' check (kind in ('public', 'private')),
  icon        text not null default 'barbell',
  owner_id    uuid references public.profiles (id) on delete set null,
  invite_code text not null unique,
  created_at  timestamptz not null default now(),
  hidden_at   timestamptz                               -- skryto moderátorem
);
create table if not exists public.group_members (
  group_id  uuid not null references public.groups (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  role      text not null default 'member' check (role in ('owner', 'admin', 'member')),
  ranking   boolean not null default true,              -- být v žebříčku skupiny
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on public.group_members (user_id);
-- žádosti o vstup do soukromé skupiny
create table if not exists public.group_requests (
  group_id   uuid not null references public.groups (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.group_requests enable row level security;
revoke all on public.group_requests from anon, authenticated;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
revoke all on public.groups, public.group_members from anon, authenticated;

-- příspěvky ve skupině
alter table public.posts add column if not exists group_id uuid references public.groups (id) on delete cascade;
create index if not exists posts_group_idx on public.posts (group_id, created_at desc) where group_id is not null;
alter table public.posts drop constraint if exists posts_visibility_check;
alter table public.posts add constraint posts_visibility_check check (visibility in ('friends', 'public', 'group'));

-- nahlášení skupiny
alter table public.reports drop constraint if exists reports_target_kind_check;
alter table public.reports add constraint reports_target_kind_check check (target_kind in ('user', 'post', 'comment', 'message', 'group'));

-- ---------- pomocné ----------
create or replace function public._group_role(p_group uuid, p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from public.group_members where group_id = p_group and user_id = p_user;
$$;

-- Vidí skupinu (informace, feed, žebříček)? Člen vždy, veřejnou skupinu kdokoli v komunitě; skrytou jen člen.
create or replace function public._group_visible(p_group uuid, p_me uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.groups g
                  where g.id = p_group
                    and (public._group_role(g.id, p_me) is not null
                         or (g.kind = 'public' and g.hidden_at is null and public._social_ready(p_me))));
$$;

create or replace function public._new_group_code()
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '') into c from generate_series(1, 8);
    exit when not exists (select 1 from public.groups where invite_code = c);
  end loop;
  return c;
end $$;

-- Když odejde (nebo smaže účet) zakladatel: správcem se stane nejdéle sloužící admin, jinak nejstarší člen; prázdná skupina zanikne.
create or replace function public._group_fix_owner()
returns trigger language plpgsql security definer set search_path = public as $$
declare nxt uuid;
begin
  if old.role <> 'owner' then return null; end if;
  if not exists (select 1 from public.groups where id = old.group_id) then return null; end if;
  select user_id into nxt from public.group_members where group_id = old.group_id
   order by (role = 'admin') desc, joined_at limit 1;
  if nxt is null then
    delete from public.groups where id = old.group_id;
  else
    update public.group_members set role = 'owner' where group_id = old.group_id and user_id = nxt;
    update public.groups set owner_id = nxt where id = old.group_id;
  end if;
  return null;
end $$;
drop trigger if exists group_members_owner on public.group_members;
create trigger group_members_owner after delete on public.group_members for each row execute function public._group_fix_owner();

create or replace function public._group_row(p_me uuid, g public.groups)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'name', g.name, 'about', g.about, 'kind', g.kind, 'icon', g.icon, 'created_at', g.created_at,
    'members', (select count(*) from public.group_members m where m.group_id = g.id),
    'role', public._group_role(g.id, p_me),
    'ranking', (select ranking from public.group_members m where m.group_id = g.id and m.user_id = p_me),
    'hidden', g.hidden_at is not null,
    'requested', exists (select 1 from public.group_requests q where q.group_id = g.id and q.user_id = p_me),
    -- čekající žádosti vidí správci
    'requests', case when public._group_role(g.id, p_me) in ('owner', 'admin')
                     then (select count(*) from public.group_requests q where q.group_id = g.id) end,
    -- kód pozvánky vidí jen členové
    'invite_code', case when public._group_role(g.id, p_me) is not null then g.invite_code end);
$$;

create or replace function public._check_icon(p_icon text)
returns text language sql immutable as $$
  select case when p_icon in ('barbell', 'fitness', 'bicycle', 'walk', 'heart', 'flame', 'trophy', 'people', 'nutrition', 'body', 'water', 'flash')
              then p_icon else 'barbell' end;
$$;

-- ---------- skupiny ----------
create or replace function public.create_group(p_name text, p_about text, p_kind text, p_icon text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  n text := public._clean_text(p_name, 60);
  a text := public._clean_text(p_about, 500);
  id uuid;
begin
  if n is null or length(n) < 3 then raise exception 'Název skupiny musí mít aspoň 3 znaky.'; end if;
  if (select count(*) from public.group_members where user_id = me and role = 'owner') >= 3 then
    raise exception 'Založit můžeš nejvýš 3 skupiny.';
  end if;
  insert into public.groups (name, about, kind, icon, owner_id, invite_code)
  values (n, a, case when p_kind = 'private' then 'private' else 'public' end, public._check_icon(p_icon), me, public._new_group_code())
  returning groups.id into id;
  insert into public.group_members (group_id, user_id, role) values (id, me, 'owner');
  return id;
end $$;

create or replace function public.update_group(p_id uuid, p_name text, p_about text, p_kind text, p_icon text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  n text := public._clean_text(p_name, 60);
begin
  if coalesce(public._group_role(p_id, me), '') not in ('owner', 'admin') then raise exception 'Skupinu může upravit jen správce.'; end if;
  if n is null or length(n) < 3 then raise exception 'Název skupiny musí mít aspoň 3 znaky.'; end if;
  update public.groups set name = n, about = public._clean_text(p_about, 500),
         kind = case when p_kind = 'private' then 'private' else 'public' end, icon = public._check_icon(p_icon)
   where id = p_id;
end $$;

create or replace function public.delete_group(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if public._group_role(p_id, me) <> 'owner' and not public._is_admin(me) then raise exception 'Skupinu může smazat jen její zakladatel.'; end if;
  delete from public.groups where id = p_id;
end $$;

-- Moje skupiny a veřejné skupiny (hledání podle názvu)
create or replace function public.groups_list(p_q text default null)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  q text := nullif(lower(trim(coalesce(p_q, ''))), '');
begin
  return query
    select public._group_row(me, g) from public.groups g
     where (public._group_role(g.id, me) is not null
            or (g.kind = 'public' and g.hidden_at is null)
            or exists (select 1 from public.group_requests q where q.group_id = g.id and q.user_id = me))
       and (q is null or lower(g.name) like '%' || q || '%' or lower(coalesce(g.about, '')) like '%' || q || '%')
     order by (public._group_role(g.id, me) is not null) desc,
              (select count(*) from public.group_members m where m.group_id = g.id) desc, g.created_at desc
     limit 60;
end $$;

create or replace function public.group_get(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  g public.groups;
begin
  select * into g from public.groups where id = p_id;
  -- se žádostí o vstup vidím aspoň název a popis (bez feedu a členů)
  if not found or not (public._group_visible(p_id, me)
                       or exists (select 1 from public.group_requests where group_id = p_id and user_id = me)) then
    raise exception 'Skupina nenalezena.';
  end if;
  return public._group_row(me, g);
end $$;

create or replace function public.group_join(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if not exists (select 1 from public.groups where id = p_id and kind = 'public' and hidden_at is null) then
    raise exception 'Do soukromé skupiny se dostaneš jen s kódem pozvánky.';
  end if;
  if (select count(*) from public.group_members where user_id = me) >= 30 then raise exception 'Můžeš být nejvýš ve 30 skupinách.'; end if;
  insert into public.group_members (group_id, user_id) values (p_id, me) on conflict do nothing;
end $$;

-- Kód pozvánky: veřejná skupina → člen hned; soukromá → žádost, správci dostanou upozornění
drop function if exists public.group_join_code(text);
create or replace function public.group_join_code(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  g public.groups;
  who text;
  a record;
begin
  select * into g from public.groups where invite_code = upper(trim(coalesce(p_code, ''))) and hidden_at is null;
  if not found then raise exception 'Skupina s tímhle kódem neexistuje.'; end if;
  if public._group_role(g.id, me) is not null then return jsonb_build_object('id', g.id, 'status', 'member'); end if;
  if (select count(*) from public.group_members where user_id = me) >= 30 then raise exception 'Můžeš být nejvýš ve 30 skupinách.'; end if;
  if g.kind = 'public' then
    insert into public.group_members (group_id, user_id) values (g.id, me) on conflict do nothing;
    return jsonb_build_object('id', g.id, 'status', 'member');
  end if;
  if (select count(*) from public.group_requests where user_id = me and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Moc žádostí najednou – zkus to zítra.';
  end if;
  insert into public.group_requests (group_id, user_id) values (g.id, me) on conflict do nothing;
  if found then
    select coalesce(nick, name) into who from public.profiles where id = me;
    for a in select m.user_id, coalesce(p.lang, 'cs') as l from public.group_members m join public.profiles p on p.id = m.user_id
              where m.group_id = g.id and m.role in ('owner', 'admin') loop
      perform public._notify(a.user_id, 'social',
        public._l(a.l, 'Žádost o vstup do skupiny', 'Request to join the group', 'Запит на вступ до групи', 'Запрос на вступление в группу'),
        who || ' → ' || g.name, '/group/' || g.id);
    end loop;
  end if;
  return jsonb_build_object('id', g.id, 'status', 'requested');
end $$;

-- Zrušit vlastní žádost
create or replace function public.group_cancel_request(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  delete from public.group_requests where group_id = p_group and user_id = me;
end $$;

-- Správce: čekající žádosti
create or replace function public.group_requests_list(p_group uuid)
returns table (id uuid, name text, nick text, avatar text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := public._require_social();
begin
  if coalesce(public._group_role(p_group, v_me), '') not in ('owner', 'admin') then raise exception 'Žádosti vidí jen správce skupiny.'; end if;
  return query
    select p.id, p.name, p.nick, p.avatar_path, q.created_at
      from public.group_requests q join public.profiles p on p.id = q.user_id
     where q.group_id = p_group and public._social_ready(p.id) and not public._blocked(v_me, p.id)
     order by q.created_at;
end $$;

-- Správce: schválit / zamítnout (zamítnutí se žadateli neoznamuje)
create or replace function public.group_request_answer(p_group uuid, p_user uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  L text;
  n text;
begin
  if coalesce(public._group_role(p_group, me), '') not in ('owner', 'admin') then raise exception 'Žádosti vyřizuje jen správce skupiny.'; end if;
  delete from public.group_requests where group_id = p_group and user_id = p_user;
  if not found then raise exception 'Žádost nenalezena.'; end if;
  if p_accept then
    insert into public.group_members (group_id, user_id) values (p_group, p_user) on conflict do nothing;
    select coalesce(lang, 'cs') into L from public.profiles where id = p_user;
    select name into n from public.groups where id = p_group;
    perform public._notify(p_user, 'social',
      public._l(L, 'Jsi ve skupině', 'You''re in the group', 'Ти в групі', 'Ты в группе'), n, '/group/' || p_group);
  end if;
end $$;

create or replace function public.group_leave(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  delete from public.group_members where group_id = p_id and user_id = me;
  if not found then raise exception 'Ve skupině nejsi.'; end if;
end $$;

create or replace function public.group_members_list(p_id uuid)
returns table (id uuid, name text, nick text, avatar text, role text, joined_at timestamptz, me boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := public._require_social();
begin
  if not public._group_visible(p_id, v_me) then raise exception 'Skupina nenalezena.'; end if;
  return query
    select p.id, p.name, p.nick, p.avatar_path, m.role, m.joined_at, p.id = v_me
      from public.group_members m join public.profiles p on p.id = m.user_id
     where m.group_id = p_id and not public._blocked(v_me, p.id)
     order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, m.joined_at
     limit 500;
end $$;

-- Správce: jmenovat / odebrat admina (jen zakladatel), vyhodit člena (zakladatel kohokoli, admin jen členy)
create or replace function public.group_set_role(p_group uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if public._group_role(p_group, me) <> 'owner' then raise exception 'Role mění jen zakladatel skupiny.'; end if;
  if p_role not in ('admin', 'member') or p_user = me then raise exception 'Neplatná volba.'; end if;
  update public.group_members set role = p_role where group_id = p_group and user_id = p_user and role <> 'owner';
  if not found then raise exception 'Člen nenalezen.'; end if;
end $$;

create or replace function public.group_kick(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  mine text := public._group_role(p_group, me);
  theirs text := public._group_role(p_group, p_user);
begin
  if theirs is null or p_user = me then raise exception 'Člen nenalezen.'; end if;
  if not (mine = 'owner' or (mine = 'admin' and theirs = 'member')) then raise exception 'Tohohle člena odebrat nemůžeš.'; end if;
  delete from public.group_members where group_id = p_group and user_id = p_user;
end $$;

create or replace function public.group_set_ranking(p_group uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  update public.group_members set ranking = coalesce(p_on, true) where group_id = p_group and user_id = me;
  if not found then raise exception 'Ve skupině nejsi.'; end if;
end $$;

create or replace function public.group_new_code(p_group uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  c text := public._new_group_code();
begin
  if coalesce(public._group_role(p_group, me), '') not in ('owner', 'admin') then raise exception 'Kód mění jen správce skupiny.'; end if;
  update public.groups set invite_code = c where id = p_group;
  return c;
end $$;

-- ---------- příspěvky ----------
create or replace function public._can_view_post(p_me uuid, p public.posts)
returns boolean language sql stable security definer set search_path = public as $$
  select p.author_id = p_me or (
    p.hidden_at is null
    and public._social_ready(p.author_id)
    and not public._blocked(p_me, p.author_id)
    and case when p.group_id is not null then public._group_visible(p.group_id, p_me)
             else (p.visibility = 'public' or public._relation(p_me, p.author_id) = 'friend') end);
$$;

-- běžný feed a profil: bez příspěvků ze skupin (ty jsou jen ve skupině)
create or replace function public.feed(p_scope text, p_before timestamptz default null, p_limit int default 20)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  return query
    select public._post_row(me, p)
      from public.posts p
     where p.group_id is null
       and p.created_at < coalesce(p_before, 'infinity'::timestamptz)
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
     where p.author_id = p_user and p.group_id is null and p.created_at < coalesce(p_before, 'infinity'::timestamptz)
       and public._can_view_post(me, p)
     order by p.created_at desc limit 20;
end $$;

create or replace function public.group_feed(p_group uuid, p_before timestamptz default null)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if not public._group_visible(p_group, me) then raise exception 'Skupina nenalezena.'; end if;
  return query
    select public._post_row(me, p) from public.posts p
     where p.group_id = p_group and p.created_at < coalesce(p_before, 'infinity'::timestamptz)
       and public._can_view_post(me, p)
     order by p.created_at desc limit 20;
end $$;

-- řádek příspěvku + skupina
create or replace function public._post_row(p_me uuid, p public.posts)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'author_id', p.author_id, 'nick', a.nick, 'name', a.name, 'avatar', a.avatar_path,
    'title', public._shown_title(p.author_id),
    'kind', p.kind, 'body', p.body, 'ref', p.ref, 'visibility', p.visibility, 'photos', to_jsonb(p.photos),
    'created_at', p.created_at, 'edited_at', p.edited_at, 'hidden', p.hidden_at is not null,
    'group_id', p.group_id, 'group_name', (select name from public.groups g where g.id = p.group_id),
    'reactions', (select coalesce(jsonb_object_agg(emoji, n), '{}'::jsonb)
                    from (select emoji, count(*) n from public.post_reactions r
                           where r.post_id = p.id and not public._blocked(p_me, r.user_id) group by emoji) x),
    'my_reaction', (select emoji from public.post_reactions where post_id = p.id and user_id = p_me),
    'comments', (select count(*) from public.post_comments c
                  where c.post_id = p.id and c.hidden_at is null and not public._blocked(p_me, c.author_id)),
    'mine', p.author_id = p_me)
  from public.profiles a where a.id = p.author_id;
$$;

-- create_post s p_group (příspěvek jen pro členy skupiny)
drop function if exists public.create_post(text, text, uuid, text, text, text[], uuid);
create or replace function public.create_post(p_kind text, p_body text, p_workout uuid, p_badge text, p_visibility text,
                                              p_photos text[] default '{}', p_meal uuid default null, p_group uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  b text := public._clean_text(p_body, 1000);
  r jsonb := '{}'::jsonb;
  ph text[] := coalesce(p_photos, '{}');
  x text;
  id uuid;
  t int;
  m public.saved_meals;
begin
  if p_group is not null then
    if public._group_role(p_group, me) is null then raise exception 'Do skupiny může psát jen člen.'; end if;
    p_visibility := 'group';
  elsif p_visibility not in ('friends', 'public') then p_visibility := 'friends';
  end if;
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
  elsif p_kind = 'recipe' then
    select * into m from public.saved_meals where saved_meals.id = p_meal and owner_id = me;
    if not found then raise exception 'Recept nenalezen.'; end if;
    if m.note ~* '(https?://|www\.)' then raise exception 'Odkazy v postupu nejdou – napiš ho vlastními slovy.'; end if;
    r := public._recipe_ref(m);
    p_workout := null;
  else
    p_kind := 'text'; p_workout := null;
    if b is null and cardinality(ph) = 0 then raise exception 'Napiš, co chceš sdílet.'; end if;
  end if;
  insert into public.posts (author_id, kind, body, workout_id, ref, visibility, photos, group_id)
  values (me, p_kind, b, case when p_kind = 'workout' then p_workout end, r, p_visibility, ph, p_group)
  returning posts.id into id;
  return id;
end $$;

-- úprava příspěvku: ve skupině zůstává viditelnost 'group'
create or replace function public.update_post(p_id uuid, p_body text, p_visibility text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  b text := public._clean_text(p_body, 1000);
begin
  update public.posts
     set body = b,
         visibility = case when group_id is null and p_visibility in ('friends', 'public') then p_visibility else visibility end,
         edited_at = now()
   where id = p_id and author_id = me and (b is not null or kind <> 'text');
  if not found then raise exception 'Příspěvek nenalezen.'; end if;
end $$;

-- ---------- žebříček skupiny ----------
create or replace function public.group_ranking(p_group uuid, p_period text, p_category text)
returns table (rank int, user_id uuid, nick text, name text, avatar text, value numeric, me boolean, title text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := public._require_social();
  d date := public._today();
  f date := case when p_period = 'week' then public._week_of(d) else date_trunc('month', d)::date end;
begin
  if p_category not in ('xp', 'workouts', 'active_days', 'progress') then raise exception 'Neznámá volba.'; end if;
  if not public._group_visible(p_group, v_me) then raise exception 'Skupina nenalezena.'; end if;
  return query
    with people as (
      select p.id, p.nick, p.name, p.avatar_path
        from public.group_members m join public.profiles p on p.id = m.user_id
       where m.group_id = p_group and m.ranking
         and public._social_ready(p.id) and not public._blocked(v_me, p.id)
         and (p_category <> 'xp' or public.module_on('gamification', p.id))
    ),
    vals as (select pe.*, public._rank_value(pe.id, p_category, case when p_period = 'week' then 'week' else 'month' end, f, d) as v from people pe),
    ranked as (select (rank() over (order by v.v desc))::int as r, v.* from vals v where v.v is not null and (v.v > 0 or v.id = v_me))
    select r.r, r.id, r.nick, r.name, r.avatar_path, r.v, r.id = v_me, public._shown_title(r.id)
      from ranked r where r.r <= 100 or r.id = v_me
     order by r.r, r.nick;
end $$;

-- ---------- nahlášení a moderování skupiny ----------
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
  elsif p_kind = 'message' then
    select m.sender_id into target
      from public.dm_messages m join public.dm_threads t on t.id = m.thread_id
     where m.id = p_id and me in (t.user_a, t.user_b) and m.deleted_at is null;
  elsif p_kind = 'group' then
    if public._group_visible(p_id, me) then select owner_id into target from public.groups where id = p_id; end if;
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
             when 'message' then (select coalesce(m.body, '(smazaná zpráva)') from public.dm_messages m where m.id = r.target_id)
             when 'group' then (select g.name || coalesce(' – ' || g.about, '') from public.groups g where g.id = r.target_id)
             else (select coalesce('@' || u.nick, '') || coalesce(' – ' || u.about, '') from public.profiles u where u.id = r.target_user) end,
           array_agg(distinct r.reason), array_remove(array_agg(r.note), null), count(*)::int, min(r.created_at),
           a.banned_at is not null
      from public.reports r left join public.profiles a on a.id = r.target_user
     where r.status = 'open'
     group by r.target_kind, r.target_id, r.target_user, a.nick, a.name, a.banned_at
     order by min(r.created_at);
end $$;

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
  if p_action = 'ban' and target is not null and public._admin_level(target) = 'owner' then
    raise exception 'Hlavního admina zablokovat nejde.';
  end if;
  if p_action = 'hide' then
    if p_kind = 'post' then
      update public.posts set hidden_at = now(), hidden_reason = why where id = p_id;
    elsif p_kind = 'comment' then
      update public.post_comments set hidden_at = now(), hidden_reason = why where id = p_id;
    elsif p_kind = 'message' then
      update public.dm_messages set hidden_at = now(), hidden_reason = why where id = p_id;
      update public.dm_threads set last_at = last_at where id = (select thread_id from public.dm_messages where id = p_id);
    elsif p_kind = 'group' then
      update public.groups set hidden_at = now() where id = p_id;
    end if;
  elsif p_action = 'ban' and target is not null then
    update public.profiles set banned_at = now() where id = target;
  end if;
  update public.reports
     set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end,
         resolution = p_action || coalesce(': ' || why, ''), resolved_at = now()
   where target_kind = p_kind and target_id = p_id and status = 'open';
  if p_action in ('hide', 'ban') and target is not null then
    select coalesce(lang, 'cs') into L from public.profiles where id = target;
    perform public._notify(target, 'social',
      case p_action when 'hide' then public._l(L, 'Obsah skrytý moderátorem', 'Content hidden by a moderator', 'Вміст приховано модератором', 'Контент скрыт модератором')
                    else public._l(L, 'Účet v komunitě zablokovaný', 'Community account blocked', 'Акаунт у спільноті заблоковано', 'Аккаунт в сообществе заблокирован') end,
      coalesce(why, public._l(L, 'Porušení pravidel komunity.', 'Breach of the community rules.', 'Порушення правил спільноти.', 'Нарушение правил сообщества.')),
      '/friends');
  end if;
end $$;

-- ---------- oprávnění ----------
revoke execute on function public._group_role(uuid, uuid), public._group_visible(uuid, uuid), public._new_group_code(),
  public._group_fix_owner(), public._group_row(uuid, public.groups) from public, anon, authenticated;
revoke execute on function
  public.create_group(text, text, text, text), public.update_group(uuid, text, text, text, text), public.delete_group(uuid),
  public.groups_list(text), public.group_get(uuid), public.group_join(uuid), public.group_join_code(text), public.group_leave(uuid),
  public.group_members_list(uuid), public.group_set_role(uuid, uuid, text), public.group_kick(uuid, uuid),
  public.group_set_ranking(uuid, boolean), public.group_new_code(uuid), public.group_feed(uuid, timestamptz),
  public.group_ranking(uuid, text, text), public.create_post(text, text, uuid, text, text, text[], uuid, uuid),
  public.group_cancel_request(uuid), public.group_requests_list(uuid), public.group_request_answer(uuid, uuid, boolean)
  from public, anon;
grant execute on function
  public.create_group(text, text, text, text), public.update_group(uuid, text, text, text, text), public.delete_group(uuid),
  public.groups_list(text), public.group_get(uuid), public.group_join(uuid), public.group_join_code(text), public.group_leave(uuid),
  public.group_members_list(uuid), public.group_set_role(uuid, uuid, text), public.group_kick(uuid, uuid),
  public.group_set_ranking(uuid, boolean), public.group_new_code(uuid), public.group_feed(uuid, timestamptz),
  public.group_ranking(uuid, text, text), public.create_post(text, text, uuid, text, text, text[], uuid, uuid),
  public.group_cancel_request(uuid), public.group_requests_list(uuid), public.group_request_answer(uuid, uuid, boolean)
  to authenticated;
