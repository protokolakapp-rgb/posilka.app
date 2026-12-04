-- =========================================================
-- Posilka – odznaky (achievementy), fáze 1
-- Odznaky počítá databáze: po uložení tréninku, jídla, vody, měření a změně termínu
-- (trigger) a při otevření aplikace (refresh_achievements). Klient je zapsat nemůže.
-- Jde spustit opakovaně.
-- =========================================================

-- ---------- doplňující údaje pro výpočet ----------

-- kdo termín zrušil (odznak „Bez výmluv“ počítá jen zrušení klientem)
alter table public.sessions add column if not exists cancelled_by uuid references public.profiles (id) on delete set null;

-- jídlo přidané naskenováním čárového kódu (odznak „Skener“)
alter table public.food_entries add column if not exists scanned boolean not null default false;

create or replace function public.set_session_status(p_session uuid, p_status text)
returns public.sessions language plpgsql security definer set search_path = public as $$
declare
  s public.sessions;
begin
  select * into s from public.sessions where id = p_session for update;
  if s.id is null or auth.uid() not in (s.trainer_id, s.client_id) then
    raise exception 'Termín nenalezen.';
  end if;
  if p_status in ('confirmed', 'declined') then
    if s.status <> 'proposed' then raise exception 'Termín už není ve stavu návrhu.'; end if;
    if s.proposed_by = auth.uid() then raise exception 'Vlastní návrh nemůžeš potvrdit ani odmítnout.'; end if;
  elsif p_status = 'cancelled' then
    if s.status not in ('proposed', 'confirmed') then raise exception 'Termín nelze zrušit.'; end if;
    if s.status = 'proposed' and s.proposed_by <> auth.uid() then
      raise exception 'Cizí návrh odmítni, nerušit.';
    end if;
  else
    raise exception 'Neplatný stav.';
  end if;
  update public.sessions
    set status = p_status,
        cancelled_by = case when p_status = 'cancelled' then auth.uid() else cancelled_by end
    where id = p_session returning * into s;
  return s;
end;
$$;

-- ---------- úrovně odznaků (jediný zdroj prahů, aplikace si je načte) ----------

create table if not exists public.achievement_tiers (
  key       text not null,
  tier      int  not null check (tier >= 1),
  threshold numeric not null check (threshold > 0),
  primary key (key, tier)
);

insert into public.achievement_tiers (key, tier, threshold)
select k, t, v from (values
  -- trénink
  ('first_workout', array[1]),
  ('streak_weeks',  array[2, 4, 8, 12, 26, 52]),
  ('tonnage',       array[1000, 10000, 100000, 1000000]),   -- kg
  ('records',       array[1, 10, 50]),
  ('variety',       array[10, 25, 50]),
  ('bodyweight',    array[1, 2, 3]),
  -- termíny
  ('sessions_done', array[10, 25, 50, 100]),
  ('no_excuses',    array[10, 25]),
  -- jídlo a voda
  ('food_streak',   array[3, 7, 30, 100]),
  ('protein_days',  array[7, 30, 100]),
  ('water_streak',  array[3, 7, 30]),
  ('kcal_weeks',    array[1, 4, 12]),
  ('scanner',       array[10, 50]),
  -- tělo
  ('measure_weeks', array[4, 12])
) as src(k, arr), unnest(arr) with ordinality as u(v, t)
on conflict (key, tier) do update set threshold = excluded.threshold;

-- ---------- získané odznaky ----------

create table if not exists public.achievements_earned (
  id        uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  key       text not null,
  tier      int  not null,
  earned_at timestamptz not null default now(),
  seen      boolean not null default false,
  unique (client_id, key, tier)
);
create index if not exists achievements_earned_client_idx on public.achievements_earned (client_id, earned_at);

alter table public.achievement_tiers   enable row level security;
alter table public.achievements_earned enable row level security;

drop policy if exists "tiers: read" on public.achievement_tiers;
create policy "tiers: read" on public.achievement_tiers for select to authenticated using (true);

drop policy if exists "earned: read" on public.achievements_earned;
create policy "earned: read" on public.achievements_earned for select to authenticated
  using (public.can_access_client(client_id));

grant select on public.achievement_tiers to authenticated;
grant select on public.achievements_earned to authenticated;
revoke insert, update, delete on public.achievements_earned from authenticated, anon;
revoke insert, update, delete on public.achievement_tiers from authenticated, anon;

-- ---------- pomocné: série po týdnech a po dnech ----------

-- kolik týdnů po sobě (končí tímto nebo minulým týdnem) je v množině týdnů (pondělí)
create or replace function public._week_streak(p_weeks date[])
returns int language plpgsql stable as $$
declare
  w date := date_trunc('week', current_date)::date;
  n int := 0;
begin
  if not (w = any (p_weeks)) then w := w - 7; end if;   -- rozběhnutý týden sérii nekazí
  while w = any (p_weeks) loop
    n := n + 1; w := w - 7;
  end loop;
  return n;
end;
$$;

