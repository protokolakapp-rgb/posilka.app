-- =========================================================
-- Posilka – další řada odznaků klienta
--   Cíl a síla:   Na cestě k cíli (25 / 50 / 100 % k cílové váze), Silák (nejlepší dřep / bench / mrtvý tah 1× / 1,5× / 2× vlastní váhy)
--   Vytrvalost:   Dříč (10 / 50 / 100 tréninků), Věrný (1 / 6 / 12 měsíců u trenéra), Návrat (trénink po 3+ týdnech pauzy)
--   Jídlo navíc:  Vláknina, Cukr pod kontrolou, Snídaně (7 / 30 / 100 dní)
--   Skryté:       Novoroční (trénink 1. 1.), Víkendový válečník (víkendy s tréninkem v sobotu i v neděli 1 / 5 / 10),
--                 Lovec výzev (splněné výzvy 1 / 5 / 10) – aplikace je ukáže až po získání
-- achievement_metrics se přejmenuje na _achievement_metrics_base a nová funkce k ní přidá nové ukazatele.
-- Jde spustit opakovaně.
-- =========================================================

-- ---------- od kdy je klient u trenéra (Věrný) ----------

alter table public.profiles add column if not exists trainer_since timestamptz;

create or replace function public._set_trainer_since()
returns trigger language plpgsql as $$
begin
  if new.trainer_id is distinct from old.trainer_id then
    new.trainer_since := case when new.trainer_id is null then null else now() end;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_trainer_since on public.profiles;
create trigger profiles_trainer_since before update of trainer_id on public.profiles
  for each row execute function public._set_trainer_since();

-- dosavadní klienti: přijatá žádost, první termín nebo trénink zapsaný trenérem, jinak teď
update public.profiles p set trainer_since = coalesce(
  (select min(r.decided_at) from public.trainer_requests r
     where r.client_id = p.id and r.trainer_id = p.trainer_id and r.status = 'accepted'),
  least(
    (select min(s.created_at) from public.sessions s where s.client_id = p.id and s.trainer_id = p.trainer_id),
    (select min(w.created_at) from public.workouts w where w.client_id = p.id and w.created_by = p.trainer_id)),
  now())
where p.role = 'client' and p.trainer_id is not null and p.trainer_since is null;

-- ---------- prahy ----------

insert into public.achievement_tiers (key, tier, threshold)
select k, t, v from (values
  ('goal_progress',   array[25, 50, 100]),   -- % cesty od počáteční k cílové váze
  ('strength_ratio',  array[1, 1.5, 2]),     -- nejlepší z dřepu / benche / mrtvého tahu ÷ tělesná váha
  ('workouts_total',  array[10, 50, 100]),
  ('loyal_months',    array[1, 6, 12]),
  ('comeback',        array[1]),
  ('fiber_days',      array[7, 30, 100]),
  ('sugar_days',      array[7, 30, 100]),
  ('breakfast_days',  array[7, 30, 100]),
  ('new_year',        array[1]),
  ('weekend_warrior', array[1, 5, 10]),
  ('challenge_hunter', array[1, 5, 10])
) as src(k, arr), unnest(arr) with ordinality as u(v, t)
on conflict (key, tier) do update set threshold = excluded.threshold;

-- ---------- ukazatele ----------

do $$ begin
  if not exists (select 1 from pg_proc where proname = '_achievement_metrics_base' and pronamespace = 'public'::regnamespace) then
    alter function public.achievement_metrics(uuid) rename to _achievement_metrics_base;
  end if;
end $$;

