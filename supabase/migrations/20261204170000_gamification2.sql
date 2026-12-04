-- =========================================================
-- Posilka – gamifikace, fáze 2
-- XP a úrovně, dobrovolný žebříček, výzvy od trenéra, pochvala od trenéra, Cíl splněn.
-- Všechno počítá a zapisuje databáze; klient ani trenér nemůžou XP ani odznak zapsat napřímo.
-- Jde spustit opakovaně.
-- =========================================================

-- ---------- žebříček: dobrovolný, ve výchozím stavu vypnutý ----------

alter table public.profiles add column if not exists leaderboard_opt_in boolean not null default false;
grant update (leaderboard_opt_in) on public.profiles to authenticated;

-- ---------- zvláštní odznaky: pochvala, cíl splněn, výzva splněna ----------
-- Ukládají se do achievements_earned jako další „úroveň“ (1, 2, 3…) s vlastním názvem.

alter table public.achievements_earned add column if not exists label text;
alter table public.achievements_earned add column if not exists note text;
alter table public.achievements_earned add column if not exists created_by uuid references public.profiles (id) on delete set null;

-- ---------- výzvy od trenéra ----------

create table if not exists public.challenges (
  id          uuid primary key default gen_random_uuid(),
  trainer_id  uuid not null references public.profiles (id) on delete cascade,
  title       text not null check (char_length(trim(title)) between 1 and 80),
  metric      text not null check (metric in ('workouts', 'sessions', 'food_days', 'water_days', 'protein_days', 'tonnage')),
  target      numeric not null check (target > 0),
  starts_on   date not null,
  ends_on     date not null,
  all_clients boolean not null default true,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists challenges_trainer_idx on public.challenges (trainer_id, ends_on);

-- pro koho výzva je, když není pro všechny
create table if not exists public.challenge_clients (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  client_id    uuid not null references public.profiles (id) on delete cascade,
  primary key (challenge_id, client_id)
);

-- kdo výzvu přijal a kdy ji splnil
create table if not exists public.challenge_participants (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  client_id    uuid not null references public.profiles (id) on delete cascade,
  joined_at    timestamptz not null default now(),
  completed_at timestamptz,
  primary key (challenge_id, client_id)
);

alter table public.challenges enable row level security;
alter table public.challenge_clients enable row level security;
alter table public.challenge_participants enable row level security;

-- výzvu vidí její trenér a klienti, pro které je
create or replace function public.can_see_challenge(p_challenge uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.challenges c
    where c.id = p_challenge
      and (c.trainer_id = auth.uid()
        or (c.trainer_id = public.my_trainer_id()
            and (c.all_clients or exists (select 1 from public.challenge_clients cc
                                          where cc.challenge_id = c.id and cc.client_id = auth.uid()))))
  );
$$;

drop policy if exists "challenges: read" on public.challenges;
create policy "challenges: read" on public.challenges for select to authenticated
  using (public.can_see_challenge(id));
drop policy if exists "challenge_clients: read" on public.challenge_clients;
create policy "challenge_clients: read" on public.challenge_clients for select to authenticated
  using (client_id = auth.uid() or exists (select 1 from public.challenges c where c.id = challenge_id and c.trainer_id = auth.uid()));
drop policy if exists "challenge_participants: read" on public.challenge_participants;
create policy "challenge_participants: read" on public.challenge_participants for select to authenticated
  using (client_id = auth.uid() or exists (select 1 from public.challenges c where c.id = challenge_id and c.trainer_id = auth.uid()));

grant select on public.challenges, public.challenge_clients, public.challenge_participants to authenticated;
revoke insert, update, delete on public.challenges, public.challenge_clients, public.challenge_participants from authenticated, anon;

-- ---------- pomocné ----------

-- „Jana Nováková“ → „Jana N.“ (žebříček a pořadí ve výzvě neukazují celé jméno)
create or replace function public._short_name(p_name text)
returns text language sql immutable as $$
  select case when position(' ' in trim(p_name)) > 0
    then split_part(trim(p_name), ' ', 1) || ' ' || left(split_part(trim(p_name), ' ', 2), 1) || '.'
    else trim(p_name) end;
$$;

-- hodnota výzvy pro klienta: počítá se jen to, co spadá do termínu výzvy
create or replace function public.challenge_value(p_challenge uuid, p_client uuid)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  c public.challenges;
  g public.nutrition_goals;
  v numeric;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.id is null then return 0; end if;
  select * into g from public.nutrition_goals where client_id = p_client;
  if c.metric = 'workouts' then
    select count(*) into v from public.workouts where client_id = p_client and date between c.starts_on and c.ends_on;
  elsif c.metric = 'sessions' then
    select count(*) into v from public.sessions where client_id = p_client and status = 'confirmed'
      and start_at < now() and start_at::date between c.starts_on and c.ends_on;
  elsif c.metric = 'food_days' then
    select count(distinct date) into v from public.food_entries where client_id = p_client and date between c.starts_on and c.ends_on;
  elsif c.metric = 'water_days' then
    if coalesce(g.water_ml, 0) <= 0 then return 0; end if;
    select count(*) into v from (select date from public.water_entries where client_id = p_client and date between c.starts_on and c.ends_on
      group by date having sum(ml) >= g.water_ml) d;
  elsif c.metric = 'protein_days' then
    if coalesce(g.protein, 0) <= 0 then return 0; end if;
    select count(*) into v from (select date from public.food_entries where client_id = p_client and date between c.starts_on and c.ends_on
      group by date having sum(coalesce(protein, 0)) >= g.protein) d;
  elsif c.metric = 'tonnage' then
    select coalesce(sum(coalesce((e->>'sets')::numeric, 0) * coalesce((e->>'reps')::numeric, 0) * coalesce((e->>'weight')::numeric, 0)), 0)
      into v from public.workouts w, jsonb_array_elements(w.exercises) e
      where w.client_id = p_client and w.date between c.starts_on and c.ends_on;
  end if;
  return coalesce(round(v), 0);
end;
$$;

-- další pořadové číslo zvláštního odznaku (pochvala 1, 2, 3…)
create or replace function public._next_special_tier(p_client uuid, p_key text)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(max(tier), 0) + 1 from public.achievements_earned where client_id = p_client and key = p_key;
$$;

-- ---------- XP ----------
-- Trénink +20, nový rekord +15, absolvovaný termín +25, den se zapsaným jídlem +5, splněná voda +3,
-- splněné bílkoviny +5, měření váhy +5, odznak +50 (nejvyšší úroveň +100), výzva splněna +100, cíl splněn +100.
-- Pochvala XP nedává – trenér by jinak mohl klientovi body přidávat ručně.

create or replace function public.xp_events(p_client uuid)
returns table (day date, xp int)
language plpgsql stable security definer set search_path = public as $$
declare
  g public.nutrition_goals;
begin
  select * into g from public.nutrition_goals where client_id = p_client;

  return query select w.date, 20 from public.workouts w where w.client_id = p_client;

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

  return query select m.date, 5 from public.measurements m where m.client_id = p_client;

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

create or replace function public._xp(p_client uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'total', coalesce(sum(xp), 0),
    'month', coalesce(sum(xp) filter (where day >= date_trunc('month', current_date)::date), 0))
  from public.xp_events(p_client);
$$;

-- ---------- výpočet odznaků (rozšíření fáze 1 o výzvy) ----------

create or replace function public.evaluate_achievements(p_client uuid)
returns setof public.achievements_earned
language plpgsql security definer set search_path = public as $$
declare
  m jsonb;
  ch record;
begin
  if not exists (select 1 from public.profiles where id = p_client and role = 'client') then return; end if;
  m := public.achievement_metrics(p_client);
  return query
    insert into public.achievements_earned (client_id, key, tier)
    select p_client, t.key, t.tier
    from public.achievement_tiers t
    where coalesce((m ->> t.key)::numeric, 0) >= t.threshold
    on conflict (client_id, key, tier) do nothing
    returning *;

  -- přijaté výzvy: splněno, když hodnota v termínu výzvy dosáhne cíle (den po konci se ještě dopočítá)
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
      end if;
    end if;
  end loop;
end;
$$;

-- postup pro obrazovku Odznaky: navíc XP
create or replace function public.achievement_progress(p_client uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_access_client(p_client) then raise exception 'Klient nenalezen.'; end if;
  return jsonb_build_object(
    'metrics', public.achievement_metrics(p_client),
    'tiers', (select coalesce(jsonb_object_agg(key, arr), '{}'::jsonb) from (
               select key, jsonb_agg(threshold order by tier) as arr from public.achievement_tiers group by key) t),
    'earned', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'key', key, 'tier', tier, 'earned_at', earned_at, 'seen', seen,
                                                            'label', label, 'note', note)
                                         order by earned_at), '[]'::jsonb)
               from public.achievements_earned where client_id = p_client),
    'xp', public._xp(p_client)
  );
