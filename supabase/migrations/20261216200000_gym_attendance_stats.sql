-- Docházka ve statistikách posilovny (16. 12. 2026): kolik přihlášených přišlo, neomluvené absence a nezapsaná docházka
-- za období, celkem i po lekcích. Jen souhrnná čísla bez jmen; trenér posilovny vidí jen svoje lekce (jako `gym_stats`).

create or replace function public.gym_attendance_stats(p_gym uuid, p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  mgr boolean := public._gym_manager(p_gym, me);
  n int := case when p_days in (7, 30, 90) then p_days else 30 end;
  t0 timestamptz := ((public._today() - (n - 1))::timestamp at time zone 'Europe/Prague');
begin
  if not public._gym_verified(p_gym) then raise exception 'Statistiky má jen ověřená posilovna.'; end if;
  return (
    with b as materialized (
      select s.class_id, s.title, b.attended
        from public.class_sessions s join public.class_bookings b on b.session_id = s.id and b.status = 'booked'
       where s.gym_id = p_gym and s.cancelled_at is null and s.starts_at >= t0
         and s.starts_at + make_interval(mins => s.duration_min) <= now()
         and (mgr or s.trainer_id = me)
    )
    select jsonb_build_object(
      'came', (select count(*) from b where attended),
      'noshow', (select count(*) from b where attended = false),
      'unmarked', (select count(*) from b where attended is null),
      'rate', (select round(100.0 * count(*) filter (where attended) / nullif(count(*) filter (where attended is not null), 0)) from b),
      'rule', (select noshow_limit from public.gym_profiles where gym_id = p_gym),
      'can_edit', mgr,
      'list', coalesce((select jsonb_agg(x order by (x ->> 'noshow')::int desc, x ->> 'title') from (
          select jsonb_build_object('class_id', class_id, 'title', max(title),
                   'came', count(*) filter (where attended), 'noshow', count(*) filter (where attended = false),
                   'unmarked', count(*) filter (where attended is null)) as x
            from b group by class_id) t), '[]'::jsonb))
  );
end $$;
revoke execute on function public.gym_attendance_stats(uuid, int) from public, anon;
grant execute on function public.gym_attendance_stats(uuid, int) to authenticated;
