-- Účty posiloven, fáze 6 (15. 12. 2026, `docs/ucty-posiloven.md`): trenér jako role, ne samostatný účet.
-- Každý je sportovec (profiles.role = 'client'); trenérem se stává navíc (profiles.trainer_at) – „Stát se trenérem“
-- v Nastavení – a v aplikaci přepíná Režim Sportovec / Trenér. Trenér má dál svůj kód, veřejný profil, klienty, termíny.
-- Štítek „Ověřený trenér“ (profiles.trainer_verified_at) dává admin po žádosti s popisem kvalifikace.
-- Funkce, které poznávaly trenéra podle role = 'trainer', teď poznávají podle trainer_at (_is_trainer).
-- Starší aplikace, která při registraci vloží role = 'trainer', dostane sportovce s rolí trenéra (spouštěč).
-- Modul Trenéři (app_modules.trainers) zůstává, jak je – zapíná ho vlastník.

alter table public.profiles add column if not exists trainer_at timestamptz;
alter table public.profiles add column if not exists trainer_verified_at timestamptz;

-- dosavadní trenérské účty → sportovec s rolí trenéra (klienti, kód i veřejný profil zůstávají)
update public.profiles set trainer_at = coalesce(trainer_at, created_at, now()) where role = 'trainer';
update public.profiles set role = 'client' where role = 'trainer';

create or replace function public._is_trainer(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select trainer_at is not null from public.profiles where id = p_user), false);
$$;
revoke execute on function public._is_trainer(uuid) from public, anon, authenticated;

create or replace function public._new_trainer_code()
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- bez 0/O a 1/I, ať se kód dobře opisuje
  v_code text;
begin
  loop
    select string_agg(substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1), '') into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.profiles where trainer_code = v_code);
  end loop;
  return v_code;
end $$;
-- volá ho i spouštěč při registraci (práva přihlášeného); jen vrátí volný kód
revoke execute on function public._new_trainer_code() from public, anon;
grant execute on function public._new_trainer_code() to authenticated;

-- založení profilu: role 'trainer' ze starší aplikace = sportovec + role trenéra
create or replace function public.set_trainer_code()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.role = 'trainer' then
    new.role := 'client';
    new.trainer_at := coalesce(new.trainer_at, now());
  end if;
  if new.trainer_at is null then
    new.trainer_code := null;
    new.trainer_verified_at := null;
  elsif new.trainer_code is null then
    new.trainer_code := public._new_trainer_code();
  end if;
  return new;
end $$;

-- při vypnutých trenérech nevznikne nový trenér (ani při registraci)
create or replace function public._guard_trainer_link()
returns trigger language plpgsql as $$
begin
  if public._trainers_on() then return new; end if;
  if tg_op = 'INSERT' and (new.role = 'trainer' or new.trainer_at is not null) then
    raise exception 'Trenéři jsou v Posilce dočasně vypnutí.';
  end if;
  if tg_op = 'UPDATE' and new.trainer_id is not null and new.trainer_id is distinct from old.trainer_id then
    raise exception 'Trenéři jsou v Posilce dočasně vypnutí.';
  end if;
  return new;
end $$;

-- ---------- stát se trenérem / přestat ----------
create or replace function public.trainer_become()
returns public.profiles language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  if auth.uid() is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public._trainers_on() then raise exception 'Trenéři jsou v Posilce dočasně vypnutí.'; end if;
  update public.profiles
     set trainer_at = coalesce(trainer_at, now()), trainer_code = coalesce(trainer_code, public._new_trainer_code())
   where id = auth.uid() returning * into p;
  if p.id is null then raise exception 'Nejdřív se přihlas.'; end if;
  return p;
end $$;

