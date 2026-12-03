-- =========================================================
-- Posilka – výchozí databázové schéma (migrace)
-- Spouští ho automaticky integrace Supabase s GitHubem po změně v main.
-- Ručně: Supabase → SQL Editor → vlož celý soubor → Run (jde spustit opakovaně).
-- =========================================================

-- ---------- tabulky ----------

create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  role         text not null check (role in ('trainer', 'client')),
  name         text not null check (length(trim(name)) > 0),
  contact      text,
  goal         text,
  plan         text,                                   -- tréninkový plán (píše trenér)
  trainer_id   uuid references public.profiles (id) on delete set null,
  trainer_code text unique,                            -- kód, kterým se klient připojí k trenérovi
  created_at   timestamptz not null default now()
);

create table if not exists public.workouts (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.profiles (id) on delete cascade,
  created_by  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  date        date not null default current_date,
  title       text not null default 'Trénink',
  note        text,
  -- [{ "name": "Dřep", "sets": 5, "reps": 5, "weight": 100 }]
  exercises   jsonb not null default '[]'::jsonb check (jsonb_typeof(exercises) = 'array'),
  created_at  timestamptz not null default now()
);
create index if not exists workouts_client_date_idx on public.workouts (client_id, date desc);

create table if not exists public.measurements (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.profiles (id) on delete cascade,
  created_by  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  date        date not null default current_date,
  weight      numeric(5, 1) not null check (weight > 0 and weight < 500),
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists measurements_client_date_idx on public.measurements (client_id, date);

create table if not exists public.sessions (
  id           uuid primary key default gen_random_uuid(),
  trainer_id   uuid not null references public.profiles (id) on delete cascade,
  client_id    uuid not null references public.profiles (id) on delete cascade,
  start_at     timestamptz not null,
  duration     int not null default 60 check (duration between 15 and 480),
  place        text,
  note         text,
  status       text not null default 'proposed'
               check (status in ('proposed', 'confirmed', 'declined', 'cancelled')),
  proposed_by  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at   timestamptz not null default now()
);
create index if not exists sessions_trainer_start_idx on public.sessions (trainer_id, start_at);
create index if not exists sessions_client_start_idx on public.sessions (client_id, start_at);

-- ---------- pomocné funkce (security definer kvůli RLS bez rekurze) ----------

create or replace function public.my_trainer_id()
returns uuid language sql stable security definer set search_path = public as $$
  select trainer_id from public.profiles where id = auth.uid();
$$;

create or replace function public.is_my_client(p_client uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = p_client and role = 'client' and trainer_id = auth.uid()
  );
$$;

-- přístup k datům klienta: klient sám nebo jeho trenér
create or replace function public.can_access_client(p_client uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_client = auth.uid() or public.is_my_client(p_client);
$$;

-- trenér dostane při založení profilu unikátní 6místný kód
create or replace function public.set_trainer_code()
returns trigger language plpgsql set search_path = public as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- bez 0/O a 1/I, ať se kód dobře opisuje
  v_code text;
begin
  if new.role = 'trainer' and new.trainer_code is null then
    loop
      select string_agg(substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1), '')
        into v_code from generate_series(1, 6);
      exit when not exists (select 1 from public.profiles where trainer_code = v_code);
    end loop;
    new.trainer_code := v_code;
  end if;
  if new.role = 'client' then
    new.trainer_code := null;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_trainer_code on public.profiles;
create trigger profiles_trainer_code
  before insert on public.profiles
  for each row execute function public.set_trainer_code();

-- ---------- RPC funkce volané z aplikace ----------

-- klient se připojí k trenérovi kódem
create or replace function public.join_trainer(p_code text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_trainer public.profiles;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'client') then
    raise exception 'Jen klient se může připojit k trenérovi.';
  end if;
  select * into v_trainer from public.profiles
    where role = 'trainer' and trainer_code = upper(trim(p_code));
  if v_trainer.id is null then
    raise exception 'Trenér s tímto kódem neexistuje.';
  end if;
  update public.profiles set trainer_id = v_trainer.id where id = auth.uid();
  return v_trainer.name;
end;
$$;

-- trenér upraví cíl a plán svého klienta
create or replace function public.update_client_plan(p_client uuid, p_goal text, p_plan text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_my_client(p_client) then
    raise exception 'Tohle není tvůj klient.';
  end if;
  update public.profiles set goal = nullif(trim(p_goal), ''), plan = nullif(trim(p_plan), '')
    where id = p_client;
end;
$$;

-- změna stavu termínu s kontrolou, kdo co smí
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
  update public.sessions set status = p_status where id = p_session returning * into s;
  return s;
end;
$$;

-- ---------- práva ----------

alter table public.profiles     enable row level security;
alter table public.workouts     enable row level security;
alter table public.measurements enable row level security;
alter table public.sessions     enable row level security;

-- profil: přímo lze měnit jen jméno, kontakt a cíl (role, trenér, kód a plán jen přes funkce)
revoke update on public.profiles from authenticated, anon;
grant update (name, contact, goal) on public.profiles to authenticated;
-- termíny: stav se mění jen přes set_session_status()
revoke update on public.sessions from authenticated, anon;

revoke execute on function public.join_trainer(text) from public, anon;
revoke execute on function public.update_client_plan(uuid, text, text) from public, anon;
revoke execute on function public.set_session_status(uuid, text) from public, anon;
grant execute on function public.join_trainer(text) to authenticated;
grant execute on function public.update_client_plan(uuid, text, text) to authenticated;
grant execute on function public.set_session_status(uuid, text) to authenticated;

-- profiles
drop policy if exists "profiles: read" on public.profiles;
create policy "profiles: read" on public.profiles for select to authenticated
  using (id = auth.uid() or trainer_id = auth.uid() or id = public.my_trainer_id());

drop policy if exists "profiles: create own" on public.profiles;
create policy "profiles: create own" on public.profiles for insert to authenticated
  with check (id = auth.uid() and trainer_id is null);

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- workouts
drop policy if exists "workouts: read" on public.workouts;
create policy "workouts: read" on public.workouts for select to authenticated
  using (public.can_access_client(client_id));

drop policy if exists "workouts: create" on public.workouts;
create policy "workouts: create" on public.workouts for insert to authenticated
  with check (created_by = auth.uid() and public.can_access_client(client_id));

drop policy if exists "workouts: delete" on public.workouts;
create policy "workouts: delete" on public.workouts for delete to authenticated
  using (public.can_access_client(client_id));

-- measurements
drop policy if exists "measurements: read" on public.measurements;
create policy "measurements: read" on public.measurements for select to authenticated
  using (public.can_access_client(client_id));

drop policy if exists "measurements: create" on public.measurements;
create policy "measurements: create" on public.measurements for insert to authenticated
  with check (created_by = auth.uid() and public.can_access_client(client_id));

drop policy if exists "measurements: delete" on public.measurements;
create policy "measurements: delete" on public.measurements for delete to authenticated
  using (public.can_access_client(client_id));

-- sessions
drop policy if exists "sessions: read" on public.sessions;
create policy "sessions: read" on public.sessions for select to authenticated
  using (auth.uid() in (trainer_id, client_id));

drop policy if exists "sessions: propose" on public.sessions;
create policy "sessions: propose" on public.sessions for insert to authenticated
  with check (
    proposed_by = auth.uid() and status = 'proposed' and (
      (trainer_id = auth.uid() and public.is_my_client(client_id))
      or (client_id = auth.uid() and trainer_id = public.my_trainer_id())
    )
  );
