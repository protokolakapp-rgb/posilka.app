-- =========================================================
-- Posilka – tělo a cíl klienta → doporučená denní potřeba v Jídle
-- profiles: pohlaví, rok narození, výška, aktivita, počáteční a cílová váha, cíl (zhubnout / udržet / nabrat).
-- Výpočet (Mifflin–St Jeor) dělá aplikace; databáze jen ukládá údaje a cíle.
-- Údaje mění klient sám nebo jeho trenér (set_body_profile). Vidí je jen klient a jeho trenér (pravidlo profiles: read).
-- Denní cíle: klient s trenérem si je smí nastavit sám, dokud mu je trenér nenastavil
-- (řádek chybí nebo ho naposledy uložil klient). Jde spustit opakovaně.
-- =========================================================

alter table public.profiles add column if not exists sex text;
alter table public.profiles add column if not exists birth_year int;
alter table public.profiles add column if not exists height_cm int;
alter table public.profiles add column if not exists activity text;
alter table public.profiles add column if not exists start_weight numeric(5, 1);
alter table public.profiles add column if not exists target_weight numeric(5, 1);
alter table public.profiles add column if not exists body_goal text;

do $$ begin
  alter table public.profiles add constraint profiles_body_check check (
    (sex is null or sex in ('m', 'f'))
    and (birth_year is null or birth_year between 1920 and 2015)
    and (height_cm is null or height_cm between 100 and 250)
    and (activity is null or activity in ('sedentary', 'light', 'moderate', 'active', 'very_active'))
    and (start_weight is null or (start_weight > 20 and start_weight < 400))
    and (target_weight is null or (target_weight > 20 and target_weight < 400))
    and (body_goal is null or body_goal in ('lose', 'maintain', 'gain'))
  );
exception when duplicate_object then null;
end $$;

-- údaje o těle: klient sám sobě, nebo trenér svému klientovi
create or replace function public.set_body_profile(
  p_client uuid, p_sex text, p_birth_year int, p_height_cm int, p_activity text,
  p_start_weight numeric, p_target_weight numeric, p_body_goal text
)
returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  p public.profiles;
begin
  if not ((p_client = auth.uid() and exists (select 1 from public.profiles where id = auth.uid() and role = 'client'))
          or public.is_my_client(p_client)) then
    raise exception 'Údaje o těle si zadává klient nebo jeho trenér.';
  end if;
  update public.profiles set
    sex = p_sex, birth_year = p_birth_year, height_cm = p_height_cm, activity = p_activity,
    start_weight = p_start_weight, target_weight = p_target_weight, body_goal = p_body_goal
  where id = p_client
  returning * into p;
  -- první vážení: počáteční váha se rovnou zapíše i do Pokroku → Váha
  if p_start_weight is not null and not exists (select 1 from public.measurements where client_id = p_client) then
    insert into public.measurements (client_id, created_by, weight) values (p_client, auth.uid(), p_start_weight);
  end if;
  return p;
end;
$$;

-- denní cíle: trenér svému klientovi; klient sám sobě, když nemá trenéra
-- nebo když mu je trenér ještě nenastavil
create or replace function public.set_nutrition_goals(
  p_client uuid, p_kcal int, p_protein int, p_carbs int, p_fat int,
  p_fiber int, p_sugars_max int, p_water_ml int
)
returns public.nutrition_goals
language plpgsql security definer set search_path = public as $$
declare
  g public.nutrition_goals;
  t uuid := public.my_trainer_id();
begin
  if not (public.is_my_client(p_client)
          or (p_client = auth.uid()
              and exists (select 1 from public.profiles where id = auth.uid() and role = 'client')
              and (t is null
                   or not exists (select 1 from public.nutrition_goals where client_id = p_client and updated_by is distinct from p_client)))) then
    raise exception 'Cíle ti nastavil trenér – změnit je může on.';
  end if;
  insert into public.nutrition_goals as n
    (client_id, kcal, protein, carbs, fat, fiber, sugars_max, water_ml, updated_by, updated_at)
  values (p_client, p_kcal, p_protein, p_carbs, p_fat, p_fiber, p_sugars_max, p_water_ml, auth.uid(), now())
  on conflict (client_id) do update set
    kcal = excluded.kcal, protein = excluded.protein, carbs = excluded.carbs, fat = excluded.fat,
    fiber = excluded.fiber, sugars_max = excluded.sugars_max, water_ml = excluded.water_ml,
    updated_by = excluded.updated_by, updated_at = now()
  returning * into g;
  return g;
end;
$$;

revoke execute on function public.set_body_profile(uuid, text, int, int, text, numeric, numeric, text) from public, anon;
grant execute on function public.set_body_profile(uuid, text, int, int, text, numeric, numeric, text) to authenticated;
revoke execute on function public.set_nutrition_goals(uuid, int, int, int, int, int, int, int) from public, anon;
grant execute on function public.set_nutrition_goals(uuid, int, int, int, int, int, int, int) to authenticated;