create or replace function public._achievement_metrics_extra(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  p   public.profiles;
  g   public.nutrition_goals;
  bw  numeric;
  r   jsonb := '{}'::jsonb;
  v   numeric;
begin
  select * into p from public.profiles where id = p_client;
  select * into g from public.nutrition_goals where client_id = p_client;
  select weight into bw from public.measurements where client_id = p_client order by date desc, created_at desc limit 1;

  -- Na cestě k cíli: kolik % cesty od počáteční k cílové váze (podle posledního vážení), 0–100
  v := 0;
  if bw is not null and p.start_weight is not null and p.target_weight is not null
     and abs(p.target_weight - p.start_weight) >= 1 then
    v := greatest(0, least(100, floor((bw - p.start_weight) / (p.target_weight - p.start_weight) * 100)));
  end if;
  r := r || jsonb_build_object('goal_progress', v);

  -- Silák: nejlepší poměr k tělesné váze (dřep, bench, mrtvý tah), na setiny dolů
  v := 0;
  if bw is not null and bw > 0 then
    select coalesce(max(weight), 0) into v from (
      select coalesce((e->>'weight')::numeric, 0) as weight, lower(e->>'name') as name
      from public.workouts w, jsonb_array_elements(w.exercises) e where w.client_id = p_client) x
    where name like '%dřep%' or name like '%bench%' or (name like '%mrtvý tah%' and name not like '%rumunsk%');
    v := round(floor(v / bw * 100) / 100, 2);
  end if;
  r := r || jsonb_build_object('strength_ratio', v);

  -- Dříč: počet tréninků
  select count(*) into v from public.workouts where client_id = p_client;
  r := r || jsonb_build_object('workouts_total', v);

  -- Věrný: celé měsíce u současného trenéra
  v := 0;
  if p.trainer_id is not null and p.trainer_since is not null then
    v := extract(year from age(now(), p.trainer_since)) * 12 + extract(month from age(now(), p.trainer_since));
  end if;
  r := r || jsonb_build_object('loyal_months', v);

  -- Návrat: trénink po aspoň 21 dnech bez tréninku
  select count(*) into v from (
    select date - lag(date) over (order by date) as gap
    from (select distinct date from public.workouts where client_id = p_client) d) x
  where gap >= 21;
  r := r || jsonb_build_object('comeback', v);

  -- Vláknina: dny se splněným cílem vlákniny
  if coalesce(g.fiber, 0) > 0 then
    select count(*) into v from (
      select date from public.food_entries where client_id = p_client
      group by date having sum(coalesce(fiber, 0)) >= g.fiber) d;
  else v := 0; end if;
  r := r || jsonb_build_object('fiber_days', v);

  -- Cukr pod kontrolou: dny pod limitem cukrů, ale jen „opravdové“ dny (aspoň polovina kalorického cíle, jinak 800 kcal)
  if coalesce(g.sugars_max, 0) > 0 then
    select count(*) into v from (
      select date from public.food_entries where client_id = p_client
      group by date
      having sum(coalesce(sugars, 0)) <= g.sugars_max
         and sum(kcal) >= coalesce(nullif(g.kcal, 0) * 0.5, 800)) d;
  else v := 0; end if;
  r := r || jsonb_build_object('sugar_days', v);

  -- Snídaně: dny se zapsanou snídaní
  select count(distinct date) into v from public.food_entries where client_id = p_client and meal = 'snidane';
  r := r || jsonb_build_object('breakfast_days', v);

  -- Novoroční: trénink 1. ledna
  select count(*) into v from public.workouts
    where client_id = p_client and extract(month from date) = 1 and extract(day from date) = 1;
  r := r || jsonb_build_object('new_year', least(v, 1));

  -- Víkendový válečník: víkendy s tréninkem v sobotu i v neděli
  select count(*) into v from (
    select date_trunc('week', date) from public.workouts
    where client_id = p_client and extract(isodow from date) in (6, 7)
    group by 1 having count(distinct extract(isodow from date)) = 2) w;
  r := r || jsonb_build_object('weekend_warrior', v);

  -- Lovec výzev: splněné výzvy od trenéra
  select count(*) into v from public.challenge_participants where client_id = p_client and completed_at is not null;
  r := r || jsonb_build_object('challenge_hunter', v);

  return r;
end;
$$;

create or replace function public.achievement_metrics(p_client uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public._achievement_metrics_base(p_client) || public._achievement_metrics_extra(p_client);
$$;

-- Lovec výzev a Návrat se mají přepočítat i po splnění výzvy (evaluate_achievements už to po výzvě nespouští znovu)
create or replace function public._achievements_after_challenge()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.completed_at is not null and old.completed_at is null then
    begin
      perform public.evaluate_achievements(new.client_id);
    exception when others then
      raise warning 'evaluate_achievements selhalo: %', sqlerrm;
    end;
  end if;
  return null;
end;
$$;

drop trigger if exists challenge_participants_achievements on public.challenge_participants;
create trigger challenge_participants_achievements after update of completed_at on public.challenge_participants
  for each row execute function public._achievements_after_challenge();

-- ---------- názvy v upozorněních ----------

create or replace function public._ach_title(p_key text, p_tier int)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  t numeric;
  cnt int;
  nm text;
  amt text;
begin
  select threshold into t from public.achievement_tiers where key = p_key and tier = p_tier;
  select count(*) into cnt from public.achievement_tiers where key = p_key;
  nm := case p_key
    when 'first_workout' then 'První krok' when 'streak_weeks' then 'Série' when 'tonnage' then 'Tunový klub'
    when 'records' then 'Rekordman' when 'variety' then 'Všestranný' when 'bodyweight' then 'Vlastní váha'
    when 'sessions_done' then 'Spolehlivý' when 'no_excuses' then 'Bez výmluv' when 'food_streak' then 'Zapisovatel'
    when 'protein_days' then 'Proteinová mašina' when 'water_streak' then 'Pitný režim' when 'kcal_weeks' then 'V cíli'
    when 'scanner' then 'Skener' when 'measure_weeks' then 'Měřím se'
    when 'mentor' then 'Mentor' when 'full_calendar' then 'Plný kalendář' when 'profile_card' then 'Vizitka' when 'mover' then 'Hybatel'
    when 'goal_progress' then 'Na cestě k cíli' when 'strength_ratio' then 'Silák' when 'workouts_total' then 'Dříč'
    when 'loyal_months' then 'Věrný' when 'comeback' then 'Návrat' when 'fiber_days' then 'Vláknina'
    when 'sugar_days' then 'Cukr pod kontrolou' when 'breakfast_days' then 'Snídaně' when 'new_year' then 'Novoroční'
    when 'weekend_warrior' then 'Víkendový válečník' when 'challenge_hunter' then 'Lovec výzev'
    else p_key end;
  if t is null or cnt <= 1 then return nm; end if;
  amt := case
    when p_key in ('streak_weeks', 'kcal_weeks', 'measure_weeks') then t || ' ' || public._cz(t, 'týden', 'týdny', 'týdnů')
    when p_key = 'tonnage' then (t / 1000)::int || ' t'
    when p_key = 'records' then t || ' ' || public._cz(t, 'rekord', 'rekordy', 'rekordů')
    when p_key = 'variety' then t || ' ' || public._cz(t, 'cvik', 'cviky', 'cviků')
    when p_key = 'bodyweight' then t || ' ze 3'
    when p_key = 'sessions_done' then t || ' ' || public._cz(t, 'termín', 'termíny', 'termínů')
    when p_key = 'no_excuses' then t || ' v řadě'
    when p_key = 'scanner' then t || ' ' || public._cz(t, 'výrobek', 'výrobky', 'výrobků')
    when p_key = 'mentor' then t || ' ' || public._cz(t, 'klient', 'klienti', 'klientů')
    when p_key = 'mover' then t || ' ' || public._cz(t, 'splněná výzva', 'splněné výzvy', 'splněných výzev')
    when p_key = 'goal_progress' then t::int || ' %'
    when p_key = 'strength_ratio' then replace(trim(trailing '.' from trim(trailing '0' from t::text)), '.', ',') || '× vlastní váha'
    when p_key = 'workouts_total' then t || ' ' || public._cz(t, 'trénink', 'tréninky', 'tréninků')
    when p_key = 'loyal_months' then t || ' ' || public._cz(t, 'měsíc', 'měsíce', 'měsíců')
    when p_key = 'weekend_warrior' then t || ' ' || public._cz(t, 'víkend', 'víkendy', 'víkendů')
    when p_key = 'challenge_hunter' then t || ' ' || public._cz(t, 'výzva', 'výzvy', 'výzev')
    else t || ' ' || public._cz(t, 'den', 'dny', 'dní') end;
  return nm || ' · ' || amt;
end;
$$;

revoke execute on function public._achievement_metrics_base(uuid) from public, anon, authenticated;
revoke execute on function public._achievement_metrics_extra(uuid) from public, anon, authenticated;
revoke execute on function public.achievement_metrics(uuid) from public, anon, authenticated;
revoke execute on function public._ach_title(text, int) from public, anon, authenticated;