-- kolik dní po sobě (končí dneškem nebo včerejškem) je v množině dní; 1 vynechaný den za týden se odpouští
create or replace function public._day_streak_joker(p_days date[])
returns int language plpgsql stable as $$
declare
  d date := current_date;
  first_day date;
  n int := 0;
  used_weeks date[] := '{}';
  wk date;
begin
  if p_days is null or cardinality(p_days) = 0 then return 0; end if;
  select min(x) into first_day from unnest(p_days) x;
  if not (d = any (p_days)) then d := d - 1; end if;   -- dnešek ještě není u konce
  while d >= first_day loop
    if d = any (p_days) then
      n := n + 1;
    else
      wk := date_trunc('week', d)::date;
      exit when wk = any (used_weeks);
      used_weeks := used_weeks || wk;                   -- žolík: den přeskočí, sérii nepřeruší
    end if;
    d := d - 1;
  end loop;
  return n;
end;
$$;

-- ---------- ukazatele pro odznaky ----------

create or replace function public.achievement_metrics(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  g        public.nutrition_goals;
  bw       numeric;
  r        jsonb := '{}'::jsonb;
  v        numeric;
  s        record;
  n        int;
begin
  select * into g from public.nutrition_goals where client_id = p_client;
  select weight into bw from public.measurements where client_id = p_client order by date desc, created_at desc limit 1;

  -- trénink
  select count(*) into v from public.workouts where client_id = p_client;
  r := r || jsonb_build_object('first_workout', v);

  r := r || jsonb_build_object('streak_weeks', public._week_streak(array(
    select date_trunc('week', date)::date from public.workouts where client_id = p_client
    group by 1 having count(*) >= 2)));

  with ex as (
    select w.date, w.created_at, lower(trim(e->>'name')) as name,
           coalesce((e->>'sets')::numeric, 0) as sets, coalesce((e->>'reps')::numeric, 0) as reps,
           coalesce((e->>'weight')::numeric, 0) as weight
    from public.workouts w, jsonb_array_elements(w.exercises) e
    where w.client_id = p_client and coalesce(trim(e->>'name'), '') <> ''
  )
  select coalesce(sum(sets * reps * weight), 0), count(distinct name) into v, n from ex;
  r := r || jsonb_build_object('tonnage', round(v), 'variety', n);

  -- nový rekord = váha vyšší než všechny dřívější u stejného cviku (první zápis cviku se nepočítá)
  with ex as (
    select w.date, w.created_at, lower(trim(e->>'name')) as name, coalesce((e->>'weight')::numeric, 0) as weight,
           row_number() over () as rn
    from public.workouts w, jsonb_array_elements(w.exercises) e
    where w.client_id = p_client and coalesce((e->>'weight')::numeric, 0) > 0
  ), x as (
    select weight, max(weight) over (partition by name order by date, created_at, rn
                                     rows between unbounded preceding and 1 preceding) as prev
    from ex
  )
  select count(*) into v from x where prev is not null and weight > prev;
  r := r || jsonb_build_object('records', v);

  -- vlastní váha: dřep ≥ TV, bench ≥ TV, mrtvý tah ≥ 1,5 × TV
  n := 0;
  if bw is not null and bw > 0 then
    with ex as (
      select lower(e->>'name') as name, coalesce((e->>'weight')::numeric, 0) as weight
      from public.workouts w, jsonb_array_elements(w.exercises) e where w.client_id = p_client
    )
    select
      (case when coalesce(max(weight) filter (where name like '%dřep%'), 0) >= bw then 1 else 0 end) +
      (case when coalesce(max(weight) filter (where name like '%bench%'), 0) >= bw then 1 else 0 end) +
      (case when coalesce(max(weight) filter (where name like '%mrtvý tah%' and name not like '%rumunsk%'), 0) >= 1.5 * bw then 1 else 0 end)
    into n from ex;
  end if;
  r := r || jsonb_build_object('bodyweight', n);

  -- termíny
  select count(*) into v from public.sessions
    where client_id = p_client and status = 'confirmed' and start_at < now();
  r := r || jsonb_build_object('sessions_done', v);

  n := 0;
  for s in
    select status, cancelled_by from public.sessions
    where client_id = p_client and start_at < now()
      and (status = 'confirmed' or (status = 'cancelled' and cancelled_by = p_client))
    order by start_at desc
  loop
    exit when s.status = 'cancelled';
    n := n + 1;
  end loop;
  r := r || jsonb_build_object('no_excuses', n);

  -- jídlo a voda
  r := r || jsonb_build_object('food_streak', public._day_streak_joker(array(
    select distinct date from public.food_entries where client_id = p_client)));

  if g.protein is not null and g.protein > 0 then
    select count(*) into v from (
      select date from public.food_entries where client_id = p_client
      group by date having sum(coalesce(protein, 0)) >= g.protein) d;
  else v := 0; end if;
  r := r || jsonb_build_object('protein_days', v);

  if g.water_ml is not null and g.water_ml > 0 then
    r := r || jsonb_build_object('water_streak', public._day_streak_joker(array(
      select date from public.water_entries where client_id = p_client
      group by date having sum(ml) >= g.water_ml)));
  else
    r := r || jsonb_build_object('water_streak', 0);
  end if;

  -- v cíli: týdny s aspoň 5 dny v pásmu ±10 % kalorického cíle (pod cílem se nepočítá jako úspěch)
  if g.kcal is not null and g.kcal > 0 then
    select count(*) into v from (
      select date_trunc('week', date) wk from (
        select date from public.food_entries where client_id = p_client
        group by date having sum(kcal) between 0.9 * g.kcal and 1.1 * g.kcal) d
      group by 1 having count(*) >= 5) w;
  else v := 0; end if;
  r := r || jsonb_build_object('kcal_weeks', v);

  select count(distinct barcode) into v from public.food_entries
    where client_id = p_client and scanned and barcode is not null;
  r := r || jsonb_build_object('scanner', v);

  -- tělo
  r := r || jsonb_build_object('measure_weeks', public._week_streak(array(
    select distinct date_trunc('week', date)::date from public.measurements where client_id = p_client)));

  return r;
end;
$$;

-- doplní nově splněné úrovně; vrací jen nově získané
create or replace function public.evaluate_achievements(p_client uuid)
returns setof public.achievements_earned
language plpgsql security definer set search_path = public as $$
declare
  m jsonb;
begin
  if not exists (select 1 from public.profiles where id = p_client and role = 'client') then return; end if;
  m := public.achievement_metrics(p_client);
  return query
    insert into public.achievements_earned (client_id, key, tier)
    select p_client, t.key, t.tier
    from public.achievement_tiers t
    where coalesce((m ->> t.key)::numeric, 0) >= t.threshold
    on conflict (client_id, key, tier) do nothing
    returning *;
end;
$$;

-- trigger: po uložení dat klienta přepočítat odznaky (chyba výpočtu nesmí zablokovat uložení)
create or replace function public._achievements_after_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    perform public.evaluate_achievements(new.client_id);
  exception when others then
    raise warning 'evaluate_achievements selhalo: %', sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists achievements_workouts on public.workouts;
create trigger achievements_workouts after insert on public.workouts
  for each row execute function public._achievements_after_change();
drop trigger if exists achievements_measurements on public.measurements;
create trigger achievements_measurements after insert on public.measurements
  for each row execute function public._achievements_after_change();
drop trigger if exists achievements_food on public.food_entries;
create trigger achievements_food after insert on public.food_entries
  for each row execute function public._achievements_after_change();
drop trigger if exists achievements_water on public.water_entries;
create trigger achievements_water after insert on public.water_entries
  for each row execute function public._achievements_after_change();
drop trigger if exists achievements_sessions on public.sessions;
create trigger achievements_sessions after update of status on public.sessions
  for each row execute function public._achievements_after_change();

-- ---------- funkce pro aplikaci ----------

-- klient: přepočítat (časové věci – proběhlé termíny, série) a vrátit dosud neviděné odznaky
create or replace function public.refresh_achievements()
returns setof public.achievements_earned
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'client') then return; end if;
  perform public.evaluate_achievements(auth.uid());
  return query select * from public.achievements_earned
    where client_id = auth.uid() and not seen order by earned_at, key, tier;
