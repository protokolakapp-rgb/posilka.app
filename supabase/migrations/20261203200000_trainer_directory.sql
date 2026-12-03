-- =========================================================
-- Posilka – veřejné profily trenérů, vyhledávání a žádosti o trénink
-- Jde spustit opakovaně.
-- =========================================================

-- ---------- veřejný profil trenéra (sloupce v profiles) ----------

alter table public.profiles
  add column if not exists bio               text check (bio is null or length(bio) <= 2000),
  add column if not exists city              text check (city is null or length(city) <= 80),
  add column if not exists gym               text check (gym is null or length(gym) <= 120),
  add column if not exists specializations   text[] not null default '{}',
  add column if not exists price_per_session int check (price_per_session is null or price_per_session between 0 and 100000),
  add column if not exists experience_years  int check (experience_years is null or experience_years between 0 and 80),
  add column if not exists offers_online     boolean not null default false,
  add column if not exists offers_in_person  boolean not null default true,
  add column if not exists accepting_clients boolean not null default true,
  add column if not exists free_trial        boolean not null default false,
  add column if not exists listed            boolean not null default false; -- zobrazit v seznamu trenérů

-- vlastní profil smí uživatel měnit (zbytek dál jen přes funkce)
grant update (name, contact, goal,
  bio, city, gym, specializations, price_per_session, experience_years,
  offers_online, offers_in_person, accepting_clients, free_trial, listed)
  on public.profiles to authenticated;

-- ---------- vyhledávání (vrací jen veřejné údaje, ne kontakt ani kód trenéra) ----------

drop function if exists public.search_trainers(text, text, text, int, boolean, boolean, boolean, boolean);
create function public.search_trainers(
  p_query       text    default null,
  p_city        text    default null,
  p_specialization text default null,
  p_max_price   int     default null,
  p_online      boolean default null,
  p_in_person   boolean default null,
  p_accepting   boolean default null,
  p_free_trial  boolean default null
)
returns table (
  id uuid, name text, bio text, city text, gym text, specializations text[], price_per_session int,
  experience_years int, offers_online boolean, offers_in_person boolean, accepting_clients boolean, free_trial boolean
)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.bio, p.city, p.gym, p.specializations, p.price_per_session,
         p.experience_years, p.offers_online, p.offers_in_person, p.accepting_clients, p.free_trial
  from public.profiles p
  where p.role = 'trainer' and p.listed
    and (nullif(trim(p_query), '') is null
         or p.name ilike '%' || trim(p_query) || '%'
         or p.bio  ilike '%' || trim(p_query) || '%'
         or p.gym  ilike '%' || trim(p_query) || '%')
    and (nullif(trim(p_city), '') is null or p.city ilike '%' || trim(p_city) || '%')
    and (nullif(trim(p_specialization), '') is null or trim(p_specialization) = any (p.specializations))
    and (p_max_price is null or (p.price_per_session is not null and p.price_per_session <= p_max_price))
    and (p_online is not true or p.offers_online)
    and (p_in_person is not true or p.offers_in_person)
    and (p_accepting is not true or p.accepting_clients)
    and (p_free_trial is not true or p.free_trial)
  order by p.accepting_clients desc, p.name
  limit 100;
$$;

-- stránka jednoho trenéra: veřejný trenér, nebo můj vlastní trenér
drop function if exists public.get_trainer(uuid);
create function public.get_trainer(p_id uuid)
returns table (
  id uuid, name text, bio text, city text, gym text, specializations text[], price_per_session int,
  experience_years int, offers_online boolean, offers_in_person boolean, accepting_clients boolean, free_trial boolean,
  listed boolean
)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.bio, p.city, p.gym, p.specializations, p.price_per_session,
         p.experience_years, p.offers_online, p.offers_in_person, p.accepting_clients, p.free_trial, p.listed
  from public.profiles p
  where p.id = p_id and p.role = 'trainer' and (p.listed or p.id = public.my_trainer_id() or p.id = auth.uid());
$$;

-- města veřejných trenérů (pro filtr)
create or replace function public.trainer_cities()
returns setof text
language sql stable security definer set search_path = public as $$
  select distinct trim(city) from public.profiles
  where role = 'trainer' and listed and nullif(trim(city), '') is not null
  order by 1;
$$;

-- ---------- žádosti o trénink (klient → trenér, trenér schválí) ----------