end;
$$;

-- ---------- trenér: pochvala a cíl splněn ----------

create or replace function public.send_kudos(p_client uuid, p_title text, p_message text)
returns public.achievements_earned
language plpgsql security definer set search_path = public as $$
declare
  r public.achievements_earned;
begin
  if not public.is_my_client(p_client) then raise exception 'Klient nenalezen.'; end if;
  if char_length(trim(coalesce(p_title, ''))) not between 1 and 60 then raise exception 'Napiš krátký název pochvaly (do 60 znaků).'; end if;
  if char_length(coalesce(p_message, '')) > 500 then raise exception 'Zpráva je moc dlouhá (max 500 znaků).'; end if;
  insert into public.achievements_earned (client_id, key, tier, label, note, created_by)
  values (p_client, 'kudos', public._next_special_tier(p_client, 'kudos'), trim(p_title), nullif(trim(coalesce(p_message, '')), ''), auth.uid())
  returning * into r;
  return r;
end;
$$;

create or replace function public.mark_goal_done(p_client uuid)
returns public.achievements_earned
language plpgsql security definer set search_path = public as $$
declare
  g text;
  r public.achievements_earned;
begin
  if not public.is_my_client(p_client) then raise exception 'Klient nenalezen.'; end if;
  select trim(goal) into g from public.profiles where id = p_client;
  if coalesce(g, '') = '' then raise exception 'Klient nemá zapsaný cíl.'; end if;
  if exists (select 1 from public.achievements_earned where client_id = p_client and key = 'goal_done' and label = g) then
    raise exception 'Tenhle cíl už je splněný. Zapiš klientovi nový cíl v Plánu.';
  end if;
  insert into public.achievements_earned (client_id, key, tier, label, created_by)
  values (p_client, 'goal_done', public._next_special_tier(p_client, 'goal_done'), g, auth.uid())
  returning * into r;
  return r;
