-- Týmové výzvy: XP a odznak „Týmový hráč“. Odměna (+50 XP) za splněný společný cíl nebo vyhranou bitvu skupin,
-- jen když výzva trvala aspoň 7 dní, člověk k ní něco přispěl a přispěli aspoň 2 lidé z jeho strany (proti nahánění XP).
-- Vyhodnocení: hned po splnění cíle (_team_check) a každou noc po konci výzvy (pg_cron).

alter table public.team_challenges add column if not exists settled_at timestamptz;

create table if not exists public.team_rewards (
  challenge_id uuid not null references public.team_challenges (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  kind         text not null check (kind in ('goal', 'win')),
  day          date not null,
  primary key (challenge_id, user_id)
);
alter table public.team_rewards enable row level security;
revoke all on public.team_rewards from anon, authenticated;

-- Vyhodnotí jednu výzvu (jednou): kdo dostane odměnu, upozornění, odznaky
create or replace function public._team_settle(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c public.team_challenges;
  win uuid;
  kind text;
  d date;
  sa numeric;
  sb numeric;
  r record;
  L text;
begin
  select * into c from public.team_challenges where id = p_id for update;
  if not found or c.settled_at is not null or c.status <> 'active' then return; end if;
  if c.kind = 'goal' then
    if c.completed_at is null and c.ends_on >= public._today() then return; end if;   -- ještě běží
    if c.completed_at is not null then win := c.group_a; kind := 'goal'; d := (c.completed_at at time zone 'Europe/Prague')::date; end if;
  else
    if c.ends_on >= public._today() then return; end if;
    sa := (public._team_score(c.group_a, c) ->> 'avg')::numeric;
    sb := (public._team_score(c.group_b, c) ->> 'avg')::numeric;
    if sa > sb then win := c.group_a; elsif sb > sa then win := c.group_b; end if;  -- remíza = bez odměny
    kind := 'win'; d := c.ends_on;
  end if;
  update public.team_challenges set settled_at = now() where id = c.id;
  if win is null or c.ends_on - c.starts_on + 1 < 7 then return; end if;

  for r in
    with m as (
      select gm.user_id, public._metric_value(gm.user_id, c.metric, c.starts_on, c.ends_on) as v
        from public.group_members gm where gm.group_id = win and public._social_ready(gm.user_id))
    select m.user_id from m where m.v > 0 and (select count(*) from m m2 where m2.v > 0) >= 2
  loop
    insert into public.team_rewards (challenge_id, user_id, kind, day) values (c.id, r.user_id, kind, d) on conflict do nothing;
    if found then
      L := public._ulang(r.user_id);
      perform public._notify(r.user_id, 'challenges',
        case kind when 'goal' then public._l(L, 'Týmová výzva splněna 🎉', 'Team challenge completed 🎉', 'Командний виклик виконано 🎉', 'Командный вызов выполнен 🎉')
                  else public._l(L, 'Vaše skupina vyhrála 🏆', 'Your group won 🏆', 'Ваша група перемогла 🏆', 'Ваша группа победила 🏆') end,
        c.title || ' · +50 XP', '/team/' || c.id);
      perform public.evaluate_achievements(r.user_id);
    end if;
  end loop;
end $$;

-- Splnění cíle se vyhodnotí hned
create or replace function public._team_check(c public.team_challenges)
returns void language plpgsql security definer set search_path = public as $$
begin
  if c.kind = 'goal' and c.status = 'active' and c.completed_at is null
     and (public._team_score(c.group_a, c) ->> 'total')::numeric >= c.target then
    update public.team_challenges set completed_at = now() where id = c.id;
  end if;
  if c.settled_at is null and c.status = 'active' then perform public._team_settle(c.id); end if;
end $$;

-- Každou noc: skončené a nevyhodnocené výzvy (cíl, který nikdo neotevřel, se dopočítá taky)
create or replace function public.settle_team_challenges()
returns int language plpgsql security definer set search_path = public as $$
declare
  c public.team_challenges;
  n int := 0;
begin
  for c in select * from public.team_challenges
            where status = 'active' and settled_at is null and (ends_on < public._today() or completed_at is not null) loop
    if c.kind = 'goal' and c.completed_at is null
       and (public._team_score(c.group_a, c) ->> 'total')::numeric >= c.target then
      update public.team_challenges set completed_at = least(now(), (c.ends_on + 1)::timestamp at time zone 'Europe/Prague' - interval '1 second') where id = c.id;
    end if;
    perform public._team_settle(c.id);
    n := n + 1;
  end loop;
  return n;
end $$;

do $$
begin
  perform cron.schedule('posilka-team-settle', '15 23 * * *', 'select public.settle_team_challenges()');
exception when others then
  raise notice 'pg_cron není k dispozici – týmové výzvy se vyhodnotí až při otevření (%).', sqlerrm;
end $$;

-- ---------- XP: +50 za každou odměnu z týmové výzvy ----------
create or replace function public.xp_events(p_client uuid)
returns table (day date, xp int)
language sql stable security definer set search_path = public as $$
  select * from public._xp_events_base(p_client)
  union all
  select (q.completed_at at time zone 'Europe/Prague')::date, case q.period when 'day' then 15 else 40 end
    from public.quests q where q.client_id = p_client and q.completed_at is not null
  union all
  select (max(q.completed_at) at time zone 'Europe/Prague')::date, case q.period when 'day' then 15 else 50 end
    from public.quests q where q.client_id = p_client
    group by q.period, q.period_start
    having count(*) >= 3 and count(*) = count(q.completed_at)
  union all
  select (m.completed_at at time zone 'Europe/Prague')::date, 50
    from public.group_challenge_members m join public.group_challenges g on g.id = m.challenge_id
   where m.user_id = p_client and m.completed_at is not null
     and g.ends_on - g.starts_on + 1 >= 7
     and (select count(*) from public.group_challenge_members o where o.challenge_id = g.id and o.status = 'joined') >= 2
  union all
  select (sm.completed_at at time zone 'Europe/Prague')::date, 100
    from public.season_members sm where sm.user_id = p_client and sm.completed_at is not null
  union all
  select tr.day, 50 from public.team_rewards tr where tr.user_id = p_client;
$$;
revoke execute on function public.xp_events(uuid) from public, anon, authenticated;

-- ---------- odznak Týmový hráč (1 / 5 / 10 týmových výzev) ----------
insert into public.achievement_tiers (key, tier, threshold) values ('team_player', 1, 1), ('team_player', 2, 5), ('team_player', 3, 10)
on conflict (key, tier) do update set threshold = excluded.threshold;

create or replace function public.achievement_metrics(p_client uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public._achievement_metrics_base(p_client) || public._achievement_metrics_extra(p_client)
      || jsonb_build_object('team_player', (select count(*) from public.team_rewards where user_id = p_client));
$$;

do $$ begin
  if not exists (select 1 from pg_proc where proname = '_ach_title_l_base' and pronamespace = 'public'::regnamespace) then
    alter function public._ach_title_l(text, int, text) rename to _ach_title_l_base;
  end if;
end $$;
create or replace function public._ach_title_l(p_key text, p_tier int, p_lang text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  L text := coalesce(p_lang, 'cs');
  t numeric;
begin
  if p_key <> 'team_player' then return public._ach_title_l_base(p_key, p_tier, p_lang); end if;
  select threshold into t from public.achievement_tiers where key = p_key and tier = p_tier;
  return public._l(L, 'Týmový hráč', 'Team player', 'Командний гравець', 'Командный игрок') || ' · ' || t || ' '
      || public._pf(L, t, public._l(L, 'týmová výzva|týmové výzvy|týmových výzev', 'team challenge|team challenges',
                                    'командний виклик|командні виклики|командних викликів', 'командный вызов|командных вызова|командных вызовов'));
end $$;

revoke execute on function public._team_settle(uuid), public._team_check(public.team_challenges), public.settle_team_challenges(),
  public._ach_title_l(text, int, text), public._ach_title_l_base(text, int, text) from public, anon, authenticated;