-- Přestat být trenérem (dřív „přepnout na sportovce“): klienti zůstanou bez trenéra (data se nemažou),
-- čekající žádosti se zruší, veřejný profil se skryje, štítek Ověřený trenér zmizí.
create or replace function public.switch_to_athlete()
returns public.profiles language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'Nejdřív se přihlas.'; end if;
  if p.trainer_at is null and p.role <> 'trainer' then return p; end if;
  update public.profiles set trainer_id = null where trainer_id = p.id;
  update public.trainer_requests set status = 'cancelled', decided_at = now() where trainer_id = p.id and status = 'pending';
  update public.trainer_verifications set status = 'cancelled', decided_at = now() where user_id = p.id and status = 'pending';
  update public.profiles set role = 'client', trainer_at = null, trainer_verified_at = null, trainer_code = null, listed = false
   where id = p.id returning * into p;
  return p;
end $$;

-- ---------- ověření trenéra (štítek) ----------
create table if not exists public.trainer_verifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  note        text not null check (char_length(note) between 10 and 1000),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  reason      text check (reason is null or char_length(reason) <= 300),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid references public.profiles (id) on delete set null
);
create index if not exists trainer_verifications_user_fk_idx on public.trainer_verifications (user_id);
create index if not exists trainer_verifications_decided_by_fk_idx on public.trainer_verifications (decided_by);
create unique index if not exists trainer_verifications_one_pending on public.trainer_verifications (user_id) where status = 'pending';
alter table public.trainer_verifications enable row level security;
revoke all on public.trainer_verifications from anon, authenticated;

-- stav trenéra pro Nastavení: role, štítek, poslední žádost, počet klientů
create or replace function public.my_trainer_state()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p public.profiles;
begin
  select * into p from public.profiles where id = me;
  if p.id is null then return null; end if;
  return jsonb_build_object(
    'trainer', p.trainer_at is not null, 'since', p.trainer_at, 'verified', p.trainer_verified_at is not null,
    'code', p.trainer_code, 'listed', coalesce(p.listed, false), 'clients', public._client_count(me),
    'request', (select jsonb_build_object('id', v.id, 'status', v.status, 'reason', v.reason, 'created_at', v.created_at)
                  from public.trainer_verifications v where v.user_id = me and v.status <> 'cancelled'
                 order by v.created_at desc limit 1));
end $$;

create or replace function public.trainer_verify_request(p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  n text := public._clean_opt(p_note, 1000);
  id_ uuid;
begin
  if not public._is_trainer(me) then raise exception 'Ověření je pro trenéry. Nejdřív se staň trenérem.'; end if;
  if exists (select 1 from public.profiles where id = me and trainer_verified_at is not null) then raise exception 'Už jsi ověřený trenér.'; end if;
  if n is null or char_length(n) < 10 then raise exception 'Napiš, jakou máš kvalifikaci (aspoň pár slov).'; end if;
  if exists (select 1 from public.trainer_verifications where user_id = me and status = 'pending') then
    raise exception 'Žádost o ověření už čeká.';
  end if;
  if (select count(*) from public.trainer_verifications where user_id = me and created_at > now() - interval '7 days') >= 3 then
    raise exception 'Moc žádostí za sebou – zkus to za pár dní.';
  end if;
  insert into public.trainer_verifications (user_id, note) values (me, n) returning id into id_;
  return id_;
end $$;

create or replace function public.trainer_verify_cancel()
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.trainer_verifications set status = 'cancelled', decided_at = now() where user_id = auth.uid() and status = 'pending';
end $$;

create or replace function public.admin_trainer_requests()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare
  me uuid := public._require_admin();
  owner boolean := public._admin_level(me) = 'owner';
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', v.id, 'note', v.note, 'created_at', v.created_at,
      'user', jsonb_build_object('id', p.id, 'name', p.name, 'nick', p.nick, 'city', p.city, 'gym', p.gym,
                                 'specializations', p.specializations, 'experience_years', p.experience_years, 'bio', p.bio,
                                 'listed', coalesce(p.listed, false), 'clients', public._client_count(p.id), 'since', p.trainer_at,
                                 'email', case when owner then (select u.email::text from auth.users u where u.id = p.id) end),
      'gyms', (select coalesce(jsonb_agg(jsonb_build_object('name', g.name, 'role', s.role) order by g.name), '[]'::jsonb)
                 from public.gym_staff s join public.gyms g on g.id = s.gym_id where s.user_id = p.id))
      order by v.created_at)
    from public.trainer_verifications v join public.profiles p on p.id = v.user_id
   where v.status = 'pending'), '[]'::jsonb);
