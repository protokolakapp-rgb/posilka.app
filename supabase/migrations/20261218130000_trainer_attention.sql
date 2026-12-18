-- Trenéři – menší upgrade, část 1 (18. 12. 2026): „Kdo potřebuje pozornost“ a komentáře k tréninkům.
--  * `trainer_attention()`: pro každého klienta trenéra důvody, proč se mu ozvat – odpověď na komentář, dlouho necvičil,
--    přestal zapisovat jídlo, stagnace v hlavním cviku, nový rekord. Jen čtení (stable), počítá se z dat, která trenér
--    už vidí (tréninky a jídlo klienta).
--  * `workout_comments`: soukromé vlákno trenér ↔ klient u konkrétního tréninku (modul trainers). Druhá strana dostane
--    upozornění `coach` (bez textu komentáře v logu). `seen_at` = druhá strana si vlákno otevřela.

create table if not exists public.workout_comments (
  id          uuid primary key default gen_random_uuid(),
  workout_id  uuid not null references public.workouts (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 500),
  created_at  timestamptz not null default now(),
  seen_at     timestamptz
);
create index if not exists workout_comments_workout_idx on public.workout_comments (workout_id, created_at);
create index if not exists workout_comments_author_idx on public.workout_comments (author_id, created_at);
alter table public.workout_comments enable row level security;
revoke all on public.workout_comments from anon, authenticated;

-- strany vlákna: klient (vlastník tréninku) a jeho současný trenér
create or replace function public._coach_parties(p_workout uuid, out client uuid, out trainer uuid)
language sql stable security definer set search_path = public as $$
  select w.client_id, case when public._is_trainer(p.trainer_id) then p.trainer_id end
    from public.workouts w join public.profiles p on p.id = w.client_id where w.id = p_workout;
$$;
revoke execute on function public._coach_parties(uuid) from public, anon, authenticated;

create or replace function public.workout_comments(p_workout uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c uuid;
  t uuid;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  select client, trainer into c, t from public._coach_parties(p_workout);
  if c is null or me not in (c, coalesce(t, c)) or not public.module_on('trainers', me) then
    return jsonb_build_object('can', false, 'items', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'can', t is not null,
    'trainer', case when t is not null then (select jsonb_build_object('id', id, 'name', name) from public.profiles where id = t) end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'body', x.body, 'created_at', x.created_at, 'mine', x.author_id = me,
                         'author', jsonb_build_object('id', p.id, 'name', p.name), 'seen', x.seen_at is not null) order by x.created_at)
                       from public.workout_comments x join public.profiles p on p.id = x.author_id
                      where x.workout_id = p_workout
                        -- trenér vidí jen svoje komentáře a komentáře klienta od chvíle, kdy je jeho trenérem
                        and (me = c or (x.author_id in (c, me)
                             and x.created_at >= coalesce((select trainer_since from public.profiles where id = c), '-infinity'::timestamptz)))), '[]'::jsonb));
end $$;

create or replace function public.workout_comment_add(p_workout uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c uuid;
  t uuid;
  b text := nullif(trim(p_body), '');
  id_ uuid;
  other uuid;
  L text;
  d date;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('trainers', me) then raise exception 'Trenéři teď nejsou zapnutí.'; end if;
  select client, trainer into c, t from public._coach_parties(p_workout);
  if c is null or t is null or me not in (c, t) then raise exception 'Komentovat může jen klient a jeho trenér.'; end if;
  if b is null or char_length(b) > 500 then raise exception 'Komentář má 1–500 znaků.'; end if;
  if (select count(*) from public.workout_comments where author_id = me and created_at > now() - interval '1 day') >= 100 then
    raise exception 'Komentářů je dnes moc, zkus to zítra.';
  end if;
  insert into public.workout_comments (workout_id, author_id, body) values (p_workout, me, b) returning id into id_;
  -- kdo odpovídá, vlákno četl: komentáře druhé strany jsou přečtené
  update public.workout_comments set seen_at = now() where workout_id = p_workout and author_id <> me and seen_at is null;
  other := case when me = c then t else c end;
  select coalesce(lang, 'cs') into L from public.profiles where id = other;
  select date into d from public.workouts where id = p_workout;
  perform public._notify(other, 'coach',
    case when me = t then public._l(L, 'Trenér okomentoval trénink', 'Your trainer commented on a workout', 'Тренер прокоментував тренування', 'Тренер прокомментировал тренировку')
         else (select name from public.profiles where id = me) || ': ' || public._l(L, 'odpověď ke komentáři', 'replied to your comment', 'відповідь на коментар', 'ответ на комментарий') end,
    public._l(L, 'Trénink ', 'Workout ', 'Тренування ', 'Тренировка ') || to_char(d, 'DD. MM.'),
    '/workout/' || p_workout);
  return id_;
end $$;

create or replace function public.workout_comment_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.workout_comments where id = p_id and author_id = auth.uid();
  if not found then raise exception 'Smazat jde jen vlastní komentář.'; end if;
end $$;

-- otevřel/a jsem vlákno: komentáře druhé strany jsou přečtené (idempotentní)
create or replace function public.workout_comments_seen(p_workout uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c uuid;
  t uuid;
begin
  select client, trainer into c, t from public._coach_parties(p_workout);
  if me is null or c is null or me not in (c, coalesce(t, c)) then return; end if;
  update public.workout_comments set seen_at = now()
   where workout_id = p_workout and author_id <> me and seen_at is null and (me = c or author_id = c);
end $$;

-- klient: tréninky s nepřečteným komentářem od trenéra (Přehled)
create or replace function public.my_coach_unseen()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('workout_id', w.id, 'date', w.date, 'title', w.title, 'n', x.n) order by x.last desc), '[]'::jsonb)
    from (select workout_id, count(*) as n, max(created_at) as last from public.workout_comments wc
           where wc.author_id <> auth.uid() and wc.seen_at is null and wc.created_at > now() - interval '30 days'
           group by workout_id) x
    join public.workouts w on w.id = x.workout_id and w.client_id = auth.uid()
   where public.module_on('trainers', auth.uid());
