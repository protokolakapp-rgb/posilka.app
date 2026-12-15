-- Účty posiloven, fáze 5 (15. 12. 2026, `docs/ucty-posiloven.md`): výzvy a žebříček posilovny.
-- Okruh posilovny = aktivní členové a lidé, kteří ji mají jako svou (profiles.home_gym). Jen ti se přidávají k výzvám
-- a do žebříčku – obojí dobrovolně (účast ve výzvě i žebříček je opt-in, ostatní účastníci pak vidí jméno a výsledek).
-- Výzvy zakládá tým ověřené posilovny (majitel, správce, trenér):
--   personal = každý sám (cíl na člověka, pořadí účastníků), together = společný cíl (součet účastníků).
-- Odměna jako u týmových výzev: +50 XP za splnění, jen když výzva trvá aspoň 7 dní a přispěli / účastní se aspoň 2 lidé.
-- Vyhodnocuje pg_cron každou hodinu (čtecí funkce nic nezapisují).

create table if not exists public.gym_challenges (
  id            uuid primary key default gen_random_uuid(),
  gym_id        uuid not null references public.gyms (id) on delete cascade,
  created_by    uuid references public.profiles (id) on delete set null,
  kind          text not null check (kind in ('personal', 'together')),
  title         text not null check (char_length(title) between 2 and 60),
  description   text check (description is null or char_length(description) <= 300),
  metric        text not null check (metric in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage', 'load', 'minutes')),
  target        numeric not null check (target > 0),
  starts_on     date not null,
  ends_on       date not null check (ends_on >= starts_on),
  completed_at  timestamptz,
  settled_at    timestamptz,
  cancelled_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists gym_challenges_gym_idx on public.gym_challenges (gym_id, ends_on);
create index if not exists gym_challenges_created_by_fk_idx on public.gym_challenges (created_by);

create table if not exists public.gym_challenge_members (
  challenge_id  uuid not null references public.gym_challenges (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  joined_at     timestamptz not null default now(),
  completed_at  timestamptz,
  primary key (challenge_id, user_id)
);
create index if not exists gym_challenge_members_user_fk_idx on public.gym_challenge_members (user_id);

create table if not exists public.gym_challenge_rewards (
  challenge_id  uuid not null references public.gym_challenges (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  day           date not null,
  primary key (challenge_id, user_id)
);
create index if not exists gym_challenge_rewards_user_fk_idx on public.gym_challenge_rewards (user_id);

create table if not exists public.gym_rankers (
  gym_id      uuid not null references public.gyms (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (gym_id, user_id)
);
create index if not exists gym_rankers_user_fk_idx on public.gym_rankers (user_id);

alter table public.gym_challenges enable row level security;
alter table public.gym_challenge_members enable row level security;
alter table public.gym_challenge_rewards enable row level security;
alter table public.gym_rankers enable row level security;
revoke all on public.gym_challenges, public.gym_challenge_members, public.gym_challenge_rewards, public.gym_rankers from anon, authenticated;

-- ---------- pomocné ----------
-- patří člověk do okruhu posilovny? (aktivní člen nebo ji má jako svou)
create or replace function public._gym_circle(p_gym uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.gym_members where gym_id = p_gym and user_id = p_user and status = 'active')
      or exists (select 1 from public.profiles where id = p_user and home_gym = p_gym);
$$;

create or replace function public._gch_value(c public.gym_challenges, p_user uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select case when c.starts_on > public._today() then 0
              else public._metric_value(p_user, c.metric, c.starts_on, least(c.ends_on, public._today())) end;
$$;

-- výsledky účastníků (bez zablokovaných vůči p_me)
create or replace function public._gch_people(c public.gym_challenges)
returns table (user_id uuid, v numeric)
language sql stable security definer set search_path = public as $$
  select m.user_id, public._gch_value(c, m.user_id) from public.gym_challenge_members m where m.challenge_id = c.id;
$$;

create or replace function public._gch_row(p_me uuid, c public.gym_challenges)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  d date := public._today();
  n int;
  total numeric;
  done int;
  mine numeric;
  joined boolean;
begin
  select count(*), coalesce(sum(x.v), 0), count(*) filter (where x.v >= c.target) into n, total, done from public._gch_people(c) x;
  joined := exists (select 1 from public.gym_challenge_members where challenge_id = c.id and user_id = p_me);
  mine := case when joined then public._gch_value(c, p_me) end;
  return jsonb_build_object(
    'id', c.id, 'gym', (select jsonb_build_object('id', g.id, 'name', g.name) from public.gyms g where g.id = c.gym_id),
    'kind', c.kind, 'title', c.title, 'description', c.description, 'metric', c.metric, 'target', c.target,
    'starts_on', c.starts_on, 'ends_on', c.ends_on,
    'status', case when c.cancelled_at is not null then 'cancelled' when c.starts_on > d then 'upcoming' when c.ends_on < d then 'ended' else 'running' end,
    'participants', n, 'total', total, 'done', done,
    'completed', case when c.kind = 'together' then c.completed_at is not null or total >= c.target end,
    'joined', joined, 'mine', mine,
    'can_manage', c.created_by = p_me or public._gym_manager(c.gym_id, p_me));
end $$;

revoke execute on function public._gym_circle(uuid, uuid), public._gch_value(public.gym_challenges, uuid),
  public._gch_people(public.gym_challenges), public._gch_row(uuid, public.gym_challenges) from public, anon, authenticated;

-- ---------- výzvy ----------
-- Výzvy posilovny: běžící, nadcházející a skončené za 30 dní (zrušené jen tým). Vidí je každý se zapnutým modulem
-- (název a cíl nejsou soukromé); přidat se jde jen z okruhu posilovny.
create or replace function public.gym_challenges_list(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  staff boolean := public._gym_role(p_gym, me) is not null;
begin
  if not public._gym_verified(p_gym) then
    return jsonb_build_object('challenges', '[]'::jsonb, 'can_create', false, 'eligible', false, 'social', public._social_ready(me), 'ranking', false, 'verified', false);
  end if;
  return jsonb_build_object(
    'challenges', coalesce((select jsonb_agg(public._gch_row(me, c) order by (c.ends_on < public._today()), c.starts_on desc, c.created_at desc)
                              from public.gym_challenges c
                             where c.gym_id = p_gym and c.ends_on >= public._today() - 30
                               and (c.cancelled_at is null or staff)), '[]'::jsonb),
    'can_create', staff, 'eligible', public._gym_circle(p_gym, me), 'social', public._social_ready(me),
    'ranking', exists (select 1 from public.gym_rankers where gym_id = p_gym and user_id = me), 'verified', true,
    'gym', (select jsonb_build_object('id', g.id, 'name', g.name) from public.gyms g where g.id = p_gym));
end $$;

create or replace function public.gym_challenge_get(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  c public.gym_challenges;
begin
  select * into c from public.gym_challenges where id = p_id;
  if not found or not public._gym_verified(c.gym_id) or (c.cancelled_at is not null and public._gym_role(c.gym_id, me) is null) then
    raise exception 'Výzva nenalezena.';
  end if;
  return public._gch_row(me, c) || jsonb_build_object(
    'eligible', public._gym_circle(c.gym_id, me), 'social', public._social_ready(me),
    'people', coalesce((select jsonb_agg(public._person_mini(p) || jsonb_build_object('v', x.v, 'me', p.id = me, 'done', x.v >= c.target)
                                         order by x.v desc, p.name)
                          from public._gch_people(c) x join public.profiles p on p.id = x.user_id
                         where p.id = me or not public._blocked(me, p.id)), '[]'::jsonb));
end $$;

-- Nová výzva: tým ověřené posilovny. Okruh posilovny dostane push (druh gym_news – „Novinky z mé posilovny“).
create or replace function public.gym_challenge_create(p_gym uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  k text := p ->> 'kind';
  mt text := p ->> 'metric';
  t text := public._clean_opt(p ->> 'title', 60);
  ds text := public._clean_opt(p ->> 'description', 300);
  tg numeric;
  st date;
  days int;
  id_ uuid;
  gname text;
  r record;
  L text;
begin
  if public._gym_role(p_gym, me) is null then raise exception 'Výzvy zakládá tým posilovny.'; end if;
  if not public._gym_verified(p_gym) then raise exception 'Výzvy má jen ověřená posilovna.'; end if;
  begin
    tg := round((p ->> 'target')::numeric);
    st := (p ->> 'starts_on')::date;
    days := (p ->> 'days')::int;
  exception when others then
    raise exception 'Zkontroluj výzvu: druh, co se počítá, cíl, začátek a délku.';
  end;
  if k is null or k not in ('personal', 'together')
     or mt is null or mt not in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage', 'load', 'minutes')
     or t is null or char_length(t) < 2 or tg is null or tg <= 0 or tg > (array[100000000, 1000000])[(mt <> 'tonnage')::int + 1]
     or st is null or st < public._today() or st > public._today() + 14 or days is null or days not between 3 and 60 then
    raise exception 'Zkontroluj výzvu: druh, co se počítá, cíl, začátek a délku.';
  end if;
  if (select count(*) from public.gym_challenges where gym_id = p_gym and cancelled_at is null and ends_on >= public._today()) >= 3 then
    raise exception 'Posilovna může mít najednou nejvýš 3 výzvy.';
  end if;
  if (select count(*) from public.gym_challenges where gym_id = p_gym and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Za den jdou založit nejvýš 3 výzvy.';
  end if;
  insert into public.gym_challenges (gym_id, created_by, kind, title, description, metric, target, starts_on, ends_on)
  values (p_gym, me, k, t, ds, mt, tg, st, st + days - 1) returning id into id_;
  select name into gname from public.gyms where id = p_gym;
  for r in select distinct p2.id from public.profiles p2
            where p2.id <> me and public.module_on('clubs', p2.id) and public._social_ready(p2.id)
              and not public._blocked(me, p2.id)
              and (p2.home_gym = p_gym or exists (select 1 from public.gym_members m where m.gym_id = p_gym and m.user_id = p2.id and m.status = 'active')) loop
    L := public._ulang(r.id);
    perform public._notify(r.id, 'gym_news', gname,
      public._l(L, 'Nová výzva: ', 'New challenge: ', 'Новий виклик: ', 'Новый вызов: ') || t, '/gym-challenge/' || id_);
  end loop;
  return id_;
end $$;

create or replace function public.gym_challenge_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  update public.gym_challenges c set cancelled_at = now()
   where c.id = p_id and c.cancelled_at is null and c.settled_at is null
     and (c.created_by = me or public._gym_manager(c.gym_id, me));
  if not found then raise exception 'Výzvu ruší ten, kdo ji založil, nebo majitel či správce.'; end if;
end $$;

create or replace function public.gym_challenge_join(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  c public.gym_challenges;
begin
  if not public._social_ready(me) then raise exception 'Nejdřív si v komunitě založ profil.'; end if;
  select * into c from public.gym_challenges where id = p_id;
  if not found or c.cancelled_at is not null or not public._gym_verified(c.gym_id) then raise exception 'Výzva nenalezena.'; end if;
  if c.ends_on < public._today() then raise exception 'Výzva už skončila.'; end if;
  if not public._gym_circle(c.gym_id, me) then
    raise exception 'K výzvám posilovny se přidávají její členové a lidé, kteří ji mají jako svou.';
  end if;
  insert into public.gym_challenge_members (challenge_id, user_id) values (p_id, me) on conflict do nothing;
end $$;

create or replace function public.gym_challenge_leave(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  delete from public.gym_challenge_members m using public.gym_challenges c
   where m.challenge_id = p_id and m.user_id = me and c.id = m.challenge_id and c.ends_on >= public._today();
  if not found then raise exception 'Ze skončené výzvy odejít nejde.'; end if;
end $$;

-- ---------- vyhodnocení (pg_cron každou hodinu) ----------
create or replace function public._gch_reward(c public.gym_challenges, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare L text;
begin
  insert into public.gym_challenge_rewards (challenge_id, user_id, day) values (c.id, p_user, public._today()) on conflict do nothing;
  if found then
    L := public._ulang(p_user);
    perform public._notify(p_user, 'challenges',
      public._l(L, 'Výzva posilovny splněna 🎉', 'Gym challenge completed 🎉', 'Виклик залу виконано 🎉', 'Вызов зала выполнен 🎉'),
      c.title || ' · +50 XP', '/gym-challenge/' || c.id);
  end if;
end $$;

create or replace function public.gym_challenges_settle()
returns int language plpgsql security definer set search_path = public as $$
declare
  c public.gym_challenges;
  r record;
  n int := 0;
  long_ boolean;
  total numeric;
  helpers int;
begin
  for c in select * from public.gym_challenges
            where cancelled_at is null and settled_at is null and starts_on <= public._today() for update skip locked loop
    long_ := c.ends_on - c.starts_on + 1 >= 7;
    if c.kind = 'personal' then
      update public.gym_challenge_members m set completed_at = now()
       where m.challenge_id = c.id and m.completed_at is null and public._gch_value(c, m.user_id) >= c.target;
      if long_ and (select count(*) from public.gym_challenge_members where challenge_id = c.id) >= 2 then
        for r in select m.user_id from public.gym_challenge_members m
                  where m.challenge_id = c.id and m.completed_at is not null
                    and not exists (select 1 from public.gym_challenge_rewards w where w.challenge_id = c.id and w.user_id = m.user_id) loop
          perform public._gch_reward(c, r.user_id);
        end loop;
      end if;
    else
      select coalesce(sum(x.v), 0), count(*) filter (where x.v > 0) into total, helpers from public._gch_people(c) x;
      if c.completed_at is null and total >= c.target then
        update public.gym_challenges set completed_at = now() where id = c.id;
        c.completed_at := now();
      end if;
      if c.completed_at is not null and long_ and helpers >= 2 then
        for r in select x.user_id from public._gch_people(c) x where x.v > 0 loop
          perform public._gch_reward(c, r.user_id);
        end loop;
      end if;
    end if;
    if c.ends_on < public._today() then update public.gym_challenges set settled_at = now() where id = c.id; end if;
    n := n + 1;
  end loop;
  -- staré výzvy (rok po konci) pryč; odměny zmizí s nimi, XP za ně zůstane jen do přepočtu → necháme 2 roky
  delete from public.gym_challenges where ends_on < public._today() - 730;
  return n;
end $$;
revoke execute on function public._gch_reward(public.gym_challenges, uuid), public.gym_challenges_settle() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('posilka-gym-challenges', '41 * * * *', 'select public.gym_challenges_settle()');
exception when others then
  raise notice 'pg_cron není k dispozici – výzvy posiloven se nevyhodnotí (%).', sqlerrm;
end $$;

-- ---------- XP: +50 za odměnu z výzvy posilovny ----------
do $$
begin
  if not exists (select 1 from pg_proc where proname = '_xp_events_raw_base' and pronamespace = 'public'::regnamespace) then
    alter function public._xp_events_raw(uuid) rename to _xp_events_raw_base;
  end if;
end $$;
create or replace function public._xp_events_raw(p_client uuid)
returns table (day date, xp int)
language sql stable security definer set search_path = public as $$
  select * from public._xp_events_raw_base(p_client)
  union all
  select w.day, 50 from public.gym_challenge_rewards w where w.user_id = p_client;
$$;
revoke execute on function public._xp_events_raw(uuid), public._xp_events_raw_base(uuid) from public, anon, authenticated;

drop trigger if exists gym_challenge_rewards_xp_ins on public.gym_challenge_rewards;
drop trigger if exists gym_challenge_rewards_xp_upd on public.gym_challenge_rewards;
drop trigger if exists gym_challenge_rewards_xp_del on public.gym_challenge_rewards;
create trigger gym_challenge_rewards_xp_ins after insert on public.gym_challenge_rewards
  referencing new table as nt for each statement execute function public._xp_touch('user_id');
create trigger gym_challenge_rewards_xp_upd after update on public.gym_challenge_rewards
  referencing old table as ot new table as nt for each statement execute function public._xp_touch('user_id');
create trigger gym_challenge_rewards_xp_del after delete on public.gym_challenge_rewards
  referencing old table as ot for each statement execute function public._xp_touch('user_id');

-- ---------- žebříček posilovny (dobrovolný) ----------
create or replace function public.gym_ranking_set(p_gym uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if not p_on then delete from public.gym_rankers where gym_id = p_gym and user_id = me; return; end if;
  if not public._social_ready(me) then raise exception 'Nejdřív si v komunitě založ profil.'; end if;
  if not public._gym_verified(p_gym) then raise exception 'Žebříček má jen ověřená posilovna.'; end if;
  if not public._gym_circle(p_gym, me) then
    raise exception 'Do žebříčku posilovny se přidávají její členové a lidé, kteří ji mají jako svou.';
  end if;
  insert into public.gym_rankers (gym_id, user_id) values (p_gym, me) on conflict do nothing;
end $$;

-- Pořadí: jen přihlášení do žebříčku, kteří do okruhu pořád patří. Vidí ho okruh posilovny a tým.
create or replace function public.gym_ranking(p_gym uuid, p_period text, p_category text)
returns table (rank int, user_id uuid, nick text, name text, avatar text, value numeric, me boolean, title text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := public._require_clubs();
  d date := public._today();
  f date := case when p_period = 'week' then public._week_of(d) else date_trunc('month', d)::date end;
begin
  if p_category not in ('xp', 'workouts', 'active_days', 'progress', 'load') or p_period not in ('week', 'month') then
    raise exception 'Neznámá volba.';
  end if;
  if not public._gym_verified(p_gym) or not (public._gym_circle(p_gym, v_me) or public._gym_role(p_gym, v_me) is not null) then
    raise exception 'Žebříček posilovny vidí její členové a lidé, kteří ji mají jako svou.';
  end if;
  return query
    with people as (
      select p.id, p.nick, p.name, p.avatar_path
        from public.gym_rankers k join public.profiles p on p.id = k.user_id
       where k.gym_id = p_gym and public._gym_circle(p_gym, p.id) and public.module_on('clubs', p.id)
         and public._social_ready(p.id) and not public._blocked(v_me, p.id)
         and (p_category <> 'xp' or public.module_on('gamification', p.id))
    ),
    vals as (select pe.*, public._rank_value(pe.id, p_category, p_period, f, d) as v from people pe),
    ranked as (select (rank() over (order by v.v desc))::int as r, v.* from vals v where v.v is not null and (v.v > 0 or v.id = v_me))
    select r.r, r.id, r.nick, r.name, r.avatar_path, r.v, r.id = v_me, public._shown_title(r.id)
      from ranked r where r.r <= 100 or r.id = v_me
     order by r.r, r.nick;
end $$;

-- ---------- Přehled: nová výzva v mé posilovně, ke které jsem se nepřidal/a (7 dní od začátku) ----------
create or replace function public.my_gym_challenge()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) or not public.module_on('social', me) or not public._social_ready(me) then return null; end if;
  return (select public._gch_row(me, c)
            from public.gym_challenges c
           where c.cancelled_at is null and c.ends_on >= public._today() and c.starts_on >= public._today() - 7
             and public._gym_circle(c.gym_id, me) and public._gym_verified(c.gym_id)
             and not exists (select 1 from public.gym_challenge_members m where m.challenge_id = c.id and m.user_id = me)
           order by c.created_at desc limit 1);
end $$;

revoke execute on function public.gym_challenges_list(uuid), public.gym_challenge_get(uuid), public.gym_challenge_create(uuid, jsonb),
  public.gym_challenge_cancel(uuid), public.gym_challenge_join(uuid), public.gym_challenge_leave(uuid),
  public.gym_ranking_set(uuid, boolean), public.gym_ranking(uuid, text, text), public.my_gym_challenge() from public, anon;
grant execute on function public.gym_challenges_list(uuid), public.gym_challenge_get(uuid), public.gym_challenge_create(uuid, jsonb),
  public.gym_challenge_cancel(uuid), public.gym_challenge_join(uuid), public.gym_challenge_leave(uuid),
  public.gym_ranking_set(uuid, boolean), public.gym_ranking(uuid, text, text), public.my_gym_challenge() to authenticated;
