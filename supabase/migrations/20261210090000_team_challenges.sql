-- Fáze 7b: týmové výzvy skupin.
--  • goal   = společný cíl skupiny (součet všech členů, např. 100 tréninků za měsíc)
--  • battle = skupina proti skupině (správce vyzve, správce druhé skupiny přijme); vyhrává vyšší PRŮMĚR na člena
-- Ukazatele stejné jako u výzev mezi přáteli (_metric_value). Zakládá jen správce skupiny. Vše přes funkce.

create table if not exists public.team_challenges (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('goal', 'battle')),
  group_a      uuid not null references public.groups (id) on delete cascade,
  group_b      uuid references public.groups (id) on delete cascade,
  title        text not null check (length(trim(title)) between 3 and 60),
  metric       text not null check (metric in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage')),
  target       numeric check (target is null or target > 0),
  starts_on    date not null,
  ends_on      date not null,
  status       text not null default 'active' check (status in ('pending', 'active', 'declined', 'cancelled')),
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  completed_at timestamptz,                        -- společný cíl splněn
  check (ends_on >= starts_on),
  check ((kind = 'goal' and group_b is null and target is not null) or (kind = 'battle' and group_b is not null and group_b <> group_a))
);
create index if not exists team_challenges_a_idx on public.team_challenges (group_a, ends_on desc);
create index if not exists team_challenges_b_idx on public.team_challenges (group_b, ends_on desc);
alter table public.team_challenges enable row level security;
revoke all on public.team_challenges from anon, authenticated;

create or replace function public._is_group_admin(p_group uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public._group_role(p_group, p_user), '') in ('owner', 'admin');
$$;

-- Součet a počet členů skupiny pro výzvu (do dneška nebo do konce)
create or replace function public._team_score(p_group uuid, c public.team_challenges)
returns jsonb language sql stable security definer set search_path = public as $$
  with m as (
    select gm.user_id, public._metric_value(gm.user_id, c.metric, c.starts_on, least(c.ends_on, public._today())) as v
      from public.group_members gm where gm.group_id = p_group and public._social_ready(gm.user_id)
  )
  select jsonb_build_object(
    'total', coalesce(sum(v), 0), 'members', count(*),
    'avg', case when count(*) > 0 then round(coalesce(sum(v), 0) / count(*), 1) else 0 end)
  from m;
$$;

create or replace function public._team_row(p_me uuid, c public.team_challenges)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'kind', c.kind, 'title', c.title, 'metric', c.metric, 'target', c.target,
    'starts_on', c.starts_on, 'ends_on', c.ends_on, 'status', c.status, 'completed_at', c.completed_at,
    'a', jsonb_build_object('id', ga.id, 'name', ga.name, 'icon', ga.icon) || case when c.status in ('active') then public._team_score(ga.id, c) else '{}'::jsonb end,
    'b', case when gb.id is not null then jsonb_build_object('id', gb.id, 'name', gb.name, 'icon', gb.icon)
                || case when c.status = 'active' then public._team_score(gb.id, c) else '{}'::jsonb end end,
    'my_side', case when public._group_role(c.group_a, p_me) is not null then 'a'
                    when c.group_b is not null and public._group_role(c.group_b, p_me) is not null then 'b' end,
    'admin_a', public._is_group_admin(c.group_a, p_me),
    'admin_b', c.group_b is not null and public._is_group_admin(c.group_b, p_me))
  from public.groups ga left join public.groups gb on gb.id = c.group_b
  where ga.id = c.group_a;
$$;

-- Splněný společný cíl si zapamatovat (kvůli „splněno“ i po konci)
create or replace function public._team_check(c public.team_challenges)
returns void language plpgsql security definer set search_path = public as $$
begin
  if c.kind = 'goal' and c.status = 'active' and c.completed_at is null
     and (public._team_score(c.group_a, c) ->> 'total')::numeric >= c.target then
    update public.team_challenges set completed_at = now() where id = c.id;
  end if;
end $$;

