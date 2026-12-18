-- Program na víc týdnů (18. 12. 2026): tréninkové dny v pořadí (Den A, Den B…) s automatickým přidáváním váhy.
-- Logika postupu je v aplikaci (`src/lib/program.ts`, testy `npm test`): po uloženém tréninku podle programu
-- splněné série → +přírůstek, dvakrát po sobě nesplněno → −10 %, každý N-tý týden lehčí (deload, váhy × deload_pct).
-- V databázi je jen program a jeho stav (`state`: váhy po cvicích, neúspěchy, další den, počet odcvičených dní, log).
-- Jen vlastník (jako šablony), nejvýš 10 programů a 3 běžící.

create table if not exists public.training_programs (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name          text not null check (char_length(trim(name)) between 1 and 60),
  days          jsonb not null,
  increment     numeric(5, 2) not null default 2.5 check (increment between 0.25 and 20),
  deload_every  int not null default 0 check (deload_every in (0, 3, 4, 5, 6, 8)),
  deload_pct    int not null default 90 check (deload_pct between 50 and 100),
  state         jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object'),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists training_programs_owner_idx on public.training_programs (owner_id, active, updated_at desc);
alter table public.training_programs enable row level security;
revoke all on public.training_programs from anon;
grant select, insert, update, delete on public.training_programs to authenticated;
drop policy if exists "training_programs: own" on public.training_programs;
create policy "training_programs: own" on public.training_programs for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create or replace function public._training_programs_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.owner_id := coalesce(auth.uid(), new.owner_id);
    if (select count(*) from public.training_programs where owner_id = new.owner_id) >= 10 then
      raise exception 'Programů můžeš mít nejvýš 10 – nějaký smaž.';
    end if;
  else
    new.owner_id := old.owner_id; new.created_at := old.created_at;
  end if;
  -- dny jako u plánů posiloven: 1–7 dní × 1–20 cviků (kontrola tady, `_valid_plan_days` není pro aplikaci spustitelná)
  if not public._valid_plan_days(new.days) then raise exception 'Program potřebuje 1–7 dní a v každém 1–20 cviků.'; end if;
  new.updated_at := now();
  if new.active and (select count(*) from public.training_programs where owner_id = new.owner_id and active and id <> new.id) >= 3 then
    raise exception 'Běžet můžou nejvýš 3 programy najednou.';
  end if;
  if pg_column_size(new.state) > 20000 then raise exception 'Stav programu je moc velký.'; end if;
  return new;
end $$;
drop trigger if exists training_programs_guard on public.training_programs;
create trigger training_programs_guard before insert or update on public.training_programs
  for each row execute function public._training_programs_guard();

-- programy jsou činnost v aplikaci (statistiky pro adminy)
create or replace function public._activity_days(p_since date)
returns table (user_id uuid, day date)
language sql stable security definer set search_path = public as $$
  select distinct u, d from (
    select created_by as u, (created_at at time zone 'Europe/Prague')::date as d from public.workouts where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.food_entries where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.water_entries where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.measurements where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.body_measures where created_at >= p_since
    union all select author_id, (created_at at time zone 'Europe/Prague')::date from public.posts where created_at >= p_since
    union all select author_id, (created_at at time zone 'Europe/Prague')::date from public.post_comments where created_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.post_reactions where created_at >= p_since
    union all select sender_id, (created_at at time zone 'Europe/Prague')::date from public.dm_messages where created_at >= p_since
    union all select owner_id, (created_at at time zone 'Europe/Prague')::date from public.meal_plan_items where created_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.class_bookings where created_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.gym_pt_bookings where created_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.gym_issues where created_at >= p_since
    union all select author_id, (created_at at time zone 'Europe/Prague')::date from public.workout_comments where created_at >= p_since
    union all select trainer_id, (created_at at time zone 'Europe/Prague')::date from public.coach_packages where created_at >= p_since
    union all select owner_id, (updated_at at time zone 'Europe/Prague')::date from public.training_programs where updated_at >= p_since
  ) a(u, d) where u is not null;
$$;
revoke execute on function public._activity_days(date) from public, anon, authenticated;
