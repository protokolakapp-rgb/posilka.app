-- Fáze 8: strom dovedností (modul Gamifikace). Rozhodnutí Nezmy (9. 12. 2026): volné body, přerozdělení 1× za 30 dní zdarma.
-- Body: 1 za každých 200 XP (z xp_events). 5 větví × 5 políček za 1–5 bodů, po řadě. Odměny jsou jen vzhled a tituly,
-- žádné XP ani výhoda v žebříčku. Poslední políčko větve chce i skutečný výkon (_skill_gate).

create table if not exists public.skill_nodes (
  key    text primary key,
  branch text not null check (branch in ('str', 'end', 'dis', 'nut', 'con')),
  tier   int  not null check (tier between 1 and 5),
  cost   int  not null check (cost > 0),
  reward text not null,                       -- klíč předmětu (cosmetics) nebo 'title:<klíč>'
  unique (branch, tier)
);
alter table public.skill_nodes enable row level security;
revoke all on public.skill_nodes from anon;
grant select on public.skill_nodes to authenticated;
drop policy if exists "skill_nodes: read" on public.skill_nodes;
create policy "skill_nodes: read" on public.skill_nodes for select to authenticated using (true);

insert into public.skill_nodes (key, branch, tier, cost, reward) values
  ('str_1', 'str', 1, 1, 'bg_str'), ('str_2', 'str', 2, 2, 'title:sk_str'), ('str_3', 'str', 3, 3, 'acc_str'), ('str_4', 'str', 4, 4, 'top_str'), ('str_5', 'str', 5, 5, 'title:master_str'),
  ('end_1', 'end', 1, 1, 'bg_end'), ('end_2', 'end', 2, 2, 'title:sk_end'), ('end_3', 'end', 3, 3, 'acc_end'), ('end_4', 'end', 4, 4, 'top_end'), ('end_5', 'end', 5, 5, 'title:master_end'),
  ('dis_1', 'dis', 1, 1, 'bg_dis'), ('dis_2', 'dis', 2, 2, 'title:sk_dis'), ('dis_3', 'dis', 3, 3, 'acc_dis'), ('dis_4', 'dis', 4, 4, 'top_dis'), ('dis_5', 'dis', 5, 5, 'title:master_dis'),
  ('nut_1', 'nut', 1, 1, 'bg_nut'), ('nut_2', 'nut', 2, 2, 'title:sk_nut'), ('nut_3', 'nut', 3, 3, 'acc_nut'), ('nut_4', 'nut', 4, 4, 'top_nut'), ('nut_5', 'nut', 5, 5, 'title:master_nut'),
  ('con_1', 'con', 1, 1, 'bg_con'), ('con_2', 'con', 2, 2, 'title:sk_con'), ('con_3', 'con', 3, 3, 'acc_con'), ('con_4', 'con', 4, 4, 'top_con'), ('con_5', 'con', 5, 5, 'title:master_con')
on conflict (key) do update set branch = excluded.branch, tier = excluded.tier, cost = excluded.cost, reward = excluded.reward;

-- Předměty ze stromu: nejdou koupit, odemyká je políčko
alter table public.cosmetics add column if not exists skill_node text references public.skill_nodes (key);
insert into public.cosmetics (key, slot, price, min_level, sort, skill_node) values
  ('bg_str', 'bg', 0, 1, 20, 'str_1'), ('bg_end', 'bg', 0, 1, 21, 'end_1'), ('bg_dis', 'bg', 0, 1, 22, 'dis_1'), ('bg_nut', 'bg', 0, 1, 23, 'nut_1'), ('bg_con', 'bg', 0, 1, 24, 'con_1'),
  ('acc_str', 'acc', 0, 1, 20, 'str_3'), ('acc_end', 'acc', 0, 1, 21, 'end_3'), ('acc_dis', 'acc', 0, 1, 22, 'dis_3'), ('acc_nut', 'acc', 0, 1, 23, 'nut_3'), ('acc_con', 'acc', 0, 1, 24, 'con_3'),
  ('top_str', 'top', 0, 1, 20, 'str_4'), ('top_end', 'top', 0, 1, 21, 'end_4'), ('top_dis', 'top', 0, 1, 22, 'dis_4'), ('top_nut', 'top', 0, 1, 23, 'nut_4'), ('top_con', 'top', 0, 1, 24, 'con_4')
on conflict (key) do update set slot = excluded.slot, price = excluded.price, min_level = excluded.min_level, sort = excluded.sort, skill_node = excluded.skill_node;

create table if not exists public.skills_owned (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  node       text not null references public.skill_nodes (key) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, node)
);
alter table public.skills_owned enable row level security;
revoke all on public.skills_owned from anon, authenticated;
alter table public.profiles add column if not exists skills_reset_at timestamptz;

