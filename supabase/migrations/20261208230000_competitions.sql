-- Fáze 4a (moduly Sociální síť + Gamifikace): výzvy mezi přáteli a žebříčky přátel / celé Posilky.
-- Výzvy od trenéra (challenges) zůstávají beze změny; tyhle jsou zvlášť (group_challenges).

-- ---------- žebříček: kde chci být (dobrovolné) ----------
alter table public.profiles add column if not exists ranking text not null default 'off';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_ranking_check') then
    alter table public.profiles add constraint profiles_ranking_check check (ranking in ('off', 'friends', 'public'));
  end if;
end $$;

-- ---------- výzvy mezi přáteli ----------
create table if not exists public.group_challenges (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.profiles (id) on delete cascade,
  title       text not null check (char_length(trim(title)) between 1 and 80),
  metric      text not null check (metric in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage')),
  target      numeric not null check (target > 0),
  starts_on   date not null,
  ends_on     date not null,
  visibility  text not null default 'friends' check (visibility in ('friends', 'public')),
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists group_challenges_creator_idx on public.group_challenges (creator_id, ends_on);
create index if not exists group_challenges_public_idx on public.group_challenges (ends_on) where visibility = 'public';

create table if not exists public.group_challenge_members (
  challenge_id uuid not null references public.group_challenges (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  status       text not null default 'invited' check (status in ('invited', 'joined')),
  invited_by   uuid references public.profiles (id) on delete set null,
  joined_at    timestamptz,
  completed_at timestamptz,
  primary key (challenge_id, user_id)
);
create index if not exists group_challenge_members_user_idx on public.group_challenge_members (user_id);

alter table public.group_challenges enable row level security;
alter table public.group_challenge_members enable row level security;
revoke all on public.group_challenges, public.group_challenge_members from anon, authenticated;

-- Hodnota metriky za období (stejná pravidla jako výzvy od trenéra + aktivní dny)
create or replace function public._metric_value(p_user uuid, p_metric text, p_from date, p_to date)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  g public.nutrition_goals;
  v numeric;
begin
  select * into g from public.nutrition_goals where client_id = p_user;
  if p_metric = 'workouts' then
    select count(*) into v from public.workouts where client_id = p_user and date between p_from and p_to;
  elsif p_metric = 'active_days' then
    select count(*) into v from (
      select date from public.workouts where client_id = p_user and date between p_from and p_to
      union select date from public.food_entries where client_id = p_user and date between p_from and p_to
      union select date from public.measurements where client_id = p_user and date between p_from and p_to) d;
  elsif p_metric = 'food_days' then
    select count(distinct date) into v from public.food_entries where client_id = p_user and date between p_from and p_to;
  elsif p_metric = 'water_days' then
    if coalesce(g.water_ml, 0) <= 0 then return 0; end if;
    select count(*) into v from (select date from public.water_entries where client_id = p_user and date between p_from and p_to
      group by date having sum(ml) >= g.water_ml) d;
  elsif p_metric = 'protein_days' then
    if coalesce(g.protein, 0) <= 0 then return 0; end if;
    select count(*) into v from (select date from public.food_entries where client_id = p_user and date between p_from and p_to
      group by date having sum(coalesce(protein, 0)) >= g.protein) d;
  elsif p_metric = 'tonnage' then
    select coalesce(sum(coalesce((e->>'sets')::numeric, 0) * coalesce((e->>'reps')::numeric, 0) * coalesce((e->>'weight')::numeric, 0)), 0)
      into v from public.workouts w, jsonb_array_elements(w.exercises) e
     where w.client_id = p_user and w.date between p_from and p_to;
  end if;
  return coalesce(round(v), 0);
end $$;
revoke execute on function public._metric_value(uuid, text, date, date) from public, anon, authenticated;

create or replace function public._can_view_gc(p_me uuid, c public.group_challenges)
returns boolean language sql stable security definer set search_path = public as $$
  select c.creator_id = p_me
      or exists (select 1 from public.group_challenge_members m where m.challenge_id = c.id and m.user_id = p_me)
      or (public._social_ready(c.creator_id) and not public._blocked(p_me, c.creator_id)
          and (c.visibility = 'public' or public._relation(p_me, c.creator_id) = 'friend'));
$$;
revoke execute on function public._can_view_gc(uuid, public.group_challenges) from public, anon, authenticated;

-- Doplní splnění (jen v termínu výzvy)
create or replace function public._refresh_gc(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.group_challenges;
begin
  select * into c from public.group_challenges where id = p_id;
  if not found or c.starts_on > public._today() then return; end if;
  update public.group_challenge_members m
     set completed_at = now()
   where m.challenge_id = p_id and m.status = 'joined' and m.completed_at is null
     and public._today() <= c.ends_on + 1
     and public._metric_value(m.user_id, c.metric, c.starts_on, c.ends_on) >= c.target;
end $$;
revoke execute on function public._refresh_gc(uuid) from public, anon, authenticated;

-- Řádek výzvy pro p_me (bez seznamu členů)
create or replace function public._gc_row(p_me uuid, c public.group_challenges)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'metric', c.metric, 'target', c.target,
    'starts_on', c.starts_on, 'ends_on', c.ends_on, 'visibility', c.visibility,
    'creator_id', c.creator_id, 'creator_nick', a.nick, 'creator_name', a.name,
    'joined', (select count(*) from public.group_challenge_members m where m.challenge_id = c.id and m.status = 'joined'),
    'done', (select count(*) from public.group_challenge_members m where m.challenge_id = c.id and m.completed_at is not null),
    'my_status', (select m.status from public.group_challenge_members m where m.challenge_id = c.id and m.user_id = p_me),
    'my_value', case when exists (select 1 from public.group_challenge_members m where m.challenge_id = c.id and m.user_id = p_me and m.status = 'joined')
                     then public._metric_value(p_me, c.metric, c.starts_on, c.ends_on) end,
    'my_done', (select m.completed_at is not null from public.group_challenge_members m where m.challenge_id = c.id and m.user_id = p_me),
    'mine', c.creator_id = p_me)
  from public.profiles a where a.id = c.creator_id;
$$;
revoke execute on function public._gc_row(uuid, public.group_challenges) from public, anon, authenticated;

create or replace function public.create_group_challenge(p_title text, p_metric text, p_target numeric, p_starts date,
                                                         p_days int, p_visibility text, p_invite uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  t text := public._clean_text(p_title, 80);
  id uuid;
  f uuid;
  who record;
  L text;
  n int := 0;
begin
  if t is null then raise exception 'Napiš název výzvy.'; end if;
  if p_metric not in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage') then raise exception 'Neznámý cíl výzvy.'; end if;
  if p_target is null or p_target <= 0 then raise exception 'Cíl musí být větší než 0.'; end if;
  if p_starts is null or p_starts < public._today() or p_starts > public._today() + 30 then
    raise exception 'Výzva může začít dnes nebo nejpozději za 30 dní.';
  end if;
  if p_days is null or p_days < 3 or p_days > 90 then raise exception 'Výzva může trvat 3 až 90 dní.'; end if;
  if p_metric <> 'tonnage' and p_target > p_days * 3 then raise exception 'Cíl je na tak krátkou výzvu moc vysoký.'; end if;
  if (select count(*) from public.group_challenges where creator_id = me and ends_on >= public._today()) >= 5 then
    raise exception 'Najednou můžeš mít nejvýš 5 vlastních výzev.';
  end if;
  insert into public.group_challenges (creator_id, title, metric, target, starts_on, ends_on, visibility)
  values (me, t, p_metric, p_target, p_starts, p_starts + p_days - 1, case when p_visibility = 'public' then 'public' else 'friends' end)
  returning group_challenges.id into id;
  insert into public.group_challenge_members (challenge_id, user_id, status, joined_at) values (id, me, 'joined', now());
  select name, nick into who from public.profiles where profiles.id = me;
  foreach f in array coalesce(p_invite, '{}') loop
    exit when n >= 30;
    if public._relation(me, f) = 'friend' and public._social_ready(f) and not public._blocked(me, f) then
      insert into public.group_challenge_members (challenge_id, user_id, status, invited_by) values (id, f, 'invited', me)
      on conflict do nothing;
      select coalesce(lang, 'cs') into L from public.profiles where profiles.id = f;
      perform public._notify(f, 'social',
        public._l(L, 'Výzva od ', 'Challenge from ', 'Виклик від ', 'Вызов от ') || who.name, t, '/challenge/' || id);
      n := n + 1;
    end if;
  end loop;
  return id;
end $$;

create or replace function public.invite_to_group_challenge(p_id uuid, p_invite uuid[])
returns int language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  c public.group_challenges;
  f uuid;
  who record;
  L text;
  n int := 0;
begin
  select * into c from public.group_challenges where id = p_id;
  if not found or not exists (select 1 from public.group_challenge_members where challenge_id = p_id and user_id = me and status = 'joined') then
    raise exception 'Výzva nenalezena.';
  end if;
  if c.ends_on < public._today() then raise exception 'Výzva už skončila.'; end if;
  select name, nick into who from public.profiles where id = me;
  foreach f in array coalesce(p_invite, '{}') loop
    exit when n >= 30;
    if public._relation(me, f) = 'friend' and public._social_ready(f) and not public._blocked(me, f)
       and not exists (select 1 from public.group_challenge_members where challenge_id = p_id and user_id = f) then
      insert into public.group_challenge_members (challenge_id, user_id, status, invited_by) values (p_id, f, 'invited', me);
      select coalesce(lang, 'cs') into L from public.profiles where id = f;
      perform public._notify(f, 'social',
        public._l(L, 'Výzva od ', 'Challenge from ', 'Виклик від ', 'Вызов от ') || who.name, c.title, '/challenge/' || p_id);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function public.join_group_challenge(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  c public.group_challenges;
begin
  select * into c from public.group_challenges where id = p_id;
  if not found or not public._can_view_gc(me, c) then raise exception 'Výzva nenalezena.'; end if;
  if c.ends_on < public._today() then raise exception 'Výzva už skončila.'; end if;
  insert into public.group_challenge_members (challenge_id, user_id, status, joined_at) values (p_id, me, 'joined', now())
  on conflict (challenge_id, user_id) do update set status = 'joined', joined_at = now();
  perform public._refresh_gc(p_id);
end $$;

-- Odejít / odmítnout pozvánku; autor výzvu smaže (zmizí všem)
create or replace function public.leave_group_challenge(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if exists (select 1 from public.group_challenges where id = p_id and creator_id = me) then
    delete from public.group_challenges where id = p_id;
  else
    delete from public.group_challenge_members where challenge_id = p_id and user_id = me;
  end if;
end $$;

-- Seznam: 'mine' = moje a pozvánky (běžící + skončené do 14 dní), 'friends' = výzvy přátel, kde nejsem, 'public' = veřejné
create or replace function public.group_challenges_list(p_scope text)
returns setof jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  c public.group_challenges;
begin
  for c in
    select g.* from public.group_challenges g
     where g.ends_on >= public._today() - 14
       and case p_scope
             when 'mine' then exists (select 1 from public.group_challenge_members m where m.challenge_id = g.id and m.user_id = me)
             when 'friends' then g.ends_on >= public._today() and g.visibility in ('friends', 'public')
                                 and public._relation(me, g.creator_id) = 'friend'
                                 and not exists (select 1 from public.group_challenge_members m where m.challenge_id = g.id and m.user_id = me)
             else g.ends_on >= public._today() and g.visibility = 'public'
                  and not exists (select 1 from public.group_challenge_members m where m.challenge_id = g.id and m.user_id = me) end
       and public._can_view_gc(me, g)
     order by (g.ends_on < public._today()), g.ends_on
     limit 30
  loop
    perform public._refresh_gc(c.id);
    return next public._gc_row(me, c);
  end loop;
end $$;

-- Detail s pořadím: hodnoty ukáže jen u lidí, kteří ve výzvě jsou (účast = souhlas se sdílením postupu)
create or replace function public.group_challenge(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  c public.group_challenges;
begin
  select * into c from public.group_challenges where id = p_id;
  if not found or not public._can_view_gc(me, c) then raise exception 'Výzva nenalezena.'; end if;
  perform public._refresh_gc(p_id);
  return public._gc_row(me, c) || jsonb_build_object(
    'members', (select coalesce(jsonb_agg(x order by x.st, x.value desc nulls last, x.nick), '[]'::jsonb) from (
       select p.id, p.nick, p.name, p.avatar_path as avatar, m.status, m.completed_at,
              case m.status when 'joined' then 0 else 1 end as st,
              case when m.status = 'joined' then public._metric_value(p.id, c.metric, c.starts_on, c.ends_on) end as value,
              p.id = me as me
         from public.group_challenge_members m join public.profiles p on p.id = m.user_id
        where m.challenge_id = p_id and (public._social_ready(p.id) or p.id = me) and not public._blocked(me, p.id)) x));
end $$;

-- XP: dokončená výzva přátel +50, jen když trvala aspoň 7 dní a byli v ní aspoň 2 lidé (ať nejde nahánět XP)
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
     and (select count(*) from public.group_challenge_members o where o.challenge_id = g.id and o.status = 'joined') >= 2;
$$;
revoke execute on function public.xp_events(uuid) from public, anon, authenticated;

-- ---------- žebříčky ----------
create or replace function public.set_ranking(p_value text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if p_value not in ('off', 'friends', 'public') then raise exception 'Neznámá volba.'; end if;
  update public.profiles set ranking = p_value where id = me;
end $$;

-- Hodnota v žebříčku: xp / workouts / active_days / progress.
-- progress = o kolik % je průměr tun za den v tomto období vyšší než průměr za celé předchozí období
-- (týden: minulý týden, měsíc: minulý měsíc) – férové i uprostřed týdne a pro začátečníky.
create or replace function public._rank_value(p_user uuid, p_category text, p_period text, p_from date, p_to date)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  len int := p_to - p_from + 1;
  prev_from date;
  prev_to date := p_from - 1;
  now_rate numeric;
  prev_rate numeric;
begin
  if p_category = 'xp' then
    return (select coalesce(sum(xp), 0) from public.xp_events(p_user) where day between p_from and p_to);
  elsif p_category = 'workouts' then
    return public._metric_value(p_user, 'workouts', p_from, p_to);
  elsif p_category = 'active_days' then
    return public._metric_value(p_user, 'active_days', p_from, p_to);
  elsif p_category = 'progress' then
    prev_from := case when p_period = 'week' then p_from - 7 else (p_from - interval '1 month')::date end;
    now_rate := public._metric_value(p_user, 'tonnage', p_from, p_to) / len;
    prev_rate := public._metric_value(p_user, 'tonnage', prev_from, prev_to) / (prev_to - prev_from + 1);
    if prev_rate <= 0 or now_rate <= 0 then return null; end if;   -- bez obou období se zlepšení nepočítá
    return round((now_rate - prev_rate) * 100 / prev_rate);
  end if;
  return null;
end $$;
revoke execute on function public._rank_value(uuid, text, text, date, date) from public, anon, authenticated;

-- Žebříček: scope friends (já + přátelé s žebříčkem aspoň pro přátele) / public (všichni s žebříčkem pro celou Posilku).
-- Období week (od pondělí) / month. Vrací top 50 + můj řádek.
create or replace function public.ranking(p_scope text, p_period text, p_category text)
returns table (rank int, user_id uuid, nick text, name text, avatar text, value numeric, me boolean)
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
    select r.r, r.id, r.nick, r.name, r.avatar_path, r.v, r.id = v_me
      from ranked r
     where r.r <= 50 or r.id = v_me
     order by r.r, r.nick;
end $$;

-- ---------- oprávnění ----------
revoke execute on function public.create_group_challenge(text, text, numeric, date, int, text, uuid[]), public.invite_to_group_challenge(uuid, uuid[]),
  public.join_group_challenge(uuid), public.leave_group_challenge(uuid), public.group_challenges_list(text), public.group_challenge(uuid),
  public.set_ranking(text), public.ranking(text, text, text)
  from public, anon;
grant execute on function public.create_group_challenge(text, text, numeric, date, int, text, uuid[]), public.invite_to_group_challenge(uuid, uuid[]),
  public.join_group_challenge(uuid), public.leave_group_challenge(uuid), public.group_challenges_list(text), public.group_challenge(uuid),
  public.set_ranking(text), public.ranking(text, text, text)
  to authenticated;
