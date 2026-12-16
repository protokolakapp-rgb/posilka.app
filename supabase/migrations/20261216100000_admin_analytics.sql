-- Statistiky pro adminy (16. 12. 2026, rozhodnutí Nezmy): jen souhrnná čísla spočítaná z dat, která aplikace už má
-- kvůli své práci. Nic nového se nesbírá, žádné identifikátory se nevracejí, žádné cizí analytické služby.
-- „Aktivní den“ = den (Europe/Prague), kdy člověk v aplikaci něco zapsal: trénink, jídlo, vodu, vážení, míry,
-- příspěvek, komentář, reakci, zprávu, položku jídelníčku nebo přihlášku na lekci.
-- Registrace = účet v auth.users; profil = dokončené založení profilu (řádek v profiles).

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
  ) a(u, d) where u is not null;
$$;
revoke execute on function public._activity_days(date) from public, anon, authenticated;

create or replace function public.admin_analytics()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare
  d date := public._today();
  wk date := public._week_of(public._today());
  since date := public._week_of(public._today()) - 7 * 20;   -- 12 týdnů kohort + 8 týdnů návratnosti
begin
  perform public._require_admin();
  return (
    with _an_act as materialized (select * from public._activity_days(since)),
    _an_reg as materialized (
      select u.id as user_id, (u.created_at at time zone 'Europe/Prague')::date as reg,
             exists (select 1 from public.profiles p where p.id = u.id) as profile
        from auth.users u)
    select jsonb_build_object(

    -- aktivní uživatelé
    'dau', (select count(distinct user_id) from _an_act where day = d),
    'wau', (select count(distinct user_id) from _an_act where day > d - 7),
    'mau', (select count(distinct user_id) from _an_act where day > d - 30),
    'daily', (select jsonb_agg(jsonb_build_object('day', g::date, 'n', (select count(distinct a.user_id) from _an_act a where a.day = g::date)) order by g)
                from generate_series(d - 29, d, interval '1 day') g),
    -- registrace po týdnech (12 týdnů včetně tohoto)
    'signups', (select jsonb_agg(jsonb_build_object('week', w::date,
                  'n', (select count(*) from _an_reg r where public._week_of(r.reg) = w::date),
                  'profile', (select count(*) from _an_reg r where public._week_of(r.reg) = w::date and r.profile)) order by w)
                  from generate_series(wk - 77, wk, interval '7 days') w),
    -- cesta nováčka: registrace posledních 30 dní; 2. týden jen u těch, kdo jsou registrovaní aspoň 14 dní
    'funnel', (select jsonb_build_object(
        'registered', count(*),
        'profile', count(*) filter (where r.profile),
        'first_entry', count(*) filter (where exists (select 1 from _an_act a where a.user_id = r.user_id and a.day >= r.reg)),
        'week2_base', count(*) filter (where r.reg <= d - 14),
        'week2', count(*) filter (where r.reg <= d - 14 and exists (
                   select 1 from _an_act a where a.user_id = r.user_id and a.day between r.reg + 7 and r.reg + 13)))
      from _an_reg r where r.reg > d - 30),
    -- návratnost po týdnech registrace: podíl aktivních v týdnu 1, 2, 4 a 8 po registraci (jen týdny, které už skončily)
    'retention', (select jsonb_agg(c order by c ->> 'week' desc) from (
        select jsonb_build_object('week', w::date,
          'n', (select count(*) from _an_reg r where public._week_of(r.reg) = w::date and r.profile),
          'w', (select jsonb_object_agg(k, case when w::date + 7 * k + 6 >= d then null else
                    (select count(*) from _an_reg r where public._week_of(r.reg) = w::date and r.profile and exists (
                       select 1 from _an_act a where a.user_id = r.user_id and a.day between w::date + 7 * k and w::date + 7 * k + 6)) end)
                  from unnest(array[1, 2, 4, 8]) k)) as c
          from generate_series(wk - 77, wk - 7, interval '7 days') w) t),
    -- co lidé používají (posledních 30 dní, různí lidé)
    'features', jsonb_build_object(
      'strength', (select count(distinct created_by) from public.workouts where kind = 'strength' and created_at > now() - interval '30 days'),
      'sport', (select count(distinct created_by) from public.workouts where kind = 'sport' and created_at > now() - interval '30 days'),
      'food', (select count(distinct client_id) from public.food_entries where created_at > now() - interval '30 days'),
      'water', (select count(distinct client_id) from public.water_entries where created_at > now() - interval '30 days'),
      'body', (select count(distinct u) from (select client_id u from public.measurements where created_at > now() - interval '30 days'
                                               union select client_id from public.body_measures where created_at > now() - interval '30 days') x),
      'community', (select count(distinct u) from (select author_id u from public.posts where created_at > now() - interval '30 days'
                                                   union select author_id from public.post_comments where created_at > now() - interval '30 days'
                                                   union select user_id from public.post_reactions where created_at > now() - interval '30 days') x),
      'messages', (select count(distinct sender_id) from public.dm_messages where created_at > now() - interval '30 days'),
      'groups', (select count(distinct user_id) from public.group_members),
      'mealplan', (select count(distinct owner_id) from public.meal_plan_items where created_at > now() - interval '30 days'),
      'templates', (select count(distinct owner_id) from public.workout_templates),
      'classes', (select count(distinct user_id) from public.class_bookings where created_at > now() - interval '30 days')),
    -- kdo si co vypnul (Nastavení → Části aplikace)
    'modules_off', (select coalesce(jsonb_object_agg(m, n), '{}'::jsonb) from (
        select m, count(*) n from public.profiles, unnest(modules_off) m group by m) t),
    'profiles', (select count(*) from public.profiles),
    -- účty posiloven (bez testovacích)
    'gyms', jsonb_build_object(
      'verified', (select count(*) from public.gym_profiles where verified_at is not null and not test),
      'test', (select count(*) from public.gym_profiles where test),
      'members', (select count(*) from public.gym_members m join public.gym_profiles p on p.gym_id = m.gym_id and not p.test where m.status = 'active'),
      'checkins_30', (select count(*) from public.gym_checkins c join public.gym_profiles p on p.gym_id = c.gym_id and not p.test where c.at > now() - interval '30 days'),
      'bookings_30', (select count(*) from public.class_bookings b join public.class_sessions s on s.id = b.session_id
                        join public.gym_profiles p on p.gym_id = s.gym_id and not p.test
                       where b.status = 'booked' and s.starts_at > now() - interval '30 days'),
      'occupancy_30', (select round(100.0 * sum(booked) / nullif(sum(cap), 0)) from (
                         select (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked') booked, s.capacity cap
                           from public.class_sessions s join public.gym_profiles p on p.gym_id = s.gym_id and not p.test
                          where s.cancelled_at is null and s.starts_at between now() - interval '30 days' and now()) t))
    ));
end $$;

revoke execute on function public.admin_analytics() from public, anon;
grant execute on function public.admin_analytics() to authenticated;
