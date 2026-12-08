-- =========================================================
-- Posilka – denní a týdenní úkoly (questy) + shrnutí týdne (modul gamifikace)
--   • každý den 3 denní úkoly, každý týden (od pondělí) 3 týdenní – vybrané podle toho, co člověk používá
--   • denní úkol „trénink“ jen po dni odpočinku (aplikace nemá nutit ke cvičení každý den)
--   • XP: denní +15, týdenní +40, bonus za všechny 3 denní +15 a za všechny 3 týdenní +50
--   • my_quests() úkoly založí, přepočítá a vrátí; volá ji aplikace (přehled)
--   • shrnutí týdne: weekly_recap() + push v neděli v 19:00 (pg_cron každou hodinu v neděli)
-- Den a týden se počítají v čase Europe/Prague. Jde spustit opakovaně.
-- =========================================================

create table if not exists public.quests (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.profiles(id) on delete cascade,
  period       text not null check (period in ('day', 'week')),
  period_start date not null,
  key          text not null,
  target       int  not null check (target > 0),
  progress     int  not null default 0,
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (client_id, period, period_start, key)
);
create index if not exists quests_client_idx on public.quests (client_id, period_start desc);

alter table public.quests enable row level security;
drop policy if exists "quests: read" on public.quests;
create policy "quests: read" on public.quests for select to authenticated
  using (client_id = auth.uid() or public.is_my_client(client_id));
grant select on public.quests to authenticated;

create table if not exists public.recaps_sent (
  client_id  uuid not null references public.profiles(id) on delete cascade,
  week_start date not null,
  sent_at    timestamptz not null default now(),
  primary key (client_id, week_start)
);
alter table public.recaps_sent enable row level security;

-- ---------- pomocné ----------

create or replace function public._today() returns date language sql stable as $$
  select (now() at time zone 'Europe/Prague')::date;
$$;

create or replace function public._week_of(p_day date) returns date language sql immutable as $$
  select date_trunc('week', p_day)::date;
$$;

-- hodnota úkolu v období
create or replace function public._quest_value(p_client uuid, p_key text, p_from date, p_to date)
returns int language plpgsql stable security definer set search_path = public as $$
declare
  g public.nutrition_goals;
  v numeric;
begin
  select * into g from public.nutrition_goals where client_id = p_client;
  case p_key
    when 'workout', 'w_workouts' then
      select count(*) into v from public.workouts where client_id = p_client and date between p_from and p_to;
    when 'food_log' then
      select count(*) into v from public.food_entries where client_id = p_client and date between p_from and p_to;
    when 'breakfast' then
      select count(distinct date) into v from public.food_entries
        where client_id = p_client and date between p_from and p_to and meal = 'snidane';
    when 'water_goal' then
      select coalesce(sum(ml), 0) into v from public.water_entries where client_id = p_client and date between p_from and p_to;
    when 'protein_goal' then
      select coalesce(sum(protein), 0) into v from public.food_entries where client_id = p_client and date between p_from and p_to;
    when 'weigh_in', 'w_weigh' then
      select count(*) into v from public.measurements where client_id = p_client and date between p_from and p_to;
    when 'w_food_days' then
      select count(distinct date) into v from public.food_entries where client_id = p_client and date between p_from and p_to;
    when 'w_protein_days' then
      select count(*) into v from (
        select date from public.food_entries where client_id = p_client and date between p_from and p_to
        group by date having sum(coalesce(protein, 0)) >= coalesce(nullif(g.protein, 0), 1e9)) d;
    when 'w_water_days' then
      select count(*) into v from (
        select date from public.water_entries where client_id = p_client and date between p_from and p_to
        group by date having sum(ml) >= coalesce(nullif(g.water_ml, 0), 1e9)) d;
    when 'w_record' then
      with ex as (
        select w.date, w.created_at, lower(trim(e->>'name')) as name, coalesce((e->>'weight')::numeric, 0) as weight,
               row_number() over () as rn
        from public.workouts w, jsonb_array_elements(w.exercises) e
        where w.client_id = p_client and coalesce((e->>'weight')::numeric, 0) > 0 and w.date <= p_to
      ), x as (
        select ex.date, ex.weight, max(ex.weight) over (partition by ex.name order by ex.date, ex.created_at, ex.rn
                                         rows between unbounded preceding and 1 preceding) as prev
        from ex
      )
      select count(*) into v from x where x.date between p_from and p_to and x.prev is not null and x.weight > x.prev;
    else v := 0;
  end case;
  return least(coalesce(v, 0), 2000000000)::int;
