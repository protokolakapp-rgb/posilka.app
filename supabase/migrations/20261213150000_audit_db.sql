-- Audit kódu 13. 12. 2026, dávka 1 (jen databáze): claude/posilka-audit-2026-12-13.md
-- P1-1 tréninky: kontrola při zápisu (datum, cviky, autor, nejvýš 10 tréninků na den); XP jen za první 2 tréninky dne, vážení jednou za den
-- P3-3 jídlo, voda, váha a míry: datum 2000-01-01 … zítra
-- P3-2 module_on a _has_top nesmí volat nepřihlášený
-- P2-7 log_client_error: strop na uživatele (30/h), pro nepřihlášené společně 60/h, celkem 600/h

-- ---------- P1-1 tréninky ----------
create or replace function public._workout_check()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- autor = přihlášený (trenér zapisuje klientovi pod sebou); bez přihlášení (servis) beze změny
  if tg_op = 'INSERT' and auth.uid() is not null then new.created_by := auth.uid(); end if;
  if tg_op = 'UPDATE' then new.created_by := old.created_by; new.client_id := old.client_id; end if;
  if tg_op = 'INSERT' or new.date is distinct from old.date then
    if new.date < date '2000-01-01' or new.date > public._today() + 1 then
      raise exception 'Trénink nemůže být v budoucnu.';
    end if;
  end if;
  if coalesce(new.kind, 'strength') = 'strength'
     and (tg_op = 'INSERT' or new.exercises is distinct from old.exercises)
     and not public._valid_exercises(new.exercises) then
    raise exception 'Zkontroluj cviky: 1–120 cviků, série 1–50, opakování 0–1000, váha 0–1000 kg.';
  end if;
  if (tg_op = 'INSERT' or new.date is distinct from old.date)
     and (select count(*) from public.workouts w where w.client_id = new.client_id and w.date = new.date and w.id <> new.id) >= 10 then
    raise exception 'Na jeden den jde zapsat nejvýš 10 tréninků.';
  end if;
  return new;
end $$;
drop trigger if exists workouts_check on public.workouts;
create trigger workouts_check before insert or update on public.workouts
  for each row execute function public._workout_check();
revoke execute on function public._workout_check() from public, anon, authenticated;

create or replace function public._xp_events_base(p_client uuid)
returns table (day date, xp int)
language plpgsql stable security definer set search_path = public as $$
declare
  g public.nutrition_goals;
begin
  select * into g from public.nutrition_goals where client_id = p_client;

  -- trénink +20 XP, ale jen první 2 tréninky dne (proti nafukování XP)
  return query select x.date, 20 from (
    select w.date, row_number() over (partition by w.date order by w.created_at, w.id) as n
      from public.workouts w where w.client_id = p_client) x
   where x.n <= 2;

  return query
    with ex as (
      select w.date, w.created_at, lower(trim(e->>'name')) as name, coalesce((e->>'weight')::numeric, 0) as weight,
             row_number() over () as rn
      from public.workouts w, jsonb_array_elements(w.exercises) e
      where w.client_id = p_client and coalesce((e->>'weight')::numeric, 0) > 0
    ), x as (
      select ex.date, ex.weight, max(ex.weight) over (partition by ex.name order by ex.date, ex.created_at, ex.rn
                                       rows between unbounded preceding and 1 preceding) as prev
      from ex
    )
    select x.date, 15 from x where x.prev is not null and x.weight > x.prev;

  return query select s.start_at::date, 25 from public.sessions s
    where s.client_id = p_client and s.status = 'confirmed' and s.start_at < now();

  return query select distinct f.date, 5 from public.food_entries f where f.client_id = p_client;

  if coalesce(g.water_ml, 0) > 0 then
    return query select w.date, 3 from public.water_entries w where w.client_id = p_client
      group by w.date having sum(w.ml) >= g.water_ml;
  end if;

  if coalesce(g.protein, 0) > 0 then
    return query select f.date, 5 from public.food_entries f where f.client_id = p_client
      group by f.date having sum(coalesce(f.protein, 0)) >= g.protein;
  end if;

  -- vážení +5 XP jednou za den
  return query select distinct m.date, 5 from public.measurements m where m.client_id = p_client;

  return query
    select e.earned_at::date,
      case
        when e.key in ('challenge', 'goal_done') then 100
        when e.key = 'kudos' then 0
        when e.tier >= (select max(t.tier) from public.achievement_tiers t where t.key = e.key) then 100
        else 50
      end
    from public.achievements_earned e where e.client_id = p_client;
end;
$$;
revoke execute on function public._xp_events_base(uuid) from public, anon, authenticated;

-- ---------- P3-3 datum u jídla, vody, vážení a měr ----------
create or replace function public._entry_date_check()
returns trigger language plpgsql set search_path = public as $$
begin
  if (tg_op = 'INSERT' or new.date is distinct from old.date)
     and (new.date < date '2000-01-01' or new.date > public._today() + 1) then
    raise exception 'Datum je mimo rozsah (nejpozději zítra).';
  end if;
  return new;
end $$;
revoke execute on function public._entry_date_check() from public, anon, authenticated;
drop trigger if exists food_entries_date on public.food_entries;
create trigger food_entries_date before insert or update on public.food_entries for each row execute function public._entry_date_check();
drop trigger if exists water_entries_date on public.water_entries;
create trigger water_entries_date before insert or update on public.water_entries for each row execute function public._entry_date_check();
drop trigger if exists measurements_date on public.measurements;
create trigger measurements_date before insert or update on public.measurements for each row execute function public._entry_date_check();
drop trigger if exists body_measures_date on public.body_measures;
create trigger body_measures_date before insert or update on public.body_measures for each row execute function public._entry_date_check();

-- ---------- P3-2 ----------
-- (EXECUTE má i role public, takže odebrat jí a přihlášeným vrátit – pravidla RLS je volají jako authenticated)
revoke execute on function public.module_on(text, uuid) from public, anon;
grant execute on function public.module_on(text, uuid) to authenticated;
revoke execute on function public._has_top(uuid, text) from public, anon;
grant execute on function public._has_top(uuid, text) to authenticated;

-- ---------- P2-7 hlášení chyb z aplikace ----------
create index if not exists client_errors_user_idx on public.client_errors (user_id, created_at);
create or replace function public.log_client_error(p_message text, p_stack text, p_fatal boolean, p_where text, p_version text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  -- pojistky proti zahlcení: celkem 600 za hodinu, přihlášený 30 za hodinu, nepřihlášení dohromady 60 za hodinu
  if (select count(*) from public.client_errors where created_at > now() - interval '1 hour') >= 600 then return; end if;
  if me is not null then
    if (select count(*) from public.client_errors where user_id = me and created_at > now() - interval '1 hour') >= 30 then return; end if;
  elsif (select count(*) from public.client_errors where user_id is null and created_at > now() - interval '1 hour') >= 60 then return;
  end if;
  insert into public.client_errors (user_id, fatal, place, version, message, stack)
  values (me, coalesce(p_fatal, false), left(p_where, 40), left(p_version, 120),
          left(coalesce(p_message, '?'), 1000), left(p_stack, 4000));
  delete from public.client_errors where created_at < now() - interval '30 days';
end;
$$;
revoke execute on function public.log_client_error(text, text, boolean, text, text) from public;
grant execute on function public.log_client_error(text, text, boolean, text, text) to anon, authenticated;