end $$;

create or replace function public.admin_trainer_decide(p_id uuid, p_ok boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_admin();
  v public.trainer_verifications;
  L text;
  why text := public._clean_opt(p_reason, 300);
begin
  select * into v from public.trainer_verifications where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Žádost nenalezena.'; end if;
  if v.user_id = me then raise exception 'Vlastní žádost schválit nejde.'; end if;
  if p_ok and not public._is_trainer(v.user_id) then raise exception 'Ten člověk už není trenér.'; end if;
  update public.trainer_verifications set status = case when p_ok then 'approved' else 'rejected' end,
         reason = case when p_ok then null else why end, decided_at = now(), decided_by = me
   where id = v.id;
  if p_ok then update public.profiles set trainer_verified_at = now() where id = v.user_id; end if;
  L := public._ulang(v.user_id);
  perform public._notify(v.user_id, 'requests',
    case when p_ok then public._l(L, 'Jsi ověřený trenér ✓', 'You are a verified trainer ✓', 'Ти перевірений тренер ✓', 'Ты проверенный тренер ✓')
         else public._l(L, 'Ověření trenéra zamítnuto', 'Trainer verification declined', 'Перевірку тренера відхилено', 'Проверка тренера отклонена') end,
    case when p_ok then public._l(L, 'Štítek se ukáže v seznamu trenérů a na tvé stránce.', 'The badge shows in the trainer list and on your page.',
                                  'Позначка з''явиться в списку тренерів і на твоїй сторінці.', 'Значок появится в списке тренеров и на твоей странице.')
         else coalesce(why, '') end,
    '/settings?part=profil');
end $$;

-- admin odebere štítek (např. po stížnosti)
create or replace function public.admin_trainer_unverify(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  update public.profiles set trainer_verified_at = null where id = p_user;
end $$;

-- ---------- připojení, žádosti, seznam a stránka trenéra: trenér = trainer_at ----------
create or replace function public.join_trainer(p_code text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_trainer public.profiles;
begin
  if auth.uid() is null then raise exception 'Jen klient se může připojit k trenérovi.'; end if;
  select * into v_trainer from public.profiles
    where trainer_at is not null and trainer_code = upper(trim(p_code));
  if v_trainer.id is null then
    raise exception 'Trenér s tímto kódem neexistuje.';
  end if;
  if v_trainer.id = auth.uid() then raise exception 'Sám/sama sobě trenérem být nemůžeš.'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and trainer_id = v_trainer.id) then
    return v_trainer.name;
  end if;
  if public._free_spots(v_trainer.id) = 0 then
    raise exception 'Trenér % má plnou kapacitu (% z % klientů). Kapacitu si může zvýšit ve svém profilu.',
      v_trainer.name, public._client_count(v_trainer.id), v_trainer.max_clients;
  end if;
  update public.profiles set trainer_id = v_trainer.id where id = auth.uid();
  return v_trainer.name;
end $$;

create or replace function public.request_trainer(p_trainer uuid, p_message text default null)
returns public.trainer_requests
language plpgsql security definer set search_path = public as $$
declare
  v_me public.profiles;
  v_t  public.profiles;
  r    public.trainer_requests;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.id is null then raise exception 'O trénink může požádat jen klient.'; end if;
  select * into v_t from public.profiles where id = p_trainer and trainer_at is not null;
  if v_t.id is null or not v_t.listed then raise exception 'Trenér nenalezen.'; end if;
  if v_t.id = v_me.id then raise exception 'Sám/sama sobě trenérem být nemůžeš.'; end if;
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
end $$;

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
  session_durations int[], free_spots int, verified boolean
)
language sql stable security definer set search_path = public as $$
  select * from (
    select p.id, p.name, p.bio, p.city, p.gym, p.specializations, p.price_per_session,
           p.experience_years, p.offers_online, p.offers_in_person,
           p.accepting_clients and coalesce(public._free_spots(p.id), 1) > 0 as accepting_clients,
           p.free_trial, p.session_durations, public._free_spots(p.id) as free_spots, p.trainer_verified_at is not null as verified
    from public.profiles p
    where p.trainer_at is not null and p.listed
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
  order by t.accepting_clients desc, t.verified desc, t.name
  limit 100;
$$;

drop function if exists public.get_trainer(uuid);
create function public.get_trainer(p_id uuid)
returns table (
  id uuid, name text, bio text, city text, gym text, specializations text[], price_per_session int,
  experience_years int, offers_online boolean, offers_in_person boolean, accepting_clients boolean, free_trial boolean,
  listed boolean, session_durations int[], free_spots int, verified boolean
)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.bio, p.city, p.gym, p.specializations, p.price_per_session,
         p.experience_years, p.offers_online, p.offers_in_person,
         p.accepting_clients and coalesce(public._free_spots(p.id), 1) > 0,
         p.free_trial, p.listed, p.session_durations, public._free_spots(p.id), p.trainer_verified_at is not null
  from public.profiles p
  where p.id = p_id and p.trainer_at is not null and (p.listed or p.id = public.my_trainer_id() or p.id = auth.uid());
$$;

create or replace function public.trainer_cities()
returns setof text
language sql stable security definer set search_path = public as $$
  select distinct trim(city) from public.profiles
  where trainer_at is not null and listed and nullif(trim(city), '') is not null
  order by 1;
$$;

create or replace function public.create_challenge(p_title text, p_metric text, p_target numeric, p_starts date, p_ends date, p_clients uuid[])
returns public.challenges
language plpgsql security definer set search_path = public as $$
declare
  c public.challenges;
  cl uuid;
begin
  if not public._is_trainer(auth.uid()) then raise exception 'Výzvy zakládá trenér.'; end if;
  if p_ends < current_date then raise exception 'Konec výzvy už proběhl.'; end if;
  if p_ends > p_starts + 92 then raise exception 'Výzva může trvat nejvýš 3 měsíce.'; end if;
  insert into public.challenges (trainer_id, title, metric, target, starts_on, ends_on, all_clients)
  values (auth.uid(), trim(p_title), p_metric, p_target, p_starts, p_ends, coalesce(cardinality(p_clients), 0) = 0)
  returning * into c;
  if not c.all_clients then
    foreach cl in array p_clients loop
      if not public.is_my_client(cl) then raise exception 'Klient nenalezen.'; end if;
      insert into public.challenge_clients (challenge_id, client_id) values (c.id, cl) on conflict do nothing;
    end loop;
  end if;
  return c;
end $$;

-- žebříček klientů trenéra: p_as = 'trainer' (Režim Trenér: moji klienti) nebo 'client' (klienti mého trenéra)
create or replace function public.leaderboard(p_as text)
returns table (rank int, name text, xp_month int, xp_total int, me boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
  t uuid;
begin
  select * into p from public.profiles where id = auth.uid();
  if p_as = 'trainer' and p.trainer_at is not null then t := p.id;
  elsif p.leaderboard_opt_in and p.trainer_id is not null then t := p.trainer_id;
  else return; end if;
  return query
    select (row_number() over (order by (x->>'month')::int desc, (x->>'total')::int desc, c.name))::int,
           public._short_name(c.name), (x->>'month')::int, (x->>'total')::int, c.id = auth.uid()
    from public.profiles c, lateral public._xp(c.id) x
    where c.trainer_id = t and c.leaderboard_opt_in
    order by 1;
end $$;
create or replace function public.leaderboard()
returns table (rank int, name text, xp_month int, xp_total int, me boolean)
language sql stable security definer set search_path = public as $$
  select * from public.leaderboard('client');
$$;

-- ---------- odznaky: trenérské k trenérovi navíc, sportovní pro všechny ----------
create or replace function public.evaluate_achievements(p_client uuid)
returns setof public.achievements_earned
language plpgsql security definer set search_path = public as $$
declare
  m jsonb;
  ch record;
  role_ text;
begin
  if public._is_trainer(p_client) then
    m := public.trainer_achievement_metrics(p_client);
    return query
      insert into public.achievements_earned (client_id, key, tier)
      select p_client, t.key, t.tier from public.achievement_tiers t
      where t.key in ('mentor', 'full_calendar', 'profile_card', 'mover')
        and coalesce((m ->> t.key)::numeric, 0) >= t.threshold
      on conflict (client_id, key, tier) do nothing
      returning *;
  end if;
  select role into role_ from public.profiles where id = p_client;
  if role_ is distinct from 'client' then return; end if;

  m := public.achievement_metrics(p_client);
  return query
    insert into public.achievements_earned (client_id, key, tier)
    select p_client, t.key, t.tier
    from public.achievement_tiers t
    where t.key not in ('mentor', 'full_calendar', 'profile_card', 'mover')
      and coalesce((m ->> t.key)::numeric, 0) >= t.threshold
    on conflict (client_id, key, tier) do nothing
    returning *;

  for ch in
    select c.id, c.title, c.target from public.challenge_participants p
    join public.challenges c on c.id = p.challenge_id
    where p.client_id = p_client and p.completed_at is null and current_date <= c.ends_on + 1
  loop
    if public.challenge_value(ch.id, p_client) >= ch.target then
      update public.challenge_participants set completed_at = now()
        where challenge_id = ch.id and client_id = p_client and completed_at is null;
      if found then
        return query
          insert into public.achievements_earned (client_id, key, tier, label)
          values (p_client, 'challenge', public._next_special_tier(p_client, 'challenge'), ch.title)
          on conflict (client_id, key, tier) do nothing
          returning *;
        -- Hybatel: trenérovi přibyla splněná výzva
        perform public.evaluate_achievements((select trainer_id from public.challenges where id = ch.id));
      end if;
    end if;
  end loop;
end $$;

-- Odznaky: p_trainer = true → trenérské ukazatele (Režim Trenér), jinak sportovní; earned vrací obojí
create or replace function public.achievement_progress(p_client uuid, p_trainer boolean)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  tr boolean := coalesce(p_trainer, false) and p_client = auth.uid() and public._is_trainer(p_client);
begin
  if not public.can_access_client(p_client) then raise exception 'Klient nenalezen.'; end if;
  return jsonb_build_object(
    'metrics', case when tr then public.trainer_achievement_metrics(p_client) else public.achievement_metrics(p_client) end,
    'tiers', (select coalesce(jsonb_object_agg(key, arr), '{}'::jsonb) from (
               select key, jsonb_agg(threshold order by tier) as arr from public.achievement_tiers group by key) t),
    'earned', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'key', key, 'tier', tier, 'earned_at', earned_at, 'seen', seen,
                                                            'label', label, 'note', note)
                                         order by earned_at), '[]'::jsonb)
               from public.achievements_earned where client_id = p_client),
    'xp', case when tr then jsonb_build_object('total', 0, 'month', 0) else public._xp(p_client) end
  );
