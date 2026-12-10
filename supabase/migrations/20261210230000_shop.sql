-- Obchod Posilky (modul `shop`, zatím vypnutý): katalog vybraných produktů, nákup proběhne v e-shopu na Shoptetu.
-- Aplikace jen ukazuje produkty a otevře jejich stránku v e-shopu; objednávky, platby, faktury a dropshipping řeší Shoptet.
-- Produkty zatím zapisuje správce v Supabase (Table editor → shop_products), později noční synchronizace z XML exportu Shoptetu
-- (external_id = kód produktu v Shoptetu). Plán: claude/posilka-eshop.md v projektu.

alter table public.app_modules drop constraint if exists app_modules_key_check;
alter table public.app_modules add constraint app_modules_key_check check (key in ('trainers', 'gamification', 'social', 'shop'));
insert into public.app_modules (key, enabled) values ('shop', false) on conflict (key) do nothing;

-- obchod si může každý skrýt sám (jako gamifikaci a komunitu)
alter table public.profiles drop constraint if exists profiles_modules_off_check;
alter table public.profiles add constraint profiles_modules_off_check
  check (modules_off <@ array['gamification', 'social', 'shop']::text[]);

create table if not exists public.shop_products (
  id uuid primary key default gen_random_uuid(),
  -- kód produktu v Shoptetu (pro synchronizaci), ručně zadané produkty ho mít nemusí
  external_id text unique,
  -- gear = vybavení, supplement = doplněk stravy (v aplikaci se tak označí a dostane povinné upozornění)
  kind text not null check (kind in ('gear', 'supplement')),
  category text not null default '' check (char_length(category) <= 40),
  name text not null check (char_length(name) between 2 and 120),
  -- krátký popis bez zdravotních tvrzení (nařízení (ES) 1924/2006) – plné údaje jsou v e-shopu
  short text not null default '' check (char_length(short) <= 300),
  price_czk numeric(10, 2) not null check (price_czk > 0),
  -- původní cena při slevě (jinak prázdné)
  old_price_czk numeric(10, 2) check (old_price_czk is null or old_price_czk > price_czk),
  image_url text check (image_url is null or image_url ~ '^https://'),
  url text not null check (url ~ '^https://'),
  in_stock boolean not null default true,
  active boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists shop_products_list_idx on public.shop_products (active, sort, name);

alter table public.shop_products enable row level security;
drop policy if exists "shop_products: read" on public.shop_products;
-- vidí jen přihlášení se zapnutým modulem, jen aktivní produkty; zápis z aplikace žádný
create policy "shop_products: read" on public.shop_products for select to authenticated
  using (active and public.module_on('shop', auth.uid()));
revoke all on public.shop_products from anon, authenticated;
grant select on public.shop_products to authenticated;

create or replace function public._shop_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists shop_products_touch on public.shop_products;
create trigger shop_products_touch before update on public.shop_products for each row execute function public._shop_touch();
