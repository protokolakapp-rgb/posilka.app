-- =========================================================
-- Posilka – kapacita trenéra (kolik klientů zvládne)
-- profiles.max_clients; null = bez omezení. Při plné kapacitě:
--   • v seznamu trenérů se ukazuje jako „nepřijímá“ (a vrací se počet volných míst),
--   • klient nemůže poslat žádost ani se připojit kódem / QR,
--   • trenér nemůže přijmout další žádost.
-- Snížení kapacity pod současný počet nikoho neodpojí – jen se nikdo nový nepřidá.
-- Jde spustit opakovaně.
-- =========================================================

alter table public.profiles add column if not exists max_clients int;

do $$ begin
  alter table public.profiles add constraint profiles_max_clients_check check (max_clients is null or max_clients between 1 and 500);
exception when duplicate_object then null;
end $$;

grant update (max_clients) on public.profiles to authenticated;

-- počet klientů trenéra
create or replace function public._client_count(p_trainer uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.profiles where trainer_id = p_trainer and role = 'client';
$$;

-- volná místa: null = bez omezení
create or replace function public._free_spots(p_trainer uuid)
returns int language sql stable security definer set search_path = public as $$
  select case when max_clients is null then null else greatest(max_clients - public._client_count(id), 0) end
  from public.profiles where id = p_trainer;
$$;

-- ---------- připojení kódem / QR ----------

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
  if exists (select 1 from public.profiles where id = auth.uid() and trainer_id = v_trainer.id) then
    return v_trainer.name;
  end if;
  if public._free_spots(v_trainer.id) = 0 then
    raise exception 'Trenér % má plnou kapacitu (% z % klientů). Kapacitu si může zvýšit ve svém profilu.',
      v_trainer.name, public._client_count(v_trainer.id), v_trainer.max_clients;
  end if;
  update public.profiles set trainer_id = v_trainer.id where id = auth.uid();
  return v_trainer.name;
end;
$$;

-- ---------- žádosti ----------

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
  if public._free_spots(v_t.id) = 0 then raise exception 'Trenér má teď plnou kapacitu. Zkus to později nebo vyber jiného trenéra.'; end if;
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

create or replace function public.respond_trainer_request(p_request uuid, p_accept boolean)
returns public.trainer_requests
language plpgsql security definer set search_path = public as $$
declare
  r public.trainer_requests;
  cap int;
begin
  select * into r from public.trainer_requests where id = p_request for update;
  if r.id is null or r.trainer_id <> auth.uid() then raise exception 'Žádost nenalezena.'; end if;
  if r.status <> 'pending' then raise exception 'Žádost už byla vyřízená.'; end if;
  if p_accept then
    if public._free_spots(r.trainer_id) = 0 then
      select max_clients into cap from public.profiles where id = r.trainer_id;
      raise exception 'Máš plnou kapacitu (% z % klientů). Zvyš si ji v Profilu → Upravit veřejný profil, nebo žádost odmítni.',
        public._client_count(r.trainer_id), cap;
    end if;
    update public.profiles set trainer_id = r.trainer_id where id = r.client_id and role = 'client';
    update public.trainer_requests set status = 'cancelled', decided_at = now()
      where client_id = r.client_id and status = 'pending' and id <> r.id;
  end if;
  update public.trainer_requests
    set status = case when p_accept then 'accepted' else 'declined' end, decided_at = now()
    where id = r.id returning * into r;
  return r;
end;
$$;

-- ---------- seznam a stránka trenéra: volná místa ----------
-- accepting_clients = trenér přijímá A má volné místo; free_spots = kolik (null = bez omezení)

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
  session_durations int[], free_spots int
)
language sql stable security definer set search_path = public as $$
  select * from (
    select p.id, p.name, p.bio, p.city, p.gym, p.specializations, p.price_per_session,
           p.experience_years, p.offers_online, p.offers_in_person,
           p.accepting_clients and coalesce(public._free_spots(p.id), 1) > 0 as accepting_clients,
           p.free_trial, p.session_durations, public._free_spots(p.id) as free_spots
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
      and (p_free_trial is not true or p.free_trial)
      and (p_duration is null or coalesce(cardinality(p.session_durations), 0) = 0 or p_duration = any (p.session_durations))
  ) t
  where p_accepting is not true or t.accepting_clients
  order by t.accepting_clients desc, t.name
  limit 100;
$$;

drop function if exists public.get_trainer(uuid);
create function public.get_trainer(p_id uuid)
returns table (
  id uuid, name text, bio text, city text, gym text, specializations text[], price_per_session int,
  experience_years int, offers_online boolean, offers_in_person boolean, accepting_clients boolean, free_trial boolean,
  listed boolean, session_durations int[], free_spots int
)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.bio, p.city, p.gym, p.specializations, p.price_per_session,
         p.experience_years, p.offers_online, p.offers_in_person,
         p.accepting_clients and coalesce(public._free_spots(p.id), 1) > 0,
         p.free_trial, p.listed, p.session_durations, public._free_spots(p.id)
  from public.profiles p
  where p.id = p_id and p.role = 'trainer' and (p.listed or p.id = public.my_trainer_id() or p.id = auth.uid());
$$;

revoke execute on function public._client_count(uuid) from public, anon, authenticated;
revoke execute on function public._free_spots(uuid) from public, anon, authenticated;
revoke execute on function public.search_trainers(text, text, text, int, boolean, boolean, boolean, boolean, int) from public, anon;
revoke execute on function public.get_trainer(uuid) from public, anon;
grant execute on function public.search_trainers(text, text, text, int, boolean, boolean, boolean, boolean, int) to authenticated;
grant execute on function public.get_trainer(uuid) to authenticated;