end $$;
create or replace function public.achievement_progress(p_client uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.achievement_progress(p_client, false);
$$;

-- XP: trenérské odznaky (za klienty) se do XP nepočítají – žebříčky jsou za vlastní trénink
create or replace function public._xp_events_raw(p_client uuid)
returns table (day date, xp int)
language sql stable security definer set search_path = public as $$
  select * from public._xp_events_raw_base(p_client)
  union all
  select w.day, 50 from public.gym_challenge_rewards w where w.user_id = p_client
  union all
  select e.earned_at::date,
         -(case when e.tier >= (select max(t.tier) from public.achievement_tiers t where t.key = e.key) then 100 else 50 end)
    from public.achievements_earned e
   where e.client_id = p_client and e.key in ('mentor', 'full_calendar', 'profile_card', 'mover');
$$;
revoke execute on function public._xp_events_raw(uuid) from public, anon, authenticated;

-- ---------- admin ----------
create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'clients', (select count(*) from public.profiles where trainer_id is not null),
    'trainers', (select count(*) from public.profiles where trainer_at is not null),
    'new_7', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'active_7', (select count(distinct client_id) from public.workouts where created_at > now() - interval '7 days'),
    'active_30', (select count(distinct client_id) from public.workouts where created_at > now() - interval '30 days'),
    'workouts_7', (select count(*) from public.workouts where created_at > now() - interval '7 days'),
    'community', (select count(*) from public.profiles where social_ok_at is not null and nick is not null),
    'posts_7', (select count(*) from public.posts where created_at > now() - interval '7 days'),
    'friendships', (select count(*) from public.friendships where status = 'accepted'),
    'open_reports', (select count(*) from public.reports where status = 'open'),
    'banned', (select count(*) from public.profiles where banned_at is not null),
    'admins', (select count(*) from public.app_admins),
    'season_members', (select count(*) from public.season_members sm join public.seasons s on s.id = sm.season_id
                        where s.starts_on <= public._today() and s.ends_on >= public._today()),
    'trainer_requests', (select count(*) from public.trainer_verifications where status = 'pending'));
