-- Statistiky posilovny (16. 12. 2026, `docs/ucty-posiloven.md`): souhrnná čísla pro tým ověřené posilovny
-- z dat, která posilovna už má (vstupy, členství, permanentky, rezervace lekcí, výzvy). Žádná jména členů,
-- nic nového se neukládá. Majitel a správce vidí všechno, trenér posilovny návštěvnost, členy a jen svoje lekce
-- (permanentky ne – ty nespravuje). Zatím zdarma pro všechny ověřené posilovny (`gym_profiles.plan` čeká na Pro).

create or replace function public.gym_stats(p_gym uuid, p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  mgr boolean := public._gym_manager(p_gym, me);
  d date := public._today();
  n int := case when p_days in (7, 30, 90) then p_days else 30 end;
  since date := d - (n - 1);
  t0 timestamptz := (since::timestamp at time zone 'Europe/Prague');
  p0 timestamptz := ((since - n)::timestamp at time zone 'Europe/Prague');
begin
  if not public._gym_verified(p_gym) then raise exception 'Statistiky má jen ověřená posilovna.'; end if;
  return (
    with v as materialized (
      select c.user_id, c.pass_id, (c.at at time zone 'Europe/Prague') as lt
        from public.gym_checkins c where c.gym_id = p_gym and c.at >= p0
    ),
    cur as (select * from v where lt >= since::timestamp),
    mem as materialized (select * from public.gym_members where gym_id = p_gym),
    act as (
      select m.user_id, (select count(*) from v where v.user_id = m.user_id and v.lt >= (d - 29)::timestamp) as visits
        from mem m where m.status = 'active'
    ),
    ses as materialized (
      select s.id, s.class_id, s.title, s.trainer_id, s.capacity, s.cancelled_at,
             (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked') as booked,
             (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'waitlist') as waitlist
        from public.class_sessions s
       where s.gym_id = p_gym and s.starts_at >= t0 and s.starts_at < now()
         and (mgr or s.trainer_id = me)
    )
    select jsonb_build_object(
      'days', n,
      'since', since,
      'gym', (select g.name from public.gyms g where g.id = p_gym),
      'role', public._gym_role(p_gym, me),
      'visits', jsonb_build_object(
        'total', (select count(*) from cur),
        'prev', (select count(*) from v where lt < since::timestamp),
        'people', (select count(distinct user_id) from cur),
        'daily', (select jsonb_agg(jsonb_build_object('day', g::date, 'n',
                      (select count(*) from cur where cur.lt::date = g::date)) order by g)
                    from generate_series(since, d, interval '1 day') g),
        -- kdy je plno: den v týdnu (1 = pondělí) × hodina, jen nenulové buňky
        'heat', coalesce((select jsonb_agg(jsonb_build_object('wd', wd, 'h', h, 'n', c) order by wd, h) from (
                    select extract(isodow from lt)::int wd, extract(hour from lt)::int h, count(*) c
                      from cur group by 1, 2) x), '[]'::jsonb),
        'by_hour', (select jsonb_agg((select count(*) from cur where extract(hour from lt) = h) order by h)
                      from generate_series(0, 23) h),
        'by_weekday', (select jsonb_agg((select count(*) from cur where extract(isodow from lt) = w) order by w)
                         from generate_series(1, 7) w)
      ),
      'members', jsonb_build_object(
        'active', (select count(*) from act),
        'pending', (select count(*) from mem where status = 'pending'),
        'joined', (select count(*) from mem where joined_at >= t0),
        'ended', (select count(*) from mem where status = 'ended' and ended_at >= t0),
        -- jak často chodí aktivní členové (vstupy za posledních 30 dní)
        'freq', jsonb_build_object(
          'none', (select count(*) from act where visits = 0),
          'low', (select count(*) from act where visits between 1 and 3),
          'mid', (select count(*) from act where visits between 4 and 7),
          'high', (select count(*) from act where visits >= 8)),
        'weeks', (select jsonb_agg(jsonb_build_object('week', w,
                    'joined', (select count(*) from mem where (joined_at at time zone 'Europe/Prague')::date between w and w + 6),
                    'ended', (select count(*) from mem where status = 'ended' and (ended_at at time zone 'Europe/Prague')::date between w and w + 6))
                    order by w)
                    from (select g::date as w from generate_series(public._week_of(d) - 77, public._week_of(d), interval '7 days') g) ww)
      ),
      'passes', case when mgr then jsonb_build_object(
        'active_time', (select count(*) from public.gym_passes where gym_id = p_gym and cancelled_at is null and kind = 'time'
                          and valid_from <= d and valid_until >= d),
        'active_entries', (select count(*) from public.gym_passes where gym_id = p_gym and cancelled_at is null and kind = 'entries'
                             and valid_from <= d and entries_left > 0 and (valid_until is null or valid_until >= d)),
        'expiring', (select count(*) from public.gym_passes where gym_id = p_gym and cancelled_at is null
                       and ((kind = 'time' and valid_until between d and d + 14)
                         or (kind = 'entries' and entries_left between 1 and 2 and (valid_until is null or valid_until >= d)))),
        'sold', (select count(*) from public.gym_passes where gym_id = p_gym and cancelled_at is null and created_at >= t0),
        'no_pass', (select count(*) from act a where not exists (
                       select 1 from public.gym_passes ps where ps.gym_id = p_gym and ps.user_id = a.user_id and ps.cancelled_at is null
                          and ps.valid_from <= d and ((ps.kind = 'time' and ps.valid_until >= d)
                            or (ps.kind = 'entries' and ps.entries_left > 0 and (ps.valid_until is null or ps.valid_until >= d))))),
        'visits_with_pass', (select count(*) from cur where pass_id is not null)
      ) end,
      'classes', jsonb_build_object(
        'held', (select count(*) from ses where cancelled_at is null),
        'cancelled', (select count(*) from ses where cancelled_at is not null),
        'booked', (select coalesce(sum(booked), 0) from ses where cancelled_at is null),
        'occupancy', (select round(100.0 * sum(booked) / nullif(sum(capacity), 0)) from ses where cancelled_at is null),
        'full', (select count(*) from ses where cancelled_at is null and booked >= capacity),
        'waitlist', (select coalesce(sum(waitlist), 0) from ses where cancelled_at is null),
        'list', coalesce((select jsonb_agg(x order by (x ->> 'occupancy')::numeric desc nulls last, x ->> 'title') from (
            select jsonb_build_object('class_id', s.class_id, 'title', max(s.title),
                     'trainer', (select p.name from public.profiles p where p.id = (array_agg(s.trainer_id order by s.id))[1]),
                     'held', count(*), 'booked', sum(s.booked),
                     'occupancy', round(100.0 * sum(s.booked) / nullif(sum(s.capacity), 0)),
                     'full', count(*) filter (where s.booked >= s.capacity), 'waitlist', sum(s.waitlist)) as x
              from ses s where s.cancelled_at is null group by s.class_id) t), '[]'::jsonb)
      ),
      'challenges', (select jsonb_build_object(
          'count', count(*),
          'people', (select count(distinct m.user_id) from public.gym_challenge_members m
                       join public.gym_challenges c2 on c2.id = m.challenge_id
                      where c2.gym_id = p_gym and c2.cancelled_at is null and c2.ends_on >= since and c2.starts_on <= d),
          'completed', (select count(*) from public.gym_challenge_members m
                          join public.gym_challenges c2 on c2.id = m.challenge_id
                         where c2.gym_id = p_gym and c2.cancelled_at is null and c2.ends_on >= since and c2.starts_on <= d
                           and m.completed_at is not null))
        from public.gym_challenges c where c.gym_id = p_gym and c.cancelled_at is null and c.ends_on >= since and c.starts_on <= d)
    )
  );
end $$;
revoke execute on function public.gym_stats(uuid, int) from public, anon;
grant execute on function public.gym_stats(uuid, int) to authenticated;
