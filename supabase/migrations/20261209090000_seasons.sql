-- Fáze 5a (modul Gamifikace): sezóny – časově omezené výzvy od Posilky s vlastním odznakem,
-- XP a žebříčkem. Nová sezóna = nový řádek v `seasons` + jeho cíle v `season_goals` (migrace nebo Table editor).

create table if not exists public.seasons (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique check (key ~ '^[a-z0-9_]+$'),
  title       jsonb not null,          -- {"cs": "...", "en": "...", "uk": "...", "ru": "..."}
  description jsonb not null default '{}'::jsonb,
  icon        text not null default 'snow',
  starts_on   date not null,
  ends_on     date not null,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table if not exists public.season_goals (
  season_id uuid not null references public.seasons (id) on delete cascade,
  pos       int not null,
  metric    text not null check (metric in ('workouts', 'active_days', 'food_days', 'water_days', 'protein_days', 'tonnage')),
  target    numeric not null check (target > 0),
  primary key (season_id, pos)
);

create table if not exists public.season_members (
  season_id    uuid not null references public.seasons (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  joined_at    timestamptz not null default now(),
  completed_at timestamptz,
  primary key (season_id, user_id)
);

alter table public.seasons enable row level security;
alter table public.season_goals enable row level security;
alter table public.season_members enable row level security;
revoke all on public.seasons, public.season_goals, public.season_members from anon, authenticated;

-- Text v jazyce uživatele (záložně česky)
create or replace function public._loc(p_text jsonb, p_lang text)
returns text language sql immutable as $$
  select coalesce(p_text ->> coalesce(p_lang, 'cs'), p_text ->> 'cs', '');
$$;

-- Splnil člověk všechny cíle sezóny? → zapíše splnění a odznak „Sezóna“ (zvláštní odznak s názvem sezóny)
create or replace function public._refresh_season(p_user uuid, p_season uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.seasons;
  done boolean;
begin
  select * into s from public.seasons where id = p_season;
  if not found or s.starts_on > public._today() then return; end if;
  if not exists (select 1 from public.season_members where season_id = p_season and user_id = p_user and completed_at is null) then return; end if;
  if public._today() > s.ends_on + 1 then return; end if;
  select bool_and(public._metric_value(p_user, g.metric, s.starts_on, s.ends_on) >= g.target) into done
    from public.season_goals g where g.season_id = p_season;
  if coalesce(done, false) then
    update public.season_members set completed_at = now() where season_id = p_season and user_id = p_user;
    insert into public.achievements_earned (client_id, key, tier, label, seen)
    values (p_user, 'season', public._next_special_tier(p_user, 'season'), public._loc(s.title, 'cs'), false);
  end if;
end $$;
revoke execute on function public._refresh_season(uuid, uuid) from public, anon, authenticated;

-- Sezóny: běžící, budoucí do 14 dní a skončené do 7 dní; s cíli a mým postupem
create or replace function public.seasons_list()
returns setof jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  L text;
  s public.seasons;
  member public.season_members;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('gamification', me) then return; end if;
  select coalesce(lang, 'cs') into L from public.profiles where id = me;
  for s in select * from public.seasons
            where ends_on >= public._today() - 7 and starts_on <= public._today() + 14
            order by starts_on
  loop
    perform public._refresh_season(me, s.id);
    select * into member from public.season_members where season_id = s.id and user_id = me;
    return next jsonb_build_object(
      'id', s.id, 'key', s.key, 'title', public._loc(s.title, L), 'description', public._loc(s.description, L),
      'icon', s.icon, 'starts_on', s.starts_on, 'ends_on', s.ends_on,
      'joined', member.user_id is not null, 'completed_at', member.completed_at,
      'members', (select count(*) from public.season_members m where m.season_id = s.id),
      'finished', (select count(*) from public.season_members m where m.season_id = s.id and m.completed_at is not null),
      'goals', (select coalesce(jsonb_agg(jsonb_build_object(
                   'metric', g.metric, 'target', g.target,
                   'value', case when member.user_id is not null and s.starts_on <= public._today()
                                 then public._metric_value(me, g.metric, s.starts_on, s.ends_on) end) order by g.pos), '[]'::jsonb)
                  from public.season_goals g where g.season_id = s.id));
  end loop;
end $$;

create or replace function public.join_season(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('gamification', me) then raise exception 'Gamifikace je vypnutá.'; end if;
  if not exists (select 1 from public.seasons where id = p_id and ends_on >= public._today()) then
    raise exception 'Sezóna už skončila.';
  end if;
  insert into public.season_members (season_id, user_id) values (p_id, me) on conflict do nothing;
  perform public._refresh_season(me, p_id);
end $$;

create or replace function public.leave_season(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  delete from public.season_members where season_id = p_id and user_id = me and completed_at is null;
end $$;

revoke execute on function public.seasons_list(), public.join_season(uuid), public.leave_season(uuid) from public, anon;
grant execute on function public.seasons_list(), public.join_season(uuid), public.leave_season(uuid) to authenticated;

-- ---------- XP: splněná sezóna +100 (k tomu +50 za odznak) ----------
create or replace function public.xp_events(p_client uuid)
returns table (day date, xp int)
language sql stable security definer set search_path = public as $$
  select * from public._xp_events_base(p_client)
  union all
  select (q.completed_at at time zone 'Europe/Prague')::date, case q.period when 'day' then 15 else 40 end
    from public.quests q where q.client_id = p_client and q.completed_at is not null
  union all
  select (max(q.completed_at) at time zone 'Europe/Prague')::date, case q.period when 'day' then 15 else 50 end
    from public.quests q where q.client_id = p_client
    group by q.period, q.period_start
    having count(*) >= 3 and count(*) = count(q.completed_at)
  union all
  select (m.completed_at at time zone 'Europe/Prague')::date, 50
    from public.group_challenge_members m join public.group_challenges g on g.id = m.challenge_id
   where m.user_id = p_client and m.completed_at is not null
     and g.ends_on - g.starts_on + 1 >= 7
     and (select count(*) from public.group_challenge_members o where o.challenge_id = g.id and o.status = 'joined') >= 2
  union all
  select (sm.completed_at at time zone 'Europe/Prague')::date, 100
    from public.season_members sm where sm.user_id = p_client and sm.completed_at is not null;
$$;
revoke execute on function public.xp_events(uuid) from public, anon, authenticated;

-- ---------- sezónní žebříček: ranking(…, 'season', …) = od začátku běžící sezóny, jen účastníci ----------
drop function if exists public.ranking(text, text, text);
create or replace function public.ranking(p_scope text, p_period text, p_category text)
returns table (rank int, user_id uuid, nick text, name text, avatar text, value numeric, me boolean, title text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := public._require_social();
  d date := public._today();
  ss public.seasons;
  f date;
  mine text;
begin
  if p_category not in ('xp', 'workouts', 'active_days', 'progress') then raise exception 'Neznámá volba.'; end if;
  if p_period = 'season' then
    select * into ss from public.seasons where starts_on <= d and ends_on >= d order by starts_on limit 1;
    if not found then return; end if;
    f := ss.starts_on;
  else
    f := case when p_period = 'week' then public._week_of(d) else date_trunc('month', d)::date end;
  end if;
  select ranking into mine from public.profiles where id = v_me;
  if mine = 'off' then return; end if;
  return query
    with people as (
      select p.id, p.nick, p.name, p.avatar_path
        from public.profiles p
       where (p.id = v_me
              or (p_scope = 'public' and mine = 'public' and p.ranking = 'public')
              or (p_scope <> 'public' and p.ranking in ('friends', 'public') and public._relation(v_me, p.id) = 'friend'))
         and public._social_ready(p.id) and not public._blocked(v_me, p.id)
         and (p_category <> 'xp' or public.module_on('gamification', p.id))
         and (p_period <> 'season' or exists (select 1 from public.season_members sm where sm.season_id = ss.id and sm.user_id = p.id))
    ),
    vals as (select pe.*, public._rank_value(pe.id, p_category, case when p_period = 'week' then 'week' else 'month' end, f, d) as v from people pe),
    ranked as (
      select (rank() over (order by v.v desc))::int as r, v.* from vals v where v.v is not null and (v.v > 0 or v.id = v_me)
    )
    select r.r, r.id, r.nick, r.name, r.avatar_path, r.v, r.id = v_me, public._shown_title(r.id)
      from ranked r
     where r.r <= 50 or r.id = v_me
     order by r.r, r.nick;
end $$;
revoke execute on function public.ranking(text, text, text) from public, anon;
grant execute on function public.ranking(text, text, text) to authenticated;

-- ---------- první sezóny ----------
insert into public.seasons (key, title, description, icon, starts_on, ends_on) values
  ('winter_2026', '{"cs": "Zimní výzva", "en": "Winter Challenge", "uk": "Зимовий виклик", "ru": "Зимний вызов"}',
   '{"cs": "Nenech zimu, ať tě zastaví. Do konce února: 30 tréninků, 60 aktivních dní a 50 tun.",
     "en": "Don''t let winter stop you. By the end of February: 30 workouts, 60 active days and 50 tons.",
     "uk": "Не дай зимі тебе зупинити. До кінця лютого: 30 тренувань, 60 активних днів і 50 тонн.",
     "ru": "Не дай зиме тебя остановить. До конца февраля: 30 тренировок, 60 активных дней и 50 тонн."}',
   'snow', date '2026-12-08', date '2027-02-28'),
  ('new_year_2027', '{"cs": "Novoroční proměna", "en": "New Year Transformation", "uk": "Новорічне перетворення", "ru": "Новогоднее преображение"}',
   '{"cs": "Leden bez výmluv: 12 tréninků, 25 aktivních dní a 20 dní se zapsaným jídlem.",
     "en": "January, no excuses: 12 workouts, 25 active days and 20 days with logged food.",
     "uk": "Січень без відмовок: 12 тренувань, 25 активних днів і 20 днів із записаною їжею.",
     "ru": "Январь без отговорок: 12 тренировок, 25 активных дней и 20 дней с записанной едой."}',
   'sparkles', date '2027-01-01', date '2027-01-31')
on conflict (key) do nothing;

insert into public.season_goals (season_id, pos, metric, target)
select s.id, g.pos, g.metric, g.target
  from public.seasons s
  join (values ('winter_2026', 1, 'workouts', 30), ('winter_2026', 2, 'active_days', 60), ('winter_2026', 3, 'tonnage', 50000),
               ('new_year_2027', 1, 'workouts', 12), ('new_year_2027', 2, 'active_days', 25), ('new_year_2027', 3, 'food_days', 20))
       as g(key, pos, metric, target) on g.key = s.key
on conflict do nothing;
