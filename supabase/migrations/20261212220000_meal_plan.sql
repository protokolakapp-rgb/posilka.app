-- Modul Jídelníček (`mealplan`): plán jídel na dny dopředu, „Doplň mi den“ a nákupní seznam.
-- Zapisování jídla (food_entries) zůstává mimo modul – vypnutím zmizí jen plánování a návrhy.
-- Vidí a mění jen autor. Přidání do deníku dělá aplikace: vloží food_entries a u položky plánu nastaví done_entry
-- (smazání záznamu v deníku vrátí položku plánu do stavu „nesnědeno“ – on delete set null).

alter table public.app_modules drop constraint if exists app_modules_key_check;
alter table public.app_modules add constraint app_modules_key_check
  check (key in ('trainers', 'gamification', 'social', 'shop', 'mealplan'));
insert into public.app_modules (key, enabled) values ('mealplan', true) on conflict (key) do nothing;

-- jídelníček si může každý skrýt sám
alter table public.profiles drop constraint if exists profiles_modules_off_check;
alter table public.profiles add constraint profiles_modules_off_check
  check (modules_off <@ array['gamification', 'social', 'shop', 'mealplan']::text[]);

-- suroviny pro nákupní seznam: [{ name, brand, grams }]
create or replace function public._valid_ingredients(p jsonb)
returns boolean language sql immutable as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 60
     and coalesce((select bool_and(
           length(trim(coalesce(i ->> 'name', ''))) between 1 and 160
           and coalesce((i ->> 'grams')::numeric, -1) > 0 and (i ->> 'grams')::numeric <= 100000)
         from jsonb_array_elements(p) i), true);
$$;

create table if not exists public.meal_plan_items (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  day           date not null,
  meal          text not null check (meal in ('snidane', 'obed', 'vecere', 'svacina')),
  name          text not null check (length(trim(name)) between 1 and 160),
  brand         text check (brand is null or length(brand) <= 160),
  barcode       text check (barcode is null or length(barcode) <= 40),
  source        text not null default 'custom' check (source in ('off', 'custom')),
  grams         numeric(7, 1) not null check (grams > 0 and grams <= 10000),
  kcal          numeric(7, 1) not null check (kcal >= 0 and kcal <= 20000),
  protein       numeric(6, 1) check (protein >= 0),
  carbs         numeric(6, 1) check (carbs >= 0),
  sugars        numeric(6, 1) check (sugars >= 0),
  fat           numeric(6, 1) check (fat >= 0),
  fiber         numeric(6, 1) check (fiber >= 0),
  -- naplánované uložené jídlo (recept) a kolik porcí; po smazání jídla zůstane položka s hodnotami
  saved_meal_id uuid references public.saved_meals (id) on delete set null,
  portions      numeric(4, 1) check (portions is null or (portions > 0 and portions <= 50)),
  ingredients   jsonb not null default '[]' check (public._valid_ingredients(ingredients)),
  -- záznam v deníku, kterým se položka „snědla“
  done_entry    uuid references public.food_entries (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists meal_plan_items_owner_day_idx on public.meal_plan_items (owner_id, day);
create index if not exists meal_plan_items_saved_meal_idx on public.meal_plan_items (saved_meal_id);
create index if not exists meal_plan_items_done_entry_idx on public.meal_plan_items (done_entry);

alter table public.meal_plan_items enable row level security;
revoke all on public.meal_plan_items from anon;
grant select, insert, update, delete on public.meal_plan_items to authenticated;
drop policy if exists "meal_plan_items: own" on public.meal_plan_items;
create policy "meal_plan_items: own" on public.meal_plan_items for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.module_on('mealplan', (select auth.uid()))))
  with check (owner_id = (select auth.uid()) and (select public.module_on('mealplan', (select auth.uid()))));

-- autor je vždy přihlášený; plán nejvýš 14 dní zpět a 60 dní dopředu, nejvýš 400 položek od včerejška dál;
-- done_entry jen vlastní záznam v deníku ze stejného dne
create or replace function public._meal_plan_check()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- autor se nastaví při vložení a už se nemění (změnu done_entry přes „on delete set null“ může spustit i smazání záznamu v deníku)
  if tg_op = 'INSERT' then new.owner_id := auth.uid(); else new.owner_id := old.owner_id; end if;
  if tg_op = 'INSERT' or new.day is distinct from old.day then
    if new.day < current_date - 14 or new.day > current_date + 60 then
      raise exception 'Plánovat jde nejvýš 60 dní dopředu (a 14 dní zpět).';
    end if;
  end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.meal_plan_items where owner_id = new.owner_id and day >= current_date - 1) >= 400 then
      raise exception 'V plánu je moc položek (nejvýš 400) – nějaké smaž.';
    end if;
    -- staré plány (přes 90 dní) se uklidí samy
    delete from public.meal_plan_items where owner_id = new.owner_id and day < current_date - 90;
  end if;
  if new.done_entry is not null and new.done_entry is distinct from (case when tg_op = 'UPDATE' then old.done_entry end) then
    if not exists (select 1 from public.food_entries e where e.id = new.done_entry and e.client_id = new.owner_id and e.date = new.day) then
      raise exception 'Záznam v deníku nepatří k téhle položce plánu.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists meal_plan_items_check on public.meal_plan_items;
create trigger meal_plan_items_check before insert or update on public.meal_plan_items
  for each row execute function public._meal_plan_check();
revoke execute on function public._meal_plan_check() from public, anon, authenticated;

-- ---------- nákupní seznam ----------
-- položky z plánu (from_plan, sečtené podle názvu – key = malými písmeny) se přegenerují tlačítkem; vlastní zůstanou
create table if not exists public.shopping_items (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  key        text not null check (length(key) between 1 and 160),
  name       text not null check (length(trim(name)) between 1 and 160),
  amount_g   numeric(8, 1) check (amount_g is null or (amount_g > 0 and amount_g <= 1000000)),
  uses       int not null default 1 check (uses between 1 and 1000),
  from_plan  boolean not null default false,
  checked    boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists shopping_items_owner_idx on public.shopping_items (owner_id, checked, name);

alter table public.shopping_items enable row level security;
revoke all on public.shopping_items from anon;
grant select, insert, update, delete on public.shopping_items to authenticated;
drop policy if exists "shopping_items: own" on public.shopping_items;
create policy "shopping_items: own" on public.shopping_items for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.module_on('mealplan', (select auth.uid()))))
  with check (owner_id = (select auth.uid()) and (select public.module_on('mealplan', (select auth.uid()))));

create or replace function public._shopping_check()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.owner_id := auth.uid(); else new.owner_id := old.owner_id; end if;
  if tg_op = 'INSERT' and (select count(*) from public.shopping_items where owner_id = new.owner_id) >= 300 then
    raise exception 'Nákupní seznam je moc dlouhý (nejvýš 300 položek).';
  end if;
  return new;
end $$;
drop trigger if exists shopping_items_check on public.shopping_items;
create trigger shopping_items_check before insert or update on public.shopping_items
  for each row execute function public._shopping_check();
revoke execute on function public._shopping_check() from public, anon, authenticated;