end;
$$;

-- ---------- výzvy: trenér ----------

create or replace function public.create_challenge(p_title text, p_metric text, p_target numeric, p_starts date, p_ends date, p_clients uuid[])
returns public.challenges
language plpgsql security definer set search_path = public as $$
declare
  c public.challenges;
  cl uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'trainer') then raise exception 'Výzvy zakládá trenér.'; end if;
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
end;
$$;

create or replace function public.delete_challenge(p_challenge uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.challenges where id = p_challenge and trainer_id = auth.uid();
  if not found then raise exception 'Výzva nenalezena.'; end if;
end;
$$;

-- výzvy trenéra s účastníky a jejich postupem (běžící a skončené za posledních 30 dní)
create or replace function public.trainer_challenges()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'title', c.title, 'metric', c.metric, 'target', c.target,
      'starts_on', c.starts_on, 'ends_on', c.ends_on, 'all_clients', c.all_clients,
      'invited', case when c.all_clients
                   then (select count(*) from public.profiles p where p.trainer_id = c.trainer_id and p.role = 'client')
                   else (select count(*) from public.challenge_clients cc where cc.challenge_id = c.id) end,
      'participants', (select coalesce(jsonb_agg(jsonb_build_object(
          'client_id', pa.client_id, 'name', pr.name, 'value', public.challenge_value(c.id, pa.client_id),
          'completed_at', pa.completed_at) order by pa.completed_at nulls last, pr.name), '[]'::jsonb)
        from public.challenge_participants pa join public.profiles pr on pr.id = pa.client_id
        where pa.challenge_id = c.id)
    ) order by c.ends_on desc, c.created_at desc), '[]'::jsonb)
  from public.challenges c
  where c.trainer_id = auth.uid() and c.ends_on >= current_date - 30;
$$;

-- ---------- výzvy: klient ----------

create or replace function public.join_challenge(p_challenge uuid)
returns setof public.achievements_earned
language plpgsql security definer set search_path = public as $$
declare
  c public.challenges;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.id is null or not public.can_see_challenge(p_challenge)
     or not exists (select 1 from public.profiles where id = auth.uid() and role = 'client') then
    raise exception 'Výzva nenalezena.';
  end if;
  if c.ends_on < current_date then raise exception 'Výzva už skončila.'; end if;
  insert into public.challenge_participants (challenge_id, client_id) values (p_challenge, auth.uid()) on conflict do nothing;
  return query select * from public.evaluate_achievements(auth.uid());   -- mohl ji splnit už teď
end;
$$;