-- ---------- body ----------
create or replace function public._skill_points(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with x as (select coalesce(sum(xp), 0)::int as xp from public.xp_events(p_user)),
       s as (select coalesce(sum(n.cost), 0)::int as spent from public.skills_owned o join public.skill_nodes n on n.key = o.node where o.user_id = p_user)
  select jsonb_build_object('xp', x.xp, 'earned', x.xp / 200, 'spent', s.spent, 'free', x.xp / 200 - s.spent, 'next_in', 200 - x.xp % 200)
  from x, s;
$$;

-- Poslední políčko větve: skutečný výkon
create or replace function public._skill_gate(p_user uuid, p_branch text)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_branch
    when 'str' then exists (select 1 from public.achievements_earned where client_id = p_user and key = 'tonnage' and tier >= 3)          -- 100 t celkem
    when 'end' then exists (select 1 from public.achievements_earned where client_id = p_user and key = 'workouts_total' and tier >= 2)   -- 50 tréninků
    when 'dis' then (select count(*) from public.quests where client_id = p_user and completed_at is not null) >= 30                      -- 30 splněných úkolů
    when 'nut' then exists (select 1 from public.achievements_earned where client_id = p_user and key = 'food_streak' and tier >= 3)      -- 30 dní jídla v řadě
    when 'con' then exists (select 1 from public.achievements_earned where client_id = p_user and key = 'streak_weeks' and tier >= 3)     -- série 8 týdnů
    else false end;
$$;

create or replace function public._skills_state(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public._skill_points(p_user) || jsonb_build_object(
    'owned', coalesce((select jsonb_agg(node order by node) from public.skills_owned where user_id = p_user), '[]'::jsonb),
    'gates', jsonb_build_object('str', public._skill_gate(p_user, 'str'), 'end', public._skill_gate(p_user, 'end'), 'dis', public._skill_gate(p_user, 'dis'),
                                'nut', public._skill_gate(p_user, 'nut'), 'con', public._skill_gate(p_user, 'con')),
    'quests_done', (select count(*) from public.quests where client_id = p_user and completed_at is not null),
    'reset_at', (select skills_reset_at from public.profiles where id = p_user),
    'can_reset', coalesce((select skills_reset_at from public.profiles where id = p_user) < now() - interval '30 days', true));
$$;

create or replace function public.my_skills()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  return public._skills_state(me);
end $$;

create or replace function public.skill_unlock(p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  n public.skill_nodes;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('gamification', me) then raise exception 'Gamifikace je vypnutá.'; end if;
  perform pg_advisory_xact_lock(hashtext('skills:' || me::text));
  select * into n from public.skill_nodes where key = p_key;
  if not found then raise exception 'Políčko nenalezeno.'; end if;
  if exists (select 1 from public.skills_owned where user_id = me and node = p_key) then return public._skills_state(me); end if;
  if n.tier > 1 and not exists (select 1 from public.skills_owned o join public.skill_nodes p on p.key = o.node
                                 where o.user_id = me and p.branch = n.branch and p.tier = n.tier - 1) then
    raise exception 'Nejdřív odemkni předchozí políčko.';
  end if;
  if n.tier = 5 and not public._skill_gate(me, n.branch) then raise exception 'Na mistrovské políčko ti ještě chybí výkon.'; end if;
  if (public._skill_points(me) ->> 'free')::int < n.cost then raise exception 'Nemáš dost bodů.'; end if;
  insert into public.skills_owned (user_id, node) values (me, p_key);
  return public._skills_state(me);
end $$;

-- Přerozdělení: 1× za 30 dní; vrátí body, sundá předměty a titul ze stromu
create or replace function public.skill_reset()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p public.profiles;
  look jsonb;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  perform pg_advisory_xact_lock(hashtext('skills:' || me::text));
  select * into p from public.profiles where id = me;
  if p.skills_reset_at > now() - interval '30 days' then
    raise exception 'Přerozdělit půjde zase %', to_char(p.skills_reset_at + interval '30 days', 'FMDD. FMMM.');
  end if;
  if not exists (select 1 from public.skills_owned where user_id = me) then raise exception 'Nemáš co přerozdělit.'; end if;
  delete from public.skills_owned where user_id = me;
  look := p.avatar_look;
  if look is not null then
    if exists (select 1 from public.cosmetics where key = look ->> 'bg' and skill_node is not null) then look := look || '{"bg": "bg_plain"}'; end if;
    if exists (select 1 from public.cosmetics where key = look ->> 'top' and skill_node is not null) then look := look || '{"top": "top_tee"}'; end if;
    if exists (select 1 from public.cosmetics where key = look ->> 'acc' and skill_node is not null) then look := look || '{"acc": "acc_none"}'; end if;
  end if;
  update public.profiles set skills_reset_at = now(), avatar_look = look,
         title = case when title like 'sk\_%' or title like 'master\_%' then null else title end
   where id = me;
  return public._skills_state(me);
end $$;

-- Strom člověka na profilu (stejné soukromí jako úroveň)
create or replace function public.skill_levels(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if not (p_user = me or (public._social_ready(p_user) and not public._blocked(me, p_user) and public._can_see(me, p_user, 'level')))
     or not public.module_on('gamification', p_user) then
    return null;
  end if;
  return (select jsonb_object_agg(b, coalesce((select max(n.tier) from public.skills_owned o join public.skill_nodes n on n.key = o.node
                                                 where o.user_id = p_user and n.branch = b), 0))
            from unnest(array['str', 'end', 'dis', 'nut', 'con']) b);
end $$;

-- ---------- peněženka a postava: předměty ze stromu ----------
create or replace function public._wallet(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with x as (select coalesce(sum(xp), 0)::int as xp from public.xp_events(p_user)),
       s as (select coalesce(sum(price), 0)::int as spent from public.cosmetics_owned where user_id = p_user)
  select jsonb_build_object(
    'xp', x.xp, 'earned', x.xp / 10, 'spent', s.spent, 'iron', x.xp / 10 - s.spent, 'level', public._level_of(x.xp),
    'owned', coalesce((select jsonb_agg(key) from public.cosmetics_owned where user_id = p_user), '[]'::jsonb),
    'skills', coalesce((select jsonb_agg(node) from public.skills_owned where user_id = p_user), '[]'::jsonb),
    'look', (select avatar_look from public.profiles where id = p_user))
  from x, s;
$$;

create or replace function public.buy_cosmetic(p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c public.cosmetics;
  w jsonb;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('gamification', me) then raise exception 'Gamifikace je vypnutá.'; end if;
  perform pg_advisory_xact_lock(hashtext('cosmetics:' || me::text));
  select * into c from public.cosmetics where key = p_key;
  if not found then raise exception 'Předmět nenalezen.'; end if;
  if c.skill_node is not null then raise exception 'Tohle se odemyká ve stromu dovedností.'; end if;
  if c.price = 0 or exists (select 1 from public.cosmetics_owned where user_id = me and key = p_key) then
    return public._wallet(me);
  end if;
  w := public._wallet(me);
  if (w ->> 'level')::int < c.min_level then raise exception 'Tohle se odemkne na úrovni %.', c.min_level; end if;
  if (w ->> 'iron')::int < c.price then raise exception 'Nemáš dost železa.'; end if;
  insert into public.cosmetics_owned (user_id, key, price) values (me, p_key, c.price);
  return public._wallet(me);
end $$;

create or replace function public.set_avatar_look(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  lvl int;
  k text;
  v text;
  c public.cosmetics;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if p is null or p = 'null'::jsonb then
    update public.profiles set avatar_look = null where id = me;
    return public._wallet(me);
  end if;
  lvl := (public._wallet(me) ->> 'level')::int;
  for k, v in select key, value #>> '{}' from jsonb_each(p) loop
    select * into c from public.cosmetics where key = v;
    if not found or c.slot <> k then raise exception 'Neplatný vzhled postavy.'; end if;
    if not (case when c.skill_node is not null
                 then exists (select 1 from public.skills_owned where user_id = me and node = c.skill_node)
                 else (c.price = 0 and c.min_level <= lvl)
                      or exists (select 1 from public.cosmetics_owned where user_id = me and key = v) end) then
      raise exception 'Tohle ještě nemáš odemčené.';
    end if;
  end loop;
  if not (p ? 'skin' and p ? 'hair' and p ? 'top' and p ? 'bg') then raise exception 'Neplatný vzhled postavy.'; end if;
  update public.profiles set avatar_look = p where id = me;
  return public._wallet(me);
end $$;

-- ---------- tituly: přidané tituly ze stromu ----------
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
  out := out || coalesce((select array_agg(substr(n.reward, 7) order by n.branch, n.tier)
                            from public.skills_owned o join public.skill_nodes n on n.key = o.node
                           where o.user_id = p_user and n.reward like 'title:%'), '{}');
  return out;
end $$;

revoke execute on function public._skill_points(uuid), public._skill_gate(uuid, text), public._skills_state(uuid) from public, anon, authenticated;
revoke execute on function public.my_skills(), public.skill_unlock(text), public.skill_reset(), public.skill_levels(uuid) from public, anon;
grant execute on function public.my_skills(), public.skill_unlock(text), public.skill_reset(), public.skill_levels(uuid) to authenticated;
