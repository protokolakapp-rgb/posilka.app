-- =========================================================
-- Posilka – moduly, které jdou zapnout a vypnout
--   trainers      – trenéři, klienti, termíny, žádosti, seznam trenérů (teď vypnuto)
--   gamification  – odznaky, XP, úrovně, výzvy, žebříček, questy
--   social        – profily, přátelé, feed… (připraveno, zatím vypnuto)
-- Dva vypínače:
--   1) app_modules.enabled – pro celou aplikaci (mění správce v Supabase: Table editor → app_modules)
--   2) profiles.modules_off – uživatel si gamifikaci nebo sociální síť vypne sám (trenéry ne)
-- module_on(klíč, uživatel) = zapnuto v aplikaci a uživatel ho nevypnul.
-- Jde spustit opakovaně.
-- =========================================================

create table if not exists public.app_modules (
  key        text primary key check (key in ('trainers', 'gamification', 'social')),
  enabled    boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.app_modules (key, enabled) values
  ('trainers', false), ('gamification', true), ('social', false)
on conflict (key) do nothing;

alter table public.app_modules enable row level security;
drop policy if exists "app_modules: read" on public.app_modules;
create policy "app_modules: read" on public.app_modules for select to anon, authenticated using (true);
grant select on public.app_modules to anon, authenticated;

alter table public.profiles add column if not exists modules_off text[] not null default '{}';
do $$ begin
  alter table public.profiles add constraint profiles_modules_off_check
    check (modules_off <@ array['gamification', 'social']::text[]);
exception when duplicate_object then null;
end $$;
grant update (modules_off) on public.profiles to authenticated;

create or replace function public.module_on(p_key text, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select enabled from public.app_modules where key = p_key), false)
     and not coalesce((select p_key = any (modules_off) from public.profiles where id = p_user), false);
$$;
grant execute on function public.module_on(text, uuid) to authenticated;

-- ---------- upozornění jen pro zapnuté moduly ----------

create or replace function public._notify(p_user uuid, p_kind text, p_title text, p_body text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare
  msgs jsonb;
  n int;
  m text := case
    when p_kind in ('sessions', 'requests', 'reminders', 'activity') then 'trainers'
    when p_kind in ('badges', 'challenges', 'streak') then 'gamification'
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

-- ---------- trenéři vypnutí: nové vazby nevznikají ----------

create or replace function public._trainers_on()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select enabled from public.app_modules where key = 'trainers'), false);
$$;

create or replace function public._guard_trainers()
returns trigger language plpgsql as $$
begin
  if not public._trainers_on() then
    raise exception 'Trenéři jsou v Posilce dočasně vypnutí.';
  end if;
  return new;
end;
$$;

-- žádost o trénink, nový termín
drop trigger if exists trainer_requests_guard on public.trainer_requests;
create trigger trainer_requests_guard before insert on public.trainer_requests
  for each row execute function public._guard_trainers();
drop trigger if exists sessions_guard on public.sessions;
create trigger sessions_guard before insert on public.sessions
  for each row execute function public._guard_trainers();

-- připojení k trenérovi kódem / QR a nové trenérské účty
create or replace function public._guard_trainer_link()
returns trigger language plpgsql as $$
begin
  if public._trainers_on() then return new; end if;
  if tg_op = 'INSERT' and new.role = 'trainer' then
    raise exception 'Trenéři jsou v Posilce dočasně vypnutí.';
  end if;
  if tg_op = 'UPDATE' and new.trainer_id is not null and new.trainer_id is distinct from old.trainer_id then
    raise exception 'Trenéři jsou v Posilce dočasně vypnutí.';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_trainer_guard on public.profiles;
create trigger profiles_trainer_guard before insert or update of trainer_id, role on public.profiles
  for each row execute function public._guard_trainer_link();

-- dosavadní trenér se přepne na sportovce; jeho klienti zůstanou bez trenéra (jejich data zůstávají)
create or replace function public.switch_to_athlete()
returns public.profiles language plpgsql security definer set search_path = public as $$
declare
  p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'Nejdřív se přihlas.'; end if;
  if p.role <> 'trainer' then return p; end if;
  update public.profiles set trainer_id = null where trainer_id = p.id and role = 'client';
  update public.trainer_requests set status = 'cancelled', decided_at = now() where trainer_id = p.id and status = 'pending';
  update public.profiles set role = 'client', listed = false where id = p.id returning * into p;
  return p;
end;
$$;
revoke execute on function public.switch_to_athlete() from public, anon;
grant execute on function public.switch_to_athlete() to authenticated;

-- denní cíle: bez trenérů si je každý nastavuje sám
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
  if not ((public._trainers_on() and public.is_my_client(p_client))
          or (p_client = auth.uid()
              and exists (select 1 from public.profiles where id = auth.uid() and role = 'client')
              and (t is null or not public._trainers_on()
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

grant execute on function public._trainers_on() to authenticated;
revoke execute on function public._notify(uuid, text, text, text, text) from public, anon, authenticated;
