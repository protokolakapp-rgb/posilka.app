-- =========================================================
-- Posilka – připomínky termínů a odznaky pro trenéry (fáze 3)
-- Připomínky: pg_cron každých 5 minut zavolá send_session_reminders() → push oběma stranám
-- 24 hodin a 1 hodinu před potvrzeným termínem (druh upozornění „reminders“).
-- Odznaky trenéra: Mentor, Plný kalendář, Vizitka, Hybatel – počítá databáze stejně jako u klientů.
-- Jde spustit opakovaně.
-- =========================================================

-- ---------- připomínky termínů ----------

alter table public.sessions add column if not exists reminded_day_at timestamptz;
alter table public.sessions add column if not exists reminded_hour_at timestamptz;

create or replace function public.send_session_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare
  s public.sessions;
  n int := 0;
  day_word text;
  at_text text;
  place text;
begin
  -- den předem (24 h); termín založený méně než 3 h předem dostane jen hodinovou připomínku
  for s in
    select * from public.sessions
    where status = 'confirmed' and reminded_day_at is null
      and start_at > now() + interval '3 hours' and start_at <= now() + interval '24 hours'
    for update skip locked
  loop
    update public.sessions set reminded_day_at = now() where id = s.id;
    day_word := case (s.start_at at time zone 'Europe/Prague')::date - (now() at time zone 'Europe/Prague')::date
                  when 0 then 'Dnes' when 1 then 'Zítra' else public._when(s.start_at) end;
    at_text := to_char(s.start_at at time zone 'Europe/Prague', 'HH24:MI');
    place := coalesce(' · ' || nullif(trim(s.place), ''), '');
    perform public._notify(s.client_id, 'reminders', day_word || ' v ' || at_text || ' trénink', 'S trenérem ' || public._name(s.trainer_id) || place, '/calendar');
    perform public._notify(s.trainer_id, 'reminders', day_word || ' v ' || at_text || ' trénink', public._name(s.client_id) || place, '/calendar');
    n := n + 1;
  end loop;

  -- hodinu předem
  for s in
    select * from public.sessions
    where status = 'confirmed' and reminded_hour_at is null
      and start_at > now() and start_at <= now() + interval '60 minutes'
    for update skip locked
  loop
    update public.sessions set reminded_hour_at = now() where id = s.id;
    at_text := to_char(s.start_at at time zone 'Europe/Prague', 'HH24:MI');
    place := coalesce(' · ' || nullif(trim(s.place), ''), '');
    perform public._notify(s.client_id, 'reminders', 'Trénink za chvíli (' || at_text || ')', 'S trenérem ' || public._name(s.trainer_id) || place, '/calendar');
    perform public._notify(s.trainer_id, 'reminders', 'Trénink za chvíli (' || at_text || ')', public._name(s.client_id) || place, '/calendar');
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke execute on function public.send_session_reminders() from public, anon, authenticated;

-- přesunutý nebo znovu potvrzený termín: připomínky poslat znovu
create or replace function public._reset_session_reminders()
returns trigger language plpgsql as $$
begin
  if new.start_at is distinct from old.start_at or (new.status = 'confirmed' and old.status is distinct from 'confirmed') then
    new.reminded_day_at := null;
    new.reminded_hour_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists reset_session_reminders on public.sessions;
create trigger reset_session_reminders before update of start_at, status on public.sessions
  for each row execute function public._reset_session_reminders();

-- pg_cron: každých 5 minut (na Supabase je k dispozici; jinde se jen vypíše upozornění)
do $$
begin
  begin
    create extension if not exists pg_cron with schema pg_catalog;
  exception when others then
    create extension if not exists pg_cron;
  end;
  perform cron.schedule('posilka-reminders', '*/5 * * * *', 'select public.send_session_reminders()');
exception when others then
  raise notice 'pg_cron není k dispozici – připomínky termínů se nebudou posílat (%).', sqlerrm;
end $$;

-- ---------- odznaky pro trenéry ----------

insert into public.achievement_tiers (key, tier, threshold)
select k, t, v from (values
  ('mentor',        array[3, 10, 25]),   -- klienti
  ('full_calendar', array[20]),          -- absolvované termíny v jednom měsíci
  ('profile_card',  array[1]),           -- vyplněný veřejný profil
  ('mover',         array[10, 50])       -- klienti splnili výzvy
) as src(k, arr), unnest(arr) with ordinality as u(v, t)
on conflict (key, tier) do update set threshold = excluded.threshold;

