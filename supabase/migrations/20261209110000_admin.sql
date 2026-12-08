-- Admin režim: vlastník (owner) je nad ostatními adminy.
--   owner: všechno + moduly aplikace + jmenování a odebírání adminů + e-maily uživatelů
--   admin: moderování, sezóny, uživatelé a statistiky, blokování / odblokování (ne adminů)
-- Vlastníka nastavuje jen databáze (Supabase → Table editor → app_admins → level = owner), ne aplikace.

alter table public.app_admins add column if not exists level text not null default 'admin';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_admins_level_check') then
    alter table public.app_admins add constraint app_admins_level_check check (level in ('owner', 'admin'));
  end if;
end $$;

create or replace function public._admin_level(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select level from public.app_admins where user_id = p_user;
$$;
revoke execute on function public._admin_level(uuid) from public, anon, authenticated;

create or replace function public._require_owner()
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or public._admin_level(auth.uid()) is distinct from 'owner' then
    raise exception 'Jen pro hlavního admina.';
  end if;
  return auth.uid();
end $$;
revoke execute on function public._require_owner() from public, anon, authenticated;

-- Moje admin úroveň: owner / admin / null
create or replace function public.my_admin()
returns text language sql stable security definer set search_path = public as $$
  select public._admin_level(auth.uid());
$$;
revoke execute on function public.my_admin() from public, anon;
grant execute on function public.my_admin() to authenticated;

-- ---------- statistiky ----------
create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'clients', (select count(*) from public.profiles where role = 'client'),
    'trainers', (select count(*) from public.profiles where role = 'trainer'),
    'new_7', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'active_7', (select count(distinct client_id) from public.workouts where created_at > now() - interval '7 days'),
    'active_30', (select count(distinct client_id) from public.workouts where created_at > now() - interval '30 days'),
    'workouts_7', (select count(*) from public.workouts where created_at > now() - interval '7 days'),
    'community', (select count(*) from public.profiles where social_ok_at is not null and nick is not null),
    'posts_7', (select count(*) from public.posts where created_at > now() - interval '7 days'),
    'friendships', (select count(*) from public.friendships where status = 'accepted'),
    'open_reports', (select count(*) from public.reports where status = 'open'),
    'banned', (select count(*) from public.profiles where banned_at is not null),
    'admins', (select count(*) from public.app_admins),
    'season_members', (select count(*) from public.season_members sm join public.seasons s on s.id = sm.season_id
                        where s.starts_on <= public._today() and s.ends_on >= public._today()));
end $$;

-- ---------- uživatelé ----------
create or replace function public.admin_users(p_q text)
returns table (id uuid, name text, nick text, role text, created_at timestamptz, last_workout date, workouts int,
               community boolean, banned boolean, admin text, email text)
language plpgsql stable security definer set search_path = public, auth as $$
declare
  me uuid := public._require_admin();
  owner boolean := public._admin_level(me) = 'owner';
  q text := lower(trim(coalesce(p_q, '')));
begin
  return query
    select p.id, p.name, p.nick, p.role, p.created_at,
           (select max(w.date) from public.workouts w where w.client_id = p.id),
           (select count(*)::int from public.workouts w where w.client_id = p.id),
           p.social_ok_at is not null, p.banned_at is not null, public._admin_level(p.id),
           case when owner then (select u.email::text from auth.users u where u.id = p.id) end
      from public.profiles p
     where q = '' or lower(p.name) like '%' || q || '%' or lower(coalesce(p.nick, '')) like '%' || q || '%'
        or (owner and exists (select 1 from auth.users u where u.id = p.id and lower(u.email) like '%' || q || '%'))
     order by p.created_at desc
     limit 50;
end $$;

