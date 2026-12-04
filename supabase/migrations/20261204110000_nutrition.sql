-- =========================================================
-- Posilka – kalorické tabulky: jídelníček, voda, vlastní potraviny, denní cíle
-- Jde spustit opakovaně.
-- =========================================================

-- vlastní potraviny uživatele (hodnoty na 100 g)
create table if not exists public.foods (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 120),
  brand      text check (brand is null or length(brand) <= 120),
  barcode    text check (barcode is null or barcode ~ '^[0-9]{6,14}$'),
  kcal       numeric(6, 1) not null check (kcal between 0 and 1000),
  protein    numeric(5, 1) check (protein between 0 and 100),
  carbs      numeric(5, 1) check (carbs between 0 and 100),
  sugars     numeric(5, 1) check (sugars between 0 and 100),
  fat        numeric(5, 1) check (fat between 0 and 100),
  fiber      numeric(5, 1) check (fiber between 0 and 100),
  serving_g  numeric(6, 1) check (serving_g > 0 and serving_g <= 5000),
  created_at timestamptz not null default now()
);
create index if not exists foods_owner_idx on public.foods (owner_id, name);
create index if not exists foods_barcode_idx on public.foods (owner_id, barcode);

-- snědené porce (hodnoty už přepočtené na porci)
create table if not exists public.food_entries (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.profiles (id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  date       date not null default current_date,
  meal       text not null check (meal in ('snidane', 'obed', 'vecere', 'svacina')),
  name       text not null check (length(trim(name)) between 1 and 160),
  brand      text,
  barcode    text,
  source     text not null default 'custom' check (source in ('off', 'custom')),
  grams      numeric(7, 1) not null check (grams > 0 and grams <= 10000),
  kcal       numeric(7, 1) not null check (kcal >= 0 and kcal <= 20000),
  protein    numeric(6, 1) check (protein >= 0),
  carbs      numeric(6, 1) check (carbs >= 0),
  sugars     numeric(6, 1) check (sugars >= 0),
  fat        numeric(6, 1) check (fat >= 0),
  fiber      numeric(6, 1) check (fiber >= 0),
  created_at timestamptz not null default now()
);
create index if not exists food_entries_client_date_idx on public.food_entries (client_id, date);

-- vypitá voda
create table if not exists public.water_entries (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.profiles (id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  date       date not null default current_date,
  ml         int not null check (ml between 1 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists water_entries_client_date_idx on public.water_entries (client_id, date);

-- denní cíle klienta (nastavuje trenér; klient bez trenéra sám sobě)
create table if not exists public.nutrition_goals (
  client_id  uuid primary key references public.profiles (id) on delete cascade,
  kcal       int check (kcal between 500 and 10000),
  protein    int check (protein between 0 and 1000),
  carbs      int check (carbs between 0 and 2000),
  fat        int check (fat between 0 and 1000),
  fiber      int check (fiber between 0 and 200),
  sugars_max int check (sugars_max between 0 and 1000),
  water_ml   int check (water_ml between 0 and 10000),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------- pravidla ----------

alter table public.foods           enable row level security;
alter table public.food_entries    enable row level security;
alter table public.water_entries   enable row level security;
alter table public.nutrition_goals enable row level security;

drop policy if exists "foods: own" on public.foods;
create policy "foods: own" on public.foods for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "food: read" on public.food_entries;
create policy "food: read" on public.food_entries for select to authenticated
  using (public.can_access_client(client_id));
drop policy if exists "food: create" on public.food_entries;
create policy "food: create" on public.food_entries for insert to authenticated
  with check (created_by = auth.uid() and public.can_access_client(client_id));
drop policy if exists "food: delete" on public.food_entries;
create policy "food: delete" on public.food_entries for delete to authenticated
  using (public.can_access_client(client_id));

drop policy if exists "water: read" on public.water_entries;
create policy "water: read" on public.water_entries for select to authenticated
  using (public.can_access_client(client_id));
drop policy if exists "water: create" on public.water_entries;
create policy "water: create" on public.water_entries for insert to authenticated
  with check (created_by = auth.uid() and public.can_access_client(client_id));
drop policy if exists "water: delete" on public.water_entries;
create policy "water: delete" on public.water_entries for delete to authenticated
  using (public.can_access_client(client_id));

drop policy if exists "goals: read" on public.nutrition_goals;
create policy "goals: read" on public.nutrition_goals for select to authenticated
  using (public.can_access_client(client_id));

-- cíle: trenér svému klientovi, nebo klient bez trenéra sám sobě
create or replace function public.set_nutrition_goals(
  p_client uuid, p_kcal int, p_protein int, p_carbs int, p_fat int,
  p_fiber int, p_sugars_max int, p_water_ml int
)
returns public.nutrition_goals
language plpgsql security definer set search_path = public as $$
declare
  g public.nutrition_goals;
begin
  if not (public.is_my_client(p_client)
          or (p_client = auth.uid() and public.my_trainer_id() is null
              and exists (select 1 from public.profiles where id = auth.uid() and role = 'client'))) then
    raise exception 'Cíle nastavuje trenér.';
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

-- ---------- práva (nové projekty Supabase je nedávají automaticky) ----------

grant select, insert, update, delete on public.foods to authenticated;
grant select, insert, delete on public.food_entries to authenticated;
grant select, insert, delete on public.water_entries to authenticated;
grant select on public.nutrition_goals to authenticated;
revoke insert, update, delete on public.nutrition_goals from authenticated, anon;

revoke execute on function public.set_nutrition_goals(uuid, int, int, int, int, int, int, int) from public, anon;
grant execute on function public.set_nutrition_goals(uuid, int, int, int, int, int, int, int) to authenticated;