create or replace function public.trainer_achievement_metrics(p_trainer uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
  r jsonb := '{}'::jsonb;
  v numeric;
begin
  select * into p from public.profiles where id = p_trainer;

  select count(*) into v from public.profiles where trainer_id = p_trainer and role = 'client';
  r := r || jsonb_build_object('mentor', v);

  select coalesce(max(c), 0) into v from (
    select count(*) c from public.sessions
    where trainer_id = p_trainer and status = 'confirmed' and start_at < now()
    group by date_trunc('month', start_at at time zone 'Europe/Prague')) m;
  r := r || jsonb_build_object('full_calendar', v);

  r := r || jsonb_build_object('profile_card', case when p.listed and coalesce(trim(p.bio), '') <> '' and coalesce(trim(p.city), '') <> ''
    and coalesce(cardinality(p.specializations), 0) > 0 and p.price_per_session is not null then 1 else 0 end);

  select count(*) into v from public.challenge_participants pa join public.challenges c on c.id = pa.challenge_id
    where c.trainer_id = p_trainer and pa.completed_at is not null;
  r := r || jsonb_build_object('mover', v);

  return r;
end;
$$;

-- výpočet odznaků: trenér má vlastní sadu, klient beze změny (včetně výzev z fáze 2)
create or replace function public.evaluate_achievements(p_client uuid)
returns setof public.achievements_earned
language plpgsql security definer set search_path = public as $$
declare
  m jsonb;
  ch record;
  role_ text;
begin
  select role into role_ from public.profiles where id = p_client;
  if role_ = 'trainer' then
    m := public.trainer_achievement_metrics(p_client);
    return query
      insert into public.achievements_earned (client_id, key, tier)
      select p_client, t.key, t.tier from public.achievement_tiers t
      where t.key in ('mentor', 'full_calendar', 'profile_card', 'mover')
        and coalesce((m ->> t.key)::numeric, 0) >= t.threshold
      on conflict (client_id, key, tier) do nothing
      returning *;
    return;
  end if;
  if role_ is distinct from 'client' then return; end if;

  m := public.achievement_metrics(p_client);
  return query
    insert into public.achievements_earned (client_id, key, tier)
    select p_client, t.key, t.tier
    from public.achievement_tiers t
    where t.key not in ('mentor', 'full_calendar', 'profile_card', 'mover')
      and coalesce((m ->> t.key)::numeric, 0) >= t.threshold
    on conflict (client_id, key, tier) do nothing
    returning *;

  for ch in
    select c.id, c.title, c.target from public.challenge_participants p
    join public.challenges c on c.id = p.challenge_id
    where p.client_id = p_client and p.completed_at is null and current_date <= c.ends_on + 1
  loop
    if public.challenge_value(ch.id, p_client) >= ch.target then
      update public.challenge_participants set completed_at = now()
        where challenge_id = ch.id and client_id = p_client and completed_at is null;
      if found then
        return query
          insert into public.achievements_earned (client_id, key, tier, label)
          values (p_client, 'challenge', public._next_special_tier(p_client, 'challenge'), ch.title)
          on conflict (client_id, key, tier) do nothing
          returning *;
        -- Hybatel: trenérovi přibyla splněná výzva
        perform public.evaluate_achievements((select trainer_id from public.challenges where id = ch.id));
      end if;
    end if;
  end loop;
end;
$$;

-- přehled pro obrazovku Odznaky: u trenéra jeho ukazatele
create or replace function public.achievement_progress(p_client uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  is_trainer boolean;
begin
  if not public.can_access_client(p_client) then raise exception 'Klient nenalezen.'; end if;
  select role = 'trainer' into is_trainer from public.profiles where id = p_client;
  return jsonb_build_object(
    'metrics', case when is_trainer then public.trainer_achievement_metrics(p_client) else public.achievement_metrics(p_client) end,
    'tiers', (select coalesce(jsonb_object_agg(key, arr), '{}'::jsonb) from (
               select key, jsonb_agg(threshold order by tier) as arr from public.achievement_tiers group by key) t),
    'earned', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'key', key, 'tier', tier, 'earned_at', earned_at, 'seen', seen,
                                                            'label', label, 'note', note)
                                         order by earned_at), '[]'::jsonb)
               from public.achievements_earned where client_id = p_client),
    'xp', case when is_trainer then jsonb_build_object('total', 0, 'month', 0) else public._xp(p_client) end
  );
end;
$$;

-- oslava i pro trenéry
create or replace function public.refresh_achievements()
returns setof public.achievements_earned
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role in ('client', 'trainer')) then return; end if;
  perform public.evaluate_achievements(auth.uid());
  return query select * from public.achievements_earned
    where client_id = auth.uid() and not seen order by earned_at, key, tier;
end;
$$;

-- po změně termínu přepočítat i trenéra (Plný kalendář)
create or replace function public._achievements_after_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    perform public.evaluate_achievements(new.client_id);
    if tg_table_name = 'sessions' then
      perform public.evaluate_achievements(new.trainer_id);
    end if;
  exception when others then
    raise warning 'evaluate_achievements selhalo: %', sqlerrm;
  end;
  return null;
end;
$$;

-- názvy nových odznaků v textu upozornění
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
    else t || ' ' || public._cz(t, 'den', 'dny', 'dní') end;
  return nm || ' · ' || amt;
end;
$$;

revoke execute on function public.trainer_achievement_metrics(uuid) from public, anon, authenticated;
revoke execute on function public.evaluate_achievements(uuid) from public, anon, authenticated;
revoke execute on function public._ach_title(text, int) from public, anon, authenticated;
revoke execute on function public.achievement_progress(uuid) from public, anon;
revoke execute on function public.refresh_achievements() from public, anon;
grant execute on function public.achievement_progress(uuid) to authenticated;
grant execute on function public.refresh_achievements() to authenticated;
