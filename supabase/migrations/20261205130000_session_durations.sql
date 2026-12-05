-- =========================================================
-- Posilka – délky tréninků, které trenér nabízí
-- profiles.session_durations (minuty); prázdné / null = jakákoli délka.
-- Návrh termínu s jinou délkou databáze odmítne; seznam trenérů jde filtrovat podle délky.
-- Jde spustit opakovaně.
-- =========================================================

alter table public.profiles add column if not exists session_durations int[];

do $$ begin
  alter table public.profiles add constraint profiles_session_durations_check
    check (session_durations is null or (cardinality(session_durations) <= 10 and 15 <= all (session_durations) and 480 >= all (session_durations)));
exception when duplicate_object then null;
end $$;

grant update (session_durations) on public.profiles to authenticated;

-- návrh nebo změna termínu: délka musí být jedna z nabízených
create or replace function public._check_session_duration()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  allowed int[];
begin
  select session_durations into allowed from public.profiles where id = new.trainer_id;
  if coalesce(cardinality(allowed), 0) > 0 and not (new.duration = any (allowed)) then
    raise exception 'Trenér nabízí tréninky jen v délkách: % min.',
      (select string_agg(d::text, ', ' order by d) from unnest(allowed) d);
  end if;
  return new;
end;
$$;

drop trigger if exists check_session_duration on public.sessions;
create trigger check_session_duration before insert or update of duration on public.sessions
  for each row execute function public._check_session_duration();

-- seznam trenérů: navíc délky a filtr podle délky
drop function if exists public.search_trainers(text, text, text, int, boolean, boolean, boolean, boolean);
drop function if exists public.search_trainers(text, text, text, int, boolean, boolean, boolean, boolean, int);
create function public.search_trainers(
  p_query       text    default null,
  p_city        text    default null,
  p_specialization text default null,
  p_max_price   int     default null,
  p_online      boolean default null,
  p_in_person   boolean default null,
  p_accepting   boolean default null,
  p_free_trial  boolean default null,
  p_duration    int     default null
)
returns table (
  id uuid, name text, bio text, city text, gym text, specializations text[], price_per_session int,
  experience_years int, offers_online boolean, offers_in_person boolean, accepting_clients boolean, free_trial boolean,
  session_durations int[]
)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.bio, p.city, p.gym, p.specializations, p.price_per_session,
         p.experience_years, p.offers_online, p.offers_in_person, p.accepting_clients, p.free_trial, p.session_durations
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
    -- trenér bez nastavených délek bere jakoukoli
    and (p_duration is null or coalesce(cardinality(p.session_durations), 0) = 0 or p_duration = any (p.session_durations))
  order by p.accepting_clients desc, p.name
  limit 100;
$$;

drop function if exists public.get_trainer(uuid);
create function public.get_trainer(p_id uuid)
returns table (
  id uuid, name text, bio text, city text, gym text, specializations text[], price_per_session int,
  experience_years int, offers_online boolean, offers_in_person boolean, accepting_clients boolean, free_trial boolean,
  listed boolean, session_durations int[]
)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.bio, p.city, p.gym, p.specializations, p.price_per_session,
         p.experience_years, p.offers_online, p.offers_in_person, p.accepting_clients, p.free_trial, p.listed, p.session_durations
  from public.profiles p
  where p.id = p_id and p.role = 'trainer' and (p.listed or p.id = public.my_trainer_id() or p.id = auth.uid());
$$;

revoke execute on function public.search_trainers(text, text, text, int, boolean, boolean, boolean, boolean, int) from public, anon;
revoke execute on function public.get_trainer(uuid) from public, anon;
revoke execute on function public._check_session_duration() from public, anon, authenticated;
grant execute on function public.search_trainers(text, text, text, int, boolean, boolean, boolean, boolean, int) to authenticated;
grant execute on function public.get_trainer(uuid) to authenticated;