-- Zablokovat / odblokovat účet v komunitě. Admin nemůže blokovat adminy; nikdo nemůže zablokovat vlastníka ani sebe.
create or replace function public.admin_set_ban(p_user uuid, p_banned boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_admin();
  target text := public._admin_level(p_user);
begin
  if p_user = me then raise exception 'Sám sebe zablokovat nejde.'; end if;
  if target = 'owner' or (target = 'admin' and public._admin_level(me) <> 'owner') then
    raise exception 'Tenhle účet může zablokovat jen hlavní admin.';
  end if;
  update public.profiles set banned_at = case when p_banned then coalesce(banned_at, now()) end where id = p_user;
end $$;

-- Jmenovat / odebrat admina (jen vlastník; vlastníka ani sebe měnit nejde)
create or replace function public.admin_set_admin(p_user uuid, p_admin boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_owner();
begin
  if p_user = me or public._admin_level(p_user) = 'owner' then raise exception 'Hlavního admina měnit nejde.'; end if;
  if p_admin then
    insert into public.app_admins (user_id, level) values (p_user, 'admin') on conflict (user_id) do nothing;
  else
    delete from public.app_admins where user_id = p_user and level = 'admin';
  end if;
end $$;

-- ---------- moduly aplikace (jen vlastník) ----------
create or replace function public.admin_set_module(p_key text, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_owner();
  update public.app_modules set enabled = p_enabled where key = p_key;
  if not found then raise exception 'Neznámý modul.'; end if;
end $$;

-- ---------- sezóny ----------
create or replace function public.admin_seasons()
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return query
    select jsonb_build_object('id', s.id, 'key', s.key, 'title', s.title, 'description', s.description, 'icon', s.icon,
             'starts_on', s.starts_on, 'ends_on', s.ends_on,
             'members', (select count(*) from public.season_members m where m.season_id = s.id),
             'finished', (select count(*) from public.season_members m where m.season_id = s.id and m.completed_at is not null),
             'goals', (select coalesce(jsonb_agg(jsonb_build_object('metric', g.metric, 'target', g.target) order by g.pos), '[]'::jsonb)
                         from public.season_goals g where g.season_id = s.id))
      from public.seasons s order by s.starts_on desc;
end $$;

-- Uloží sezónu: {id?, key, title:{cs,en,uk,ru}, description:{…}, icon, starts_on, ends_on, goals:[{metric,target}]}
create or replace function public.admin_save_season(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  sid uuid := nullif(p ->> 'id', '')::uuid;
  t jsonb := coalesce(p -> 'title', '{}'::jsonb);
  d jsonb := coalesce(p -> 'description', '{}'::jsonb);
  s date := (p ->> 'starts_on')::date;
  e date := (p ->> 'ends_on')::date;
  g jsonb;
  i int := 0;
begin
  perform public._require_admin();
  if coalesce(trim(t ->> 'cs'), '') = '' then raise exception 'Sezóna musí mít český název.'; end if;
  if s is null or e is null or e < s then raise exception 'Zkontroluj datum začátku a konce.'; end if;
  if e - s > 366 then raise exception 'Sezóna může trvat nejvýš rok.'; end if;
  if jsonb_array_length(coalesce(p -> 'goals', '[]'::jsonb)) not between 1 and 5 then raise exception 'Sezóna potřebuje 1 až 5 cílů.'; end if;
  for g in select * from jsonb_array_elements(p -> 'goals') loop
    if g ->> 'metric' not in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage')
       or coalesce((g ->> 'target')::numeric, 0) <= 0 then
      raise exception 'Každý cíl potřebuje druh a kladné číslo.';
    end if;
  end loop;
  if sid is null then
    insert into public.seasons (key, title, description, icon, starts_on, ends_on)
    values (coalesce(nullif(p ->> 'key', ''), 'season_' || to_char(s, 'YYYYMMDD') || '_' || substr(md5(random()::text), 1, 4)),
            t, d, coalesce(nullif(p ->> 'icon', ''), 'snow'), s, e)
    returning id into sid;
  else
    update public.seasons set title = t, description = d, icon = coalesce(nullif(p ->> 'icon', ''), icon), starts_on = s, ends_on = e
     where id = sid;
    if not found then raise exception 'Sezóna nenalezena.'; end if;
    delete from public.season_goals where season_id = sid;
  end if;
  for g in select * from jsonb_array_elements(p -> 'goals') loop
    i := i + 1;
    insert into public.season_goals (season_id, pos, metric, target) values (sid, i, g ->> 'metric', (g ->> 'target')::numeric);
  end loop;
  return sid;
end $$;

-- Smazat jde jen sezónu, ve které ještě nikdo není (jinak by lidem zmizel postup)
create or replace function public.admin_delete_season(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if exists (select 1 from public.season_members where season_id = p_id) then
    raise exception 'V sezóně už jsou lidé – smazat ji nejde, jen upravit.';
  end if;
  delete from public.seasons where id = p_id;
end $$;

revoke execute on function public.admin_stats(), public.admin_users(text), public.admin_set_ban(uuid, boolean),
  public.admin_set_admin(uuid, boolean), public.admin_set_module(text, boolean), public.admin_seasons(),
  public.admin_save_season(jsonb), public.admin_delete_season(uuid)
  from public, anon;
grant execute on function public.admin_stats(), public.admin_users(text), public.admin_set_ban(uuid, boolean),
  public.admin_set_admin(uuid, boolean), public.admin_set_module(text, boolean), public.admin_seasons(),
  public.admin_save_season(jsonb), public.admin_delete_season(uuid)
  to authenticated;