create or replace function public.leave_challenge(p_challenge uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.challenge_participants where challenge_id = p_challenge and client_id = auth.uid() and completed_at is null;
end;
$$;

-- výzvy klienta: běžící (a skončené za posledních 7 dní nebo splněné), s postupem;
-- pořadí jen mezi účastníky se zapnutým žebříčkem a jen když ho má zapnutý i klient sám
create or replace function public.client_challenges()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me public.profiles;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.role is distinct from 'client' or me.trainer_id is null then return '[]'::jsonb; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'title', c.title, 'metric', c.metric, 'target', c.target,
        'starts_on', c.starts_on, 'ends_on', c.ends_on,
        'joined', pa.client_id is not null, 'completed_at', pa.completed_at,
        'value', public.challenge_value(c.id, me.id),
        'ranking', case when me.leaderboard_opt_in and pa.client_id is not null then (
            select coalesce(jsonb_agg(jsonb_build_object('name', public._short_name(r.name), 'value', r.v, 'me', r.id = me.id)
                                      order by r.v desc, r.name), '[]'::jsonb)
            from (select pr.id, pr.name, public.challenge_value(c.id, pr.id) as v
                  from public.challenge_participants p2 join public.profiles pr on pr.id = p2.client_id
                  where p2.challenge_id = c.id and pr.leaderboard_opt_in) r)
          else null end
      ) order by (pa.completed_at is not null), c.ends_on), '[]'::jsonb)
    from public.challenges c
    left join public.challenge_participants pa on pa.challenge_id = c.id and pa.client_id = me.id
    where public.can_see_challenge(c.id)
      and (c.ends_on >= current_date - 7)
  );
end;
$$;

-- ---------- žebříček ----------
-- Trenér: jeho klienti se zapnutým žebříčkem. Klient: jen když ho má zapnutý sám, klienti stejného trenéra se zapnutým žebříčkem.
-- Pořadí podle XP za aktuální měsíc. Jen zkrácené jméno a XP, žádná váha ani jídlo.

create or replace function public.leaderboard()
returns table (rank int, name text, xp_month int, xp_total int, me boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
  t uuid;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.role = 'trainer' then t := p.id;
  elsif p.role = 'client' and p.leaderboard_opt_in and p.trainer_id is not null then t := p.trainer_id;
  else return; end if;
  return query
    select (row_number() over (order by (x->>'month')::int desc, (x->>'total')::int desc, c.name))::int,
           public._short_name(c.name), (x->>'month')::int, (x->>'total')::int, c.id = auth.uid()
    from public.profiles c, lateral public._xp(c.id) x
    where c.trainer_id = t and c.role = 'client' and c.leaderboard_opt_in
    order by 1;
end;
$$;

-- ---------- práva funkcí ----------

revoke execute on function public.can_see_challenge(uuid) from public, anon;
revoke execute on function public._short_name(text) from public, anon, authenticated;
revoke execute on function public.challenge_value(uuid, uuid) from public, anon, authenticated;
revoke execute on function public._next_special_tier(uuid, text) from public, anon, authenticated;
revoke execute on function public.xp_events(uuid) from public, anon, authenticated;
revoke execute on function public._xp(uuid) from public, anon, authenticated;
revoke execute on function public.evaluate_achievements(uuid) from public, anon, authenticated;
revoke execute on function public.achievement_progress(uuid) from public, anon;
revoke execute on function public.send_kudos(uuid, text, text) from public, anon;
revoke execute on function public.mark_goal_done(uuid) from public, anon;
revoke execute on function public.create_challenge(text, text, numeric, date, date, uuid[]) from public, anon;
revoke execute on function public.delete_challenge(uuid) from public, anon;
revoke execute on function public.trainer_challenges() from public, anon;
revoke execute on function public.join_challenge(uuid) from public, anon;
revoke execute on function public.leave_challenge(uuid) from public, anon;
revoke execute on function public.client_challenges() from public, anon;
revoke execute on function public.leaderboard() from public, anon;

grant execute on function public.can_see_challenge(uuid) to authenticated;
grant execute on function public.achievement_progress(uuid) to authenticated;
grant execute on function public.send_kudos(uuid, text, text) to authenticated;
grant execute on function public.mark_goal_done(uuid) to authenticated;
grant execute on function public.create_challenge(text, text, numeric, date, date, uuid[]) to authenticated;
grant execute on function public.delete_challenge(uuid) to authenticated;
grant execute on function public.trainer_challenges() to authenticated;
grant execute on function public.join_challenge(uuid) to authenticated;
grant execute on function public.leave_challenge(uuid) to authenticated;
grant execute on function public.client_challenges() to authenticated;
grant execute on function public.leaderboard() to authenticated;