end $$;

create or replace function public.admin_users(p_q text)
returns table (id uuid, name text, nick text, role text, created_at timestamptz, last_workout date, workouts int,
               community boolean, banned boolean, admin text, email text)
language plpgsql stable security definer set search_path = public, auth as $$
declare
  me uuid := public._require_admin();
  owner boolean := public._admin_level(me) = 'owner';
  q text := lower(trim(coalesce(p_q, '')));
begin
  return query
    select p.id, p.name, p.nick,
           case when p.trainer_verified_at is not null then 'verified_trainer' when p.trainer_at is not null then 'trainer' else 'client' end,
           p.created_at,
           (select max(w.date) from public.workouts w where w.client_id = p.id),
           (select count(*)::int from public.workouts w where w.client_id = p.id),
           p.social_ok_at is not null, p.banned_at is not null, public._admin_level(p.id),
           case when owner then (select u.email::text from auth.users u where u.id = p.id) end
      from public.profiles p
     where q = '' or lower(p.name) like '%' || q || '%' or lower(coalesce(p.nick, '')) like '%' || q || '%'
        or (owner and exists (select 1 from auth.users u where u.id = p.id and lower(u.email) like '%' || q || '%'))
     order by p.created_at desc
     limit 50;
end $$;

revoke execute on function public.trainer_become(), public.switch_to_athlete(), public.my_trainer_state(), public.trainer_verify_request(text),
  public.trainer_verify_cancel(), public.admin_trainer_requests(), public.admin_trainer_decide(uuid, boolean, text), public.admin_trainer_unverify(uuid),
  public.search_trainers(text, text, text, int, boolean, boolean, boolean, boolean, int), public.get_trainer(uuid),
  public.leaderboard(text), public.achievement_progress(uuid, boolean) from public, anon;
grant execute on function public.trainer_become(), public.switch_to_athlete(), public.my_trainer_state(), public.trainer_verify_request(text),
  public.trainer_verify_cancel(), public.admin_trainer_requests(), public.admin_trainer_decide(uuid, boolean, text), public.admin_trainer_unverify(uuid),
  public.search_trainers(text, text, text, int, boolean, boolean, boolean, boolean, int), public.get_trainer(uuid),
  public.leaderboard(text), public.achievement_progress(uuid, boolean) to authenticated;
revoke execute on function public.set_trainer_code() from public, anon, authenticated;

-- XP trenérů přepočítat (trenérské odznaky se už nepočítají)
select public._xp_refresh(id) from public.profiles where trainer_at is not null;
