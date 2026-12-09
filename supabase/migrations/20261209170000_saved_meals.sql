-- Fáze 5d (1. část): uložená jídla a recepty. Vidí a mění je jen autor.
-- items = suroviny s hodnotami na uvedené gramy: [{ name, brand, grams, kcal, protein, carbs, sugars, fat, fiber }]
-- Do jídelníčku se přidávají jako jedna položka (součet × porce / servings) – to dělá aplikace přes food_entries.

create table if not exists public.saved_meals (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 80),
  servings   int  not null default 1 check (servings between 1 and 50),
  note       text check (note is null or length(note) <= 3000),
  items      jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  used_at    timestamptz
);
create index if not exists saved_meals_owner_idx on public.saved_meals (owner_id, used_at desc nulls last);

-- každá surovina: název a nezáporná čísla v rozumném rozsahu
create or replace function public._valid_meal_items(p jsonb)
returns boolean language sql immutable as $$
  select coalesce(bool_and(
           length(trim(coalesce(i ->> 'name', ''))) between 1 and 160
           and coalesce((i ->> 'grams')::numeric, -1) > 0 and (i ->> 'grams')::numeric <= 10000
           and coalesce((i ->> 'kcal')::numeric, -1) between 0 and 20000
           and coalesce((i ->> 'protein')::numeric, 0) >= 0 and coalesce((i ->> 'carbs')::numeric, 0) >= 0
           and coalesce((i ->> 'sugars')::numeric, 0) >= 0 and coalesce((i ->> 'fat')::numeric, 0) >= 0
           and coalesce((i ->> 'fiber')::numeric, 0) >= 0), false)
    from jsonb_array_elements(p) i;
$$;
alter table public.saved_meals drop constraint if exists saved_meals_items_valid;
alter table public.saved_meals add constraint saved_meals_items_valid check (public._valid_meal_items(items));

alter table public.saved_meals enable row level security;
revoke all on public.saved_meals from anon;
grant select, insert, update, delete on public.saved_meals to authenticated;

drop policy if exists "saved_meals: own" on public.saved_meals;
create policy "saved_meals: own" on public.saved_meals for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- nejvýš 200 uložených jídel na člověka
create or replace function public._saved_meals_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.saved_meals where owner_id = new.owner_id) >= 200 then
    raise exception 'Uložených jídel je moc (nejvýš 200) – nějaká smaž.';
  end if;
  return new;
end $$;
drop trigger if exists saved_meals_limit on public.saved_meals;
create trigger saved_meals_limit before insert on public.saved_meals for each row execute function public._saved_meals_limit();
revoke execute on function public._saved_meals_limit() from public, anon, authenticated;