end;
$$;

-- klient nebo jeho trenér: ukazatele, prahy a získané odznaky (pro obrazovku Odznaky)
create or replace function public.achievement_progress(p_client uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_access_client(p_client) then raise exception 'Klient nenalezen.'; end if;
  return jsonb_build_object(
    'metrics', public.achievement_metrics(p_client),
    'tiers', (select coalesce(jsonb_object_agg(key, arr), '{}'::jsonb) from (
               select key, jsonb_agg(threshold order by tier) as arr from public.achievement_tiers group by key) t),
    'earned', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'key', key, 'tier', tier, 'earned_at', earned_at, 'seen', seen)
                                         order by earned_at), '[]'::jsonb)
               from public.achievements_earned where client_id = p_client)
  );
end;
$$;

-- klient: oslavu viděl
create or replace function public.mark_achievements_seen(p_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update public.achievements_earned set seen = true where client_id = auth.uid() and id = any (p_ids);
$$;

-- ---------- práva funkcí ----------

revoke execute on function public._week_streak(date[]) from public, anon, authenticated;
revoke execute on function public._day_streak_joker(date[]) from public, anon, authenticated;
revoke execute on function public.achievement_metrics(uuid) from public, anon, authenticated;
revoke execute on function public.evaluate_achievements(uuid) from public, anon, authenticated;
revoke execute on function public._achievements_after_change() from public, anon, authenticated;
revoke execute on function public.refresh_achievements() from public, anon;
revoke execute on function public.achievement_progress(uuid) from public, anon;
revoke execute on function public.mark_achievements_seen(uuid[]) from public, anon;

grant execute on function public.refresh_achievements() to authenticated;
grant execute on function public.achievement_progress(uuid) to authenticated;
grant execute on function public.mark_achievements_seen(uuid[]) to authenticated;