$$;

revoke execute on function public.workout_comments(uuid), public.workout_comment_add(uuid, text), public.workout_comment_delete(uuid),
  public.workout_comments_seen(uuid), public.my_coach_unseen() from public, anon;
grant execute on function public.workout_comments(uuid), public.workout_comment_add(uuid, text), public.workout_comment_delete(uuid),
  public.workout_comments_seen(uuid), public.my_coach_unseen() to authenticated;

-- ---------- kdo potřebuje pozornost ----------
create or replace function public.trainer_attention()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  d date := public._today();
begin
  if me is null or not public._is_trainer(me) or not public.module_on('trainers', me) then return '[]'::jsonb; end if;
  return coalesce((
    with cl as (select id, name, created_at from public.profiles where trainer_id = me and id <> me),
    -- série cviků s váhou za 8 týdnů (jméno cviku bez ohledu na velikost písmen)
    ex as (
      select w.client_id, w.date, lower(trim(e ->> 'name')) as k, e ->> 'name' as nm, (e ->> 'weight')::numeric as kg
        from public.workouts w join cl on cl.id = w.client_id
        cross join lateral jsonb_array_elements(w.exercises) e
       where w.date >= d - 56 and coalesce((e ->> 'weight')::numeric, 0) > 0
    ),
    prior_max as (   -- rekord před posledními 7 dny (celá historie)
      select w.client_id, lower(trim(e ->> 'name')) as k, max((e ->> 'weight')::numeric) as kg
        from public.workouts w join cl on cl.id = w.client_id
        cross join lateral jsonb_array_elements(w.exercises) e
       where w.date < d - 6 and coalesce((e ->> 'weight')::numeric, 0) > 0
       group by 1, 2
    ),
    rec as (
      select distinct on (x.client_id) x.client_id, x.nm, x.kg
        from (select client_id, k, (array_agg(nm order by date desc))[1] as nm, max(kg) as kg from ex where date >= d - 6 group by 1, 2) x
        join prior_max p on p.client_id = x.client_id and p.k = x.k and x.kg > p.kg
       order by x.client_id, x.kg - p.kg desc
    ),
    stall as (   -- nejčastější cvik posledních 4 týdnů, který proti předchozím 4 týdnům nepřidal
      select distinct on (a.client_id) a.client_id, a.nm, a.kg
        from (select client_id, k, (array_agg(nm order by date desc))[1] as nm, max(kg) as kg, count(distinct date) as n from ex where date >= d - 27 group by 1, 2) a
        join (select client_id, k, max(kg) as kg from ex where date < d - 27 group by 1, 2) b on b.client_id = a.client_id and b.k = a.k
       where a.n >= 4 and a.kg <= b.kg
       order by a.client_id, a.n desc
    ),
    last_w as (select client_id, max(date) as last from public.workouts where client_id in (select id from cl) group by 1),
    food as (
      select client_id,
             count(distinct date) filter (where date between d - 17 and d - 4) as before_days,
             count(*) filter (where date >= d - 2) as recent
        from public.food_entries where client_id in (select id from cl) and date >= d - 17 group by 1
    ),
    reply as (
      select w.client_id, count(*) as n, (array_agg(w.id order by wc.created_at desc))[1] as workout_id
        from public.workout_comments wc join public.workouts w on w.id = wc.workout_id
       where w.client_id in (select id from cl) and wc.author_id = w.client_id and wc.seen_at is null
         and wc.created_at >= coalesce((select trainer_since from public.profiles where id = w.client_id), '-infinity'::timestamptz)
       group by 1
    ),
    items as (
      select cl.id, cl.name, l.last,
        array_remove(array[
          case when r.n > 0 then jsonb_build_object('kind', 'reply', 'n', r.n, 'workout_id', r.workout_id) end,
          case when l.last is null and cl.created_at < now() - interval '7 days' then jsonb_build_object('kind', 'idle', 'days', null)
               when l.last <= d - 7 then jsonb_build_object('kind', 'idle', 'days', d - l.last) end,
          case when f.before_days >= 4 and coalesce(f.recent, 0) = 0 then jsonb_build_object('kind', 'food', 'days', 3) end,
          case when s.client_id is not null then jsonb_build_object('kind', 'stall', 'exercise', s.nm, 'kg', s.kg, 'weeks', 4) end,
          case when rc.client_id is not null then jsonb_build_object('kind', 'record', 'exercise', rc.nm, 'kg', rc.kg) end
        ], null) as list
        from cl
        left join last_w l on l.client_id = cl.id
        left join food f on f.client_id = cl.id
        left join stall s on s.client_id = cl.id
        left join rec rc on rc.client_id = cl.id
        left join reply r on r.client_id = cl.id
    )
    select jsonb_agg(jsonb_build_object('client', jsonb_build_object('id', id, 'name', name), 'last_workout', last, 'items', to_jsonb(list))
             order by (list[1] ->> 'kind') = 'reply' desc, (list[1] ->> 'kind') = 'idle' desc, name)
      from items where cardinality(list) > 0
  ), '[]'::jsonb);
end $$;
revoke execute on function public.trainer_attention() from public, anon;
grant execute on function public.trainer_attention() to authenticated;

-- komentáře jsou činnost v aplikaci (statistiky pro adminy)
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
  ) a(u, d) where u is not null;
$$;
revoke execute on function public._activity_days(date) from public, anon, authenticated;