end;
$$;

-- založí chybějící úkoly na dnešek a tento týden
create or replace function public._ensure_quests(p_client uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  today date := public._today();
  wk date := public._week_of(public._today());
  g public.nutrition_goals;
  eats boolean;
  trained_yesterday boolean;
  daily text[] := '{}';
  weekly text[] := '{}';
  avg_week numeric;
  k text;
begin
  select * into g from public.nutrition_goals where client_id = p_client;
  eats := exists (select 1 from public.food_entries where client_id = p_client and date >= today - 14);
  trained_yesterday := exists (select 1 from public.workouts where client_id = p_client and date = today - 1);

  if not exists (select 1 from public.quests where client_id = p_client and period = 'day' and period_start = today) then
    -- kandidáti podle toho, co člověk používá; trénink jen po dni odpočinku
    daily := array_remove(array[
      case when not trained_yesterday then 'workout' end,
      case when eats then 'food_log' end,
      case when eats then 'breakfast' end,
      case when coalesce(g.water_ml, 0) > 0 then 'water_goal' end,
      case when eats and coalesce(g.protein, 0) > 0 then 'protein_goal' end,
      'weigh_in'], null);
    select array_agg(k2 order by md5(p_client::text || today::text || k2)) into daily from unnest(daily) k2;
    daily := daily[1:3];
    -- doplnit, když je kandidátů málo (nový uživatel)
    foreach k in array array['food_log', 'breakfast', 'weigh_in'] loop
      exit when coalesce(array_length(daily, 1), 0) >= 3;
      if not k = any (daily) then daily := daily || k; end if;
    end loop;
    insert into public.quests (client_id, period, period_start, key, target)
    select p_client, 'day', today, q,
      case q when 'food_log' then 3 when 'water_goal' then g.water_ml when 'protein_goal' then g.protein else 1 end
    from unnest(daily) q
    on conflict do nothing;
  end if;

  if not exists (select 1 from public.quests where client_id = p_client and period = 'week' and period_start = wk) then
    weekly := array_remove(array[
      'w_workouts',
      case when eats then 'w_food_days' end,
      'w_record',
      case when eats and coalesce(g.protein, 0) > 0 then 'w_protein_days' end,
      case when coalesce(g.water_ml, 0) > 0 then 'w_water_days' end,
      'w_weigh'], null);
    -- tréninky jsou vždycky; zbytek podle pořadí pro tento týden
    select array['w_workouts'] || coalesce(array_agg(k2 order by md5(p_client::text || wk::text || k2)), '{}')
      into weekly from unnest(weekly) k2 where k2 <> 'w_workouts';
    weekly := weekly[1:3];
    -- cíl tréninků podle posledních 4 týdnů: 2–4
    select count(*) / 4.0 into avg_week from public.workouts where client_id = p_client and date >= wk - 28 and date < wk;
    insert into public.quests (client_id, period, period_start, key, target)
    select p_client, 'week', wk, q,
      case q when 'w_workouts' then greatest(2, least(4, ceil(avg_week)::int))
             when 'w_food_days' then 5 when 'w_protein_days' then 3 when 'w_water_days' then 4 else 1 end
    from unnest(weekly) q
    on conflict do nothing;
  end if;
end;
$$;

-- úkoly přihlášeného: založí, přepočítá a vrátí (just_done = splněno právě teď → aplikace ukáže +XP)
create or replace function public.my_quests()
returns table (id uuid, period text, period_start date, key text, target int, progress int, completed_at timestamptz, just_done boolean)
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  today date := public._today();
  wk date := public._week_of(public._today());
begin
  if me is null or not exists (select 1 from public.profiles p where p.id = me and p.role = 'client') then return; end if;
  if not public.module_on('gamification', me) then return; end if;
  perform public._ensure_quests(me);
  return query
    with upd as (
      update public.quests q set
        progress = public._quest_value(me, q.key, q.period_start, case q.period when 'day' then q.period_start else q.period_start + 6 end),
        completed_at = coalesce(q.completed_at,
          case when public._quest_value(me, q.key, q.period_start, case q.period when 'day' then q.period_start else q.period_start + 6 end) >= q.target
               then now() end)
      where q.client_id = me and ((q.period = 'day' and q.period_start = today) or (q.period = 'week' and q.period_start = wk))
      returning q.*, (q.completed_at is not null) as done_now
    )
    select u.id, u.period, u.period_start, u.key, u.target, u.progress, u.completed_at,
           coalesce(u.completed_at = now(), false) as just_done
    from upd u
    order by u.period, u.created_at, u.key;
end;
$$;
revoke execute on function public.my_quests() from public, anon;
grant execute on function public.my_quests() to authenticated;

-- ---------- XP za úkoly ----------

do $$ begin
  if not exists (select 1 from pg_proc where proname = '_xp_events_base' and pronamespace = 'public'::regnamespace) then
    alter function public.xp_events(uuid) rename to _xp_events_base;
  end if;
end $$;

create or replace function public.xp_events(p_client uuid)
returns table (day date, xp int)
language sql stable security definer set search_path = public as $$
  select * from public._xp_events_base(p_client)
  union all
  select (q.completed_at at time zone 'Europe/Prague')::date, case q.period when 'day' then 15 else 40 end
    from public.quests q where q.client_id = p_client and q.completed_at is not null
  union all
  -- bonus: všechny 3 úkoly v období
  select (max(q.completed_at) at time zone 'Europe/Prague')::date, case q.period when 'day' then 15 else 50 end
    from public.quests q where q.client_id = p_client
    group by q.period, q.period_start
    having count(*) >= 3 and count(*) = count(q.completed_at);
$$;
revoke execute on function public._xp_events_base(uuid) from public, anon, authenticated;
revoke execute on function public.xp_events(uuid) from public, anon, authenticated;

-- ---------- shrnutí týdne ----------

create or replace function public._recap(p_client uuid, p_week date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'week_start', p_week,
    'workouts', (select count(*) from public.workouts where client_id = p_client and date between p_week and p_week + 6),
    'workouts_prev', (select count(*) from public.workouts where client_id = p_client and date between p_week - 7 and p_week - 1),
    'tonnage', (select coalesce(round(sum(coalesce((e->>'sets')::numeric, 0) * coalesce((e->>'reps')::numeric, 0) * coalesce((e->>'weight')::numeric, 0))), 0)
                from public.workouts w, jsonb_array_elements(w.exercises) e
                where w.client_id = p_client and w.date between p_week and p_week + 6),
    'records', public._quest_value(p_client, 'w_record', p_week, p_week + 6),
    'food_days', public._quest_value(p_client, 'w_food_days', p_week, p_week + 6),
    'xp', (select coalesce(sum(xp), 0) from public.xp_events(p_client) where day between p_week and p_week + 6),
    'quests_done', (select count(*) from public.quests where client_id = p_client and completed_at is not null
                      and period_start between p_week and p_week + 6),
    'quests_total', (select count(*) from public.quests where client_id = p_client and period_start between p_week and p_week + 6)
  );
$$;

-- shrnutí pro aplikaci: tento a minulý týden (přihlášený klient nebo trenér svého klienta)
create or replace function public.weekly_recap(p_client uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  c uuid := coalesce(p_client, auth.uid());
  wk date := public._week_of(public._today());
begin
  if not (c = auth.uid() or public.is_my_client(c)) then raise exception 'Tohle není tvůj klient.'; end if;
  return jsonb_build_object('this', public._recap(c, wk), 'last', public._recap(c, wk - 7));
end;
$$;
revoke execute on function public.weekly_recap(uuid) from public, anon;
grant execute on function public.weekly_recap(uuid) to authenticated;
revoke execute on function public._recap(uuid, date) from public, anon, authenticated;
revoke execute on function public._quest_value(uuid, text, date, date) from public, anon, authenticated;
revoke execute on function public._ensure_quests(uuid) from public, anon, authenticated;

-- push v neděli v 19:00 (jen kdo tento týden něco zapsal, jednou za týden)
create or replace function public.send_weekly_recaps()
returns int language plpgsql security definer set search_path = public as $$
declare
  local timestamp := now() at time zone 'Europe/Prague';
  wk date := public._week_of(public._today());
  c record;
  r jsonb;
  L text;
  n int := 0;
  parts text[];
begin
  if extract(isodow from local) <> 7 or extract(hour from local) < 19 then return 0; end if;
  for c in
    select p.id, coalesce(p.lang, 'cs') as lang from public.profiles p
    where p.role = 'client'
      and not exists (select 1 from public.recaps_sent s where s.client_id = p.id and s.week_start = wk)
      and (exists (select 1 from public.workouts w where w.client_id = p.id and w.date >= wk)
        or exists (select 1 from public.food_entries f where f.client_id = p.id and f.date >= wk))
  loop
    insert into public.recaps_sent (client_id, week_start) values (c.id, wk) on conflict do nothing;
    if not public.module_on('gamification', c.id) then continue; end if;
    r := public._recap(c.id, wk);
    L := c.lang;
    parts := array_remove(array[
      (r->>'workouts') || ' ' || public._pf(L, (r->>'workouts')::int, public._l(L, 'trénink|tréninky|tréninků', 'workout|workouts', 'тренування|тренування|тренувань', 'тренировка|тренировки|тренировок')),
      case when (r->>'records')::int > 0 then (r->>'records') || ' ' || public._pf(L, (r->>'records')::int, public._l(L, 'rekord|rekordy|rekordů', 'record|records', 'рекорд|рекорди|рекордів', 'рекорд|рекорда|рекордов')) end,
      case when (r->>'food_days')::int > 0 then (r->>'food_days') || ' ' || public._pf(L, (r->>'food_days')::int, public._l(L, 'den s jídlem|dny s jídlem|dní s jídlem', 'day logged|days logged', 'день з їжею|дні з їжею|днів з їжею', 'день с едой|дня с едой|дней с едой')) end,
      '+' || (r->>'xp') || ' XP'], null);
    perform public._notify(c.id, 'recap',
      public._l(L, 'Tvůj týden 💪', 'Your week 💪', 'Твій тиждень 💪', 'Твоя неделя 💪'),
      array_to_string(parts, ' · '), '/');
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.send_weekly_recaps() from public, anon, authenticated;

-- pg_cron (na Supabase je; jinde se jen vypíše upozornění): v neděli každou hodinu, funkce sama počká na 19:00
do $$
begin
  perform cron.schedule('posilka-weekly-recap', '5 * * * 0', 'select public.send_weekly_recaps()');
exception when others then
  raise notice 'pg_cron není k dispozici – shrnutí týdne se nebude posílat (%).', sqlerrm;
end $$;

-- upozornění 'recap' patří ke gamifikaci
create or replace function public._notify(p_user uuid, p_kind text, p_title text, p_body text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare
  msgs jsonb;
  n int;
  m text := case
    when p_kind in ('sessions', 'requests', 'reminders', 'activity') then 'trainers'
    when p_kind in ('badges', 'challenges', 'streak', 'recap', 'quests') then 'gamification'
    when p_kind in ('friends', 'social') then 'social' end;
begin
  if p_user is null then return; end if;
  if m is not null and not public.module_on(m, p_user) then return; end if;
  if (select coalesce((notify_prefs ->> p_kind)::boolean, true) from public.profiles where id = p_user) is not true then return; end if;
  select jsonb_agg(jsonb_build_object(
           'to', token, 'title', p_title, 'body', coalesce(p_body, ''), 'sound', 'default',
           'channelId', 'default', 'priority', 'high', 'data', jsonb_build_object('url', coalesce(p_url, '/')))),
         count(*)
    into msgs, n
    from public.push_tokens where user_id = p_user;
  if coalesce(n, 0) = 0 then return; end if;
  insert into public.push_log (user_id, kind, title, body, url, tokens) values (p_user, p_kind, p_title, p_body, p_url, n);
  delete from public.push_log where created_at < now() - interval '30 days';
  begin
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := msgs,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
  exception when others then
    raise warning 'Upozornění se nepodařilo odeslat: %', sqlerrm;
  end;
end;
$$;
revoke execute on function public._notify(uuid, text, text, text, text) from public, anon, authenticated;
