-- Fáze 4b (modul Gamifikace): vzácnost odznaků a tituly u jména.

-- ---------- vzácnost ----------
-- Kolik aktivních sportovců (aspoň 1 trénink, gamifikace zapnutá) má odznak v dané úrovni.
-- Jen souhrnná čísla – nic o konkrétních lidech.
create or replace function public.badge_rarity()
returns table (key text, tier int, holders int, base int, pct numeric)
language sql stable security definer set search_path = public as $$
  with active as (
    select p.id from public.profiles p
     where p.role = 'client' and public.module_on('gamification', p.id)
       and exists (select 1 from public.workouts w where w.client_id = p.id)
  ),
  b as (select count(*)::int as n from active)
  select e.key, e.tier, count(distinct e.client_id)::int, b.n,
         case when b.n > 0 then round(count(distinct e.client_id) * 100.0 / b.n, 1) else 0 end
    from public.achievements_earned e join active a on a.id = e.client_id, b
   where e.key not in ('kudos', 'goal_done', 'challenge')
   group by e.key, e.tier, b.n;
$$;
revoke execute on function public.badge_rarity() from public, anon;
grant execute on function public.badge_rarity() to authenticated;

-- ---------- tituly ----------
alter table public.profiles add column if not exists title text;

-- Úroveň podle XP (stejné hranice jako LEVELS v aplikaci)
create or replace function public._level_of(p_xp int)
returns int language sql immutable as $$
  select case when p_xp >= 20000 then 7 when p_xp >= 10000 then 6 when p_xp >= 5000 then 5
              when p_xp >= 2500 then 4 when p_xp >= 1000 then 3 when p_xp >= 300 then 2 else 1 end;
$$;

-- Nejvyšší úroveň odznaku dosažená?
create or replace function public._has_top(p_user uuid, p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.achievements_earned e
                  where e.client_id = p_user and e.key = p_key
                    and e.tier >= (select count(*) from public.achievement_tiers t where t.key = p_key));
$$;

-- Tituly, které má člověk odemčené (klíče; názvy jsou v aplikaci)
create or replace function public._titles_for(p_user uuid)
returns text[] language plpgsql stable security definer set search_path = public as $$
declare
  lv int := public._level_of(coalesce((public._xp(p_user) ->> 'total')::int, 0));
  out text[] := '{}';
  i int;
begin
  for i in 2 .. lv loop out := out || ('level_' || i); end loop;
  if public._has_top(p_user, 'streak_weeks') then out := out || 'tireless'::text; end if;
  if public._has_top(p_user, 'tonnage') then out := out || 'tonner'::text; end if;
  if public._has_top(p_user, 'records') then out := out || 'record_breaker'::text; end if;
  if public._has_top(p_user, 'strength_ratio') then out := out || 'strongman'::text; end if;
  if public._has_top(p_user, 'workouts_total') then out := out || 'grinder'::text; end if;
  if public._has_top(p_user, 'variety') then out := out || 'all_rounder'::text; end if;
  if public._has_top(p_user, 'food_streak') then out := out || 'food_master'::text; end if;
  if public._has_top(p_user, 'weekend_warrior') then out := out || 'weekend_warrior'::text; end if;
  if exists (select 1 from public.achievements_earned where client_id = p_user and key = 'comeback') then out := out || 'comeback'::text; end if;
  if exists (select 1 from public.achievements_earned where client_id = p_user and key = 'new_year') then out := out || 'new_year'::text; end if;
  if (select count(*) from public.group_challenge_members where user_id = p_user and completed_at is not null) >= 5 then
    out := out || 'challenger'::text;
  end if;
  if (select count(*) from public.friendships where (requester = p_user or addressee = p_user) and status = 'accepted') >= 10 then
    out := out || 'buddy'::text;
  end if;
  return out;
end $$;
revoke execute on function public._titles_for(uuid) from public, anon, authenticated;

-- Titul, který se ukazuje u jména (jen když ho má odemčený a gamifikaci zapnutou)
create or replace function public._shown_title(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when p.title is not null and public.module_on('gamification', p.id) and p.title = any (public._titles_for(p.id))
              then p.title end
    from public.profiles p where p.id = p_user;
$$;
revoke execute on function public._shown_title(uuid) from public, anon, authenticated;

create or replace function public.my_titles()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  return jsonb_build_object('available', to_jsonb(public._titles_for(me)),
                            'current', (select title from public.profiles where id = me));
end $$;

create or replace function public.set_title(p_key text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if p_key is not null and not (p_key = any (public._titles_for(me))) then raise exception 'Tenhle titul ještě nemáš odemčený.'; end if;
  update public.profiles set title = p_key where id = me;
end $$;
revoke execute on function public.my_titles(), public.set_title(text) from public, anon;
grant execute on function public.my_titles(), public.set_title(text) to authenticated;

-- ---------- titul u jména: profil, příspěvky, žebříček ----------
create or replace function public.person_profile(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public._person_profile_base(p_id)
         || jsonb_build_object('avatar', (select avatar_path from public.profiles where id = p_id),
                               'title', public._shown_title(p_id));
$$;

create or replace function public._post_row(p_me uuid, p public.posts)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'author_id', p.author_id, 'nick', a.nick, 'name', a.name, 'avatar', a.avatar_path,
    'title', public._shown_title(p.author_id),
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

drop function if exists public.ranking(text, text, text);
create or replace function public.ranking(p_scope text, p_period text, p_category text)
returns table (rank int, user_id uuid, nick text, name text, avatar text, value numeric, me boolean, title text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := public._require_social();
  d date := public._today();
  f date := case when p_period = 'week' then public._week_of(d) else date_trunc('month', d)::date end;
  mine text;
begin
  if p_category not in ('xp', 'workouts', 'active_days', 'progress') then raise exception 'Neznámá volba.'; end if;
  select ranking into mine from public.profiles where id = v_me;
  if mine = 'off' then return; end if;
  return query
    with people as (
      select p.id, p.nick, p.name, p.avatar_path
        from public.profiles p
       where (p.id = v_me
              or (p_scope = 'public' and mine = 'public' and p.ranking = 'public')
              or (p_scope <> 'public' and p.ranking in ('friends', 'public') and public._relation(v_me, p.id) = 'friend'))
         and public._social_ready(p.id) and not public._blocked(v_me, p.id)
         and (p_category <> 'xp' or public.module_on('gamification', p.id))
    ),
    vals as (select pe.*, public._rank_value(pe.id, p_category, case when p_period = 'week' then 'week' else 'month' end, f, d) as v from people pe),
    ranked as (
      select (rank() over (order by v.v desc))::int as r, v.* from vals v where v.v is not null and (v.v > 0 or v.id = v_me)
    )
    select r.r, r.id, r.nick, r.name, r.avatar_path, r.v, r.id = v_me, public._shown_title(r.id)
      from ranked r
     where r.r <= 50 or r.id = v_me
     order by r.r, r.nick;
end $$;
revoke execute on function public.ranking(text, text, text) from public, anon;
grant execute on function public.ranking(text, text, text) to authenticated;
