-- Tréninkové plány od posilovny (17. 12. 2026, `docs/ucty-posiloven.md`, fáze 17).
-- Tým ověřené posilovny (i trenér) zveřejní plán: název, popis, úroveň, kolikrát týdně a 1–7 tréninkových dnů s cviky.
-- Kdokoli si plán prohlédne v detailu posilovny a jedním klepnutím si ho uloží jako šablony tréninků
-- (každý den = jedna šablona, pak ho spustí v Tréninky → Šablony). Kopie je jeho, pozdější úpravy plánu ji nemění.

create table if not exists public.gym_plans (
  id           uuid primary key default gen_random_uuid(),
  gym_id       uuid not null references public.gyms (id) on delete cascade,
  author_id    uuid references public.profiles (id) on delete set null,
  title        text not null check (char_length(title) between 2 and 50),
  description  text check (description is null or char_length(description) <= 500),
  level        text not null default 'beginner' check (level in ('beginner', 'intermediate', 'advanced')),
  per_week     int not null default 3 check (per_week between 1 and 7),
  days         jsonb not null,
  copies       int not null default 0,
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists gym_plans_gym_idx on public.gym_plans (gym_id) where active;
create index if not exists gym_plans_author_fk_idx on public.gym_plans (author_id);
alter table public.gym_plans enable row level security;
revoke all on public.gym_plans from anon, authenticated;

-- Dny plánu: 1–7 dnů {name 1–30 znaků, exercises: 1–20 platných cviků}
create or replace function public._valid_plan_days(p jsonb)
returns boolean language sql immutable as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) between 1 and 7
     and coalesce(bool_and(
           length(trim(coalesce(d ->> 'name', ''))) between 1 and 30
           and jsonb_typeof(d -> 'exercises') = 'array' and jsonb_array_length(d -> 'exercises') between 1 and 20
           and public._valid_exercises(d -> 'exercises')), false)
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) d;
$$;

create or replace function public._plan_row(p_me uuid, p public.gym_plans)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'gym_id', p.gym_id, 'title', p.title, 'description', p.description, 'level', p.level,
    'per_week', p.per_week, 'days', p.days, 'copies', p.copies, 'updated_at', p.updated_at,
    'author', (select public._person_mini(x) from public.profiles x where x.id = p.author_id),
    'can_edit', public._gym_manager(p.gym_id, p_me) or (p.author_id = p_me and public._gym_role(p.gym_id, p_me) is not null));
$$;
revoke execute on function public._valid_plan_days(jsonb) from public, anon;
revoke execute on function public._plan_row(uuid, public.gym_plans) from public, anon, authenticated;