create table if not exists public.trainer_requests (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.profiles (id) on delete cascade,
  trainer_id  uuid not null references public.profiles (id) on delete cascade,
  client_name text not null,            -- trenér klienta ještě nevidí, tak jméno a cíl nese žádost
  client_goal text,
  message     text check (message is null or length(message) <= 1000),
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
create unique index if not exists trainer_requests_one_pending
  on public.trainer_requests (client_id, trainer_id) where status = 'pending';
create index if not exists trainer_requests_trainer_idx on public.trainer_requests (trainer_id, status);

alter table public.trainer_requests enable row level security;

drop policy if exists "requests: read" on public.trainer_requests;
create policy "requests: read" on public.trainer_requests for select to authenticated
  using (auth.uid() in (client_id, trainer_id));

-- zapisuje se jen přes funkce níže
grant select on public.trainer_requests to authenticated;
revoke insert, update, delete on public.trainer_requests from authenticated, anon;

-- klient požádá trenéra o trénink
create or replace function public.request_trainer(p_trainer uuid, p_message text default null)
returns public.trainer_requests
language plpgsql security definer set search_path = public as $$
declare
  v_me public.profiles;
  v_t  public.profiles;
  r    public.trainer_requests;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.id is null or v_me.role <> 'client' then raise exception 'O trénink může požádat jen klient.'; end if;
  select * into v_t from public.profiles where id = p_trainer and role = 'trainer';
  if v_t.id is null or not v_t.listed then raise exception 'Trenér nenalezen.'; end if;
  if not v_t.accepting_clients then raise exception 'Trenér teď nové klienty nepřijímá.'; end if;
  if v_me.trainer_id = v_t.id then raise exception 'Tohle už je tvůj trenér.'; end if;
  if exists (select 1 from public.trainer_requests
             where client_id = v_me.id and trainer_id = v_t.id and status = 'pending') then
    raise exception 'Žádost už je odeslaná, čeká na trenéra.';
  end if;
  insert into public.trainer_requests (client_id, trainer_id, client_name, client_goal, message)
    values (v_me.id, v_t.id, v_me.name, v_me.goal, nullif(trim(p_message), ''))
    returning * into r;
  return r;
end;
$$;

-- trenér žádost přijme nebo odmítne
create or replace function public.respond_trainer_request(p_request uuid, p_accept boolean)
returns public.trainer_requests
language plpgsql security definer set search_path = public as $$
declare
  r public.trainer_requests;
begin
  select * into r from public.trainer_requests where id = p_request for update;
  if r.id is null or r.trainer_id <> auth.uid() then raise exception 'Žádost nenalezena.'; end if;
  if r.status <> 'pending' then raise exception 'Žádost už byla vyřízená.'; end if;
  if p_accept then
    update public.profiles set trainer_id = r.trainer_id where id = r.client_id and role = 'client';
    -- ostatní čekající žádosti klienta u jiných trenérů padají
    update public.trainer_requests set status = 'cancelled', decided_at = now()
      where client_id = r.client_id and status = 'pending' and id <> r.id;
  end if;
  update public.trainer_requests
    set status = case when p_accept then 'accepted' else 'declined' end, decided_at = now()
    where id = r.id returning * into r;
  return r;
end;
$$;

-- klient svou čekající žádost stáhne
create or replace function public.cancel_trainer_request(p_request uuid)
returns public.trainer_requests
language plpgsql security definer set search_path = public as $$
declare
  r public.trainer_requests;
begin
  select * into r from public.trainer_requests where id = p_request for update;
  if r.id is null or r.client_id <> auth.uid() then raise exception 'Žádost nenalezena.'; end if;
  if r.status <> 'pending' then raise exception 'Žádost už byla vyřízená.'; end if;
  update public.trainer_requests set status = 'cancelled', decided_at = now() where id = r.id returning * into r;
  return r;
end;
$$;

-- ---------- práva funkcí ----------

revoke execute on function public.search_trainers(text, text, text, int, boolean, boolean, boolean, boolean) from public, anon;
revoke execute on function public.get_trainer(uuid) from public, anon;
revoke execute on function public.trainer_cities() from public, anon;
revoke execute on function public.request_trainer(uuid, text) from public, anon;
revoke execute on function public.respond_trainer_request(uuid, boolean) from public, anon;
revoke execute on function public.cancel_trainer_request(uuid) from public, anon;

grant execute on function public.search_trainers(text, text, text, int, boolean, boolean, boolean, boolean) to authenticated;
grant execute on function public.get_trainer(uuid) to authenticated;
grant execute on function public.trainer_cities() to authenticated;
grant execute on function public.request_trainer(uuid, text) to authenticated;
grant execute on function public.respond_trainer_request(uuid, boolean) to authenticated;
grant execute on function public.cancel_trainer_request(uuid) to authenticated;