-- ---------- založení ----------
create or replace function public.team_create(p_group uuid, p_kind text, p_other uuid, p_title text, p_metric text,
                                              p_target numeric, p_starts date, p_days int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  t text := public._clean_text(p_title, 60);
  id uuid;
  who text;
  a record;
  ga public.groups;
begin
  if not public._is_group_admin(p_group, me) then raise exception 'Týmovou výzvu zakládá jen správce skupiny.'; end if;
  if p_kind not in ('goal', 'battle') then raise exception 'Neznámá volba.'; end if;
  if t is null or length(t) < 3 then raise exception 'Název výzvy musí mít aspoň 3 znaky.'; end if;
  if p_metric not in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage') then raise exception 'Neznámá volba.'; end if;
  if p_starts is null or p_starts < public._today() or p_starts > public._today() + 14 then raise exception 'Začátek může být dnes až za 14 dní.'; end if;
  if p_days is null or p_days < 3 or p_days > 60 then raise exception 'Výzva může trvat 3 až 60 dní.'; end if;
  if (select count(*) from public.team_challenges
       where (group_a = p_group or group_b = p_group) and status in ('pending', 'active') and ends_on >= public._today()) >= 3 then
    raise exception 'Skupina může mít nejvýš 3 běžící týmové výzvy.';
  end if;
  select * into ga from public.groups where groups.id = p_group;
  if ga.hidden_at is not null then raise exception 'Skupina nenalezena.'; end if;
  if p_kind = 'goal' then
    if p_target is null or p_target <= 0 or p_target > 10000000 then raise exception 'Zadej cíl výzvy.'; end if;
    insert into public.team_challenges (kind, group_a, title, metric, target, starts_on, ends_on, created_by)
    values ('goal', p_group, t, p_metric, p_target, p_starts, p_starts + p_days - 1, me) returning team_challenges.id into id;
  else
    if p_other is null or p_other = p_group or not public._group_visible(p_other, me)
       or exists (select 1 from public.groups where groups.id = p_other and hidden_at is not null) then
      raise exception 'Skupina nenalezena.';
    end if;
    insert into public.team_challenges (kind, group_a, group_b, title, metric, starts_on, ends_on, status, created_by)
    values ('battle', p_group, p_other, t, p_metric, p_starts, p_starts + p_days - 1,
            case when public._is_group_admin(p_other, me) then 'active' else 'pending' end, me)
    returning team_challenges.id into id;
    -- správcům druhé skupiny upozornění
    for a in select m.user_id, coalesce(p.lang, 'cs') as l from public.group_members m join public.profiles p on p.id = m.user_id
              where m.group_id = p_other and m.role in ('owner', 'admin') and m.user_id <> me loop
      perform public._notify(a.user_id, 'social',
        public._l(a.l, 'Výzva pro vaši skupinu', 'A challenge for your group', 'Виклик для вашої групи', 'Вызов для вашей группы'),
        ga.name || ' → ' || t, '/team/' || id);
    end loop;
  end if;
  return id;
end $$;

-- Správce vyzvané skupiny: přijmout / odmítnout
create or replace function public.team_answer(p_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  c public.team_challenges;
  a record;
  gb text;
begin
  select * into c from public.team_challenges where id = p_id;
  if not found or c.kind <> 'battle' or c.status <> 'pending' then raise exception 'Výzva nenalezena.'; end if;
  if not public._is_group_admin(c.group_b, me) then raise exception 'Výzvu přijímá správce vyzvané skupiny.'; end if;
  if p_accept and c.ends_on < public._today() then raise exception 'Výzva už skončila.'; end if;
  update public.team_challenges set status = case when p_accept then 'active' else 'declined' end where id = p_id;
  if p_accept then
    select name into gb from public.groups where id = c.group_b;
    for a in select m.user_id, coalesce(p.lang, 'cs') as l from public.group_members m join public.profiles p on p.id = m.user_id
              where m.group_id = c.group_a and m.role in ('owner', 'admin') loop
      perform public._notify(a.user_id, 'social',
        public._l(a.l, 'Výzva přijata', 'Challenge accepted', 'Виклик прийнято', 'Вызов принят'), gb || ': ' || c.title, '/team/' || p_id);
    end loop;
  end if;
end $$;

-- Zrušit (správce skupiny, která výzvu založila)
create or replace function public.team_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  c public.team_challenges;
begin
  select * into c from public.team_challenges where id = p_id;
  if not found or not public._is_group_admin(c.group_a, me) then raise exception 'Výzva nenalezena.'; end if;
  update public.team_challenges set status = 'cancelled' where id = p_id and status in ('pending', 'active');
end $$;

-- ---------- čtení ----------
-- Výzvy skupiny (běžící, čekající, skončené za 60 dní)
create or replace function public.team_list(p_group uuid)
returns setof jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  c public.team_challenges;
begin
  if not public._group_visible(p_group, me) then raise exception 'Skupina nenalezena.'; end if;
  for c in select * from public.team_challenges
            where (group_a = p_group or (group_b = p_group and status <> 'declined'))
              and status <> 'cancelled' and ends_on >= public._today() - 60
            order by (ends_on < public._today()), starts_on desc loop
    perform public._team_check(c);
  end loop;
  return query
    select public._team_row(me, c2) from public.team_challenges c2
     where (c2.group_a = p_group or (c2.group_b = p_group and c2.status <> 'declined'))
       and c2.status <> 'cancelled' and c2.ends_on >= public._today() - 60
     order by (c2.ends_on < public._today()), (c2.status = 'pending') desc, c2.starts_on desc
     limit 30;
end $$;

-- Detail: hlavička + nejlepší přispěvatelé každé strany (jen kdo je v žebříčku skupiny)
create or replace function public.team_get(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  c public.team_challenges;
  top_a jsonb;
  top_b jsonb;
begin
  select * into c from public.team_challenges where id = p_id;
  if not found or c.status = 'cancelled'
     or not (public._group_visible(c.group_a, me) or (c.group_b is not null and public._group_visible(c.group_b, me))) then
    raise exception 'Výzva nenalezena.';
  end if;
  perform public._team_check(c);
  select * into c from public.team_challenges where id = p_id;
  if c.status = 'active' then
    select coalesce(jsonb_agg(x order by x.v desc), '[]'::jsonb) into top_a from (
      select p.id, p.name, p.nick, p.avatar_path as avatar, public._metric_value(p.id, c.metric, c.starts_on, least(c.ends_on, public._today())) as v
        from public.group_members m join public.profiles p on p.id = m.user_id
       where m.group_id = c.group_a and m.ranking and public._social_ready(p.id) and not public._blocked(me, p.id)) x
     where x.v > 0;
    if c.group_b is not null then
      select coalesce(jsonb_agg(x order by x.v desc), '[]'::jsonb) into top_b from (
        select p.id, p.name, p.nick, p.avatar_path as avatar, public._metric_value(p.id, c.metric, c.starts_on, least(c.ends_on, public._today())) as v
          from public.group_members m join public.profiles p on p.id = m.user_id
         where m.group_id = c.group_b and m.ranking and public._social_ready(p.id) and not public._blocked(me, p.id)) x
       where x.v > 0;
    end if;
  end if;
  return public._team_row(me, c) || jsonb_build_object('top_a', coalesce(top_a, '[]'::jsonb), 'top_b', coalesce(top_b, '[]'::jsonb));
end $$;

revoke execute on function public._is_group_admin(uuid, uuid), public._team_score(uuid, public.team_challenges),
  public._team_row(uuid, public.team_challenges), public._team_check(public.team_challenges) from public, anon, authenticated;
revoke execute on function public.team_create(uuid, text, uuid, text, text, numeric, date, int), public.team_answer(uuid, boolean),
  public.team_cancel(uuid), public.team_list(uuid), public.team_get(uuid) from public, anon;
grant execute on function public.team_create(uuid, text, uuid, text, text, numeric, date, int), public.team_answer(uuid, boolean),
  public.team_cancel(uuid), public.team_list(uuid), public.team_get(uuid) to authenticated;