-- Plány posilovny (vidí každý se zapnutým modulem, jen ověřená posilovna)
create or replace function public.gym_plans_list(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_gyms();
begin
  if not public.module_on('clubs', me) or not public._gym_verified(p_gym) then
    return jsonb_build_object('list', '[]'::jsonb, 'can_add', false);
  end if;
  return jsonb_build_object(
    'can_add', public._gym_role(p_gym, me) is not null,
    'list', coalesce((select jsonb_agg(public._plan_row(me, p) order by p.level = 'advanced', p.level = 'intermediate', p.created_at)
                        from public.gym_plans p where p.gym_id = p_gym and p.active), '[]'::jsonb));
end $$;

-- p: {title, description, level, per_week, days: [{name, exercises: [{name, sets, reps, weight}]}]}
create or replace function public.gym_plan_save(p_gym uuid, p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  old public.gym_plans;
  id_ uuid := p_id;
  v_days jsonb;
begin
  if not public._gym_verified(p_gym) then raise exception 'Plány může mít jen ověřená posilovna.'; end if;
  if public._gym_role(p_gym, me) is null then raise exception 'Plány zveřejňuje jen tým posilovny.'; end if;
  -- cviky: jen název, série, opakování, váha (čísla), nic dalšího se neuloží
  select jsonb_agg(jsonb_build_object('name', left(trim(d ->> 'name'), 30),
           'exercises', (select jsonb_agg(jsonb_build_object('name', left(trim(e ->> 'name'), 80), 'sets', (e ->> 'sets')::numeric,
                           'reps', (e ->> 'reps')::numeric, 'weight', coalesce((e ->> 'weight')::numeric, 0)) order by o)
                         from jsonb_array_elements(d -> 'exercises') with ordinality y(e, o))) order by n)
    into v_days from jsonb_array_elements(coalesce(p -> 'days', '[]')) with ordinality x(d, n);
  if v_days is null or not public._valid_plan_days(v_days) then
    raise exception 'Zkontroluj plán: 1–7 dnů s názvem, v každém 1–20 cviků (série 1–50, opakování 0–1000).';
  end if;
  if p_id is not null then
    select * into old from public.gym_plans where id = p_id and gym_id = p_gym and active;
    if not found or not (public._gym_manager(p_gym, me) or old.author_id = me) then raise exception 'Plán nenalezen.'; end if;
  elsif (select count(*) from public.gym_plans where gym_id = p_gym and active) >= 20 then
    raise exception 'Posilovna může mít nejvýš 20 plánů.';
  end if;
  begin
    if p_id is null then
      insert into public.gym_plans (gym_id, author_id, title, description, level, per_week, days)
      values (p_gym, me, public._clean_opt(p ->> 'title', 50), public._clean_opt(p ->> 'description', 500),
              coalesce(p ->> 'level', 'beginner'), coalesce((p ->> 'per_week')::int, 3), v_days)
      returning id into id_;
    else
      update public.gym_plans set title = public._clean_opt(p ->> 'title', 50), description = public._clean_opt(p ->> 'description', 500),
             level = coalesce(p ->> 'level', 'beginner'), per_week = coalesce((p ->> 'per_week')::int, 3), days = v_days, updated_at = now()
       where id = p_id;
    end if;
  exception when check_violation or not_null_violation then
    raise exception 'Zkontroluj plán: název 2–50 znaků, úroveň a 1–7 tréninků týdně.';
  end;
  return id_;
end $$;

create or replace function public.gym_plan_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  p public.gym_plans;
begin
  select * into p from public.gym_plans where id = p_id and active;
  if not found or not (public._gym_manager(p.gym_id, me) or (p.author_id = me and public._gym_role(p.gym_id, me) is not null)) then
    raise exception 'Plán nenalezen.';
  end if;
  update public.gym_plans set active = false, updated_at = now() where id = p_id;
end $$;

-- Uložit plán k sobě: každý den = jedna šablona „Plán – Den“ (limit 50 šablon hlídá trigger šablon)
create or replace function public.gym_plan_copy(p_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  p public.gym_plans;
  d jsonb;
  n int := 0;
begin
  select * into p from public.gym_plans where id = p_id and active;
  if not found or not public._gym_verified(p.gym_id) then raise exception 'Plán nenalezen.'; end if;
  if (select count(*) from public.workout_templates where owner_id = me) + jsonb_array_length(p.days) > 50 then
    raise exception 'Šablon můžeš mít nejvýš 50 – nějakou smaž.';
  end if;
  for d in select x from jsonb_array_elements(p.days) x loop
    insert into public.workout_templates (owner_id, name, exercises)
    values (me, left(p.title || ' – ' || (d ->> 'name'), 60), d -> 'exercises');
    n := n + 1;
  end loop;
  update public.gym_plans set copies = copies + 1 where id = p_id;
  return n;
end $$;

-- Testovací režim: konec smaže i plány
create or replace function public.admin_gym_test_end(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._admin_level(me) is distinct from 'owner' then raise exception 'Testovací režim má jen hlavní admin.'; end if;
  if not public._gym_test(p_gym) then raise exception 'Tahle posilovna není v testovacím režimu.'; end if;
  delete from public.gym_plans where gym_id = p_gym;
  delete from public.gym_rewards where gym_id = p_gym;           -- + poukazy
  delete from public.gym_issues where gym_id = p_gym;            -- + „taky mi to vadí“
  delete from public.gym_pt_bookings where gym_id = p_gym;
  delete from public.gym_pt_offers where gym_id = p_gym;
  delete from public.gym_challenges where gym_id = p_gym;     -- + účastníci a odměny (XP se přepočítá)
  delete from public.gym_rankers where gym_id = p_gym;
  delete from public.gym_classes where gym_id = p_gym;        -- + termíny a přihlášky (i akce)
  delete from public.class_sessions where gym_id = p_gym;
  delete from public.gym_checkins where gym_id = p_gym;
  delete from public.gym_passes where gym_id = p_gym;
  delete from public.gym_members where gym_id = p_gym;
  delete from public.gym_news where gym_id = p_gym;           -- + příjemci cílených novinek
  delete from public.gym_reminder_log where gym_id = p_gym;
  delete from public.gym_staff_invites where gym_id = p_gym;
  delete from public.gym_staff where gym_id = p_gym;
  delete from public.gym_profiles where gym_id = p_gym;
end $$;

revoke execute on function public.gym_plans_list(uuid), public.gym_plan_save(uuid, uuid, jsonb), public.gym_plan_delete(uuid), public.gym_plan_copy(uuid) from public, anon;
grant execute on function public.gym_plans_list(uuid), public.gym_plan_save(uuid, uuid, jsonb), public.gym_plan_delete(uuid), public.gym_plan_copy(uuid) to authenticated;
