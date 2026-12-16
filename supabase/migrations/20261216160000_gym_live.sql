-- Živá obsazenost posilovny (16. 12. 2026, `docs/ucty-posiloven.md`): v detailu ověřené posilovny „Teď v posilovně“.
--  * teď = lidé, kteří přišli za posledních 90 minut (vstupy přes QR nebo ručně), zaokrouhleno na 5, pod 3 jen „skoro prázdno“
--    – z malých čísel by šlo poznat, kdo konkrétně přišel;
--  * obvykle = průměr stejného dne v týdnu za posledních 8 týdnů po hodinách (stejné 90minutové okno);
--  * ukazuje se jen posilovně, která vstupy opravdu zapisuje (aspoň 20 za 4 týdny), a majitel ji může skrýt (`show_live`).

alter table public.gym_profiles add column if not exists show_live boolean not null default true;

create or replace function public.gym_live(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  staff boolean := public._gym_role(p_gym, me) is not null;
  shown boolean;
  d date := public._today();
  lt timestamp := now() at time zone 'Europe/Prague';
  wd int := extract(isodow from lt)::int;
  cur numeric := extract(hour from lt) + extract(minute from lt) / 60.0;
  n_now int;
  recent int;
  typ jsonb;
  t_now numeric;
  peak numeric;
  lvl text;
  quieter int;
begin
  if not public.module_on('clubs', me) or not public._gym_verified(p_gym) then return null; end if;
  select coalesce(show_live, true) into shown from public.gym_profiles where gym_id = p_gym;
  if not coalesce(shown, false) and not staff then return null; end if;
  select count(*) into recent from public.gym_checkins where gym_id = p_gym and at > now() - interval '28 days';
  if recent < 20 then
    return case when staff then jsonb_build_object('enough', false, 'show', shown, 'staff', true, 'can_edit', public._gym_manager(p_gym, me), 'recent', recent) end;
  end if;
  select count(distinct user_id) into n_now from public.gym_checkins where gym_id = p_gym and at > now() - interval '90 minutes';
  -- obvyklý počet lidí v posilovně v hodinu h (vstupy v okně 90 min před h), průměr 8 stejných dní v týdnu
  with days as (select d - 7 * k as day from generate_series(1, 8) k),
  hrs as (select h from generate_series(5, 23) h),
  vis as (select (c.at at time zone 'Europe/Prague') as t from public.gym_checkins c
           where c.gym_id = p_gym and c.at >= ((d - 56)::timestamp at time zone 'Europe/Prague') and c.at < (d::timestamp at time zone 'Europe/Prague'))
  select jsonb_agg(jsonb_build_object('h', h, 'n', round(x.n, 1)) order by h) into typ from (
    select hrs.h, (select count(*) from vis join days on vis.t::date = days.day
                    where vis.t >= days.day + make_interval(mins => hrs.h * 60 - 90) and vis.t < days.day + make_interval(hours => hrs.h)) / 8.0 as n
      from hrs) x;
  -- obvyklý stav teď (nejbližší celá hodina) a špička dne
  select coalesce(max((e ->> 'n')::numeric), 0) into peak from jsonb_array_elements(typ) e;
  select coalesce((select (e ->> 'n')::numeric from jsonb_array_elements(typ) e where (e ->> 'h')::int = round(cur)::int), 0) into t_now;
  lvl := case
    when n_now < 3 and peak < 6 then 'quiet'
    when peak = 0 then case when n_now >= 10 then 'busy' when n_now >= 3 then 'normal' else 'quiet' end
    when n_now >= 0.75 * peak then 'busy'
    when n_now <= 0.35 * peak then 'quiet'
    else 'normal' end;
  if lvl <> 'quiet' then
    select min((e ->> 'h')::int) into quieter from jsonb_array_elements(typ) e
     where (e ->> 'h')::int > round(cur)::int and (e ->> 'h')::int <= 22 and (e ->> 'n')::numeric <= greatest(n_now, t_now) * 0.6;
  end if;
  return jsonb_build_object(
    'enough', true, 'show', shown, 'staff', staff, 'can_edit', staff and public._gym_manager(p_gym, me), 'weekday', wd,
    'now', case when n_now < 3 then null else greatest(5, round(n_now / 5.0) * 5)::int end,
    'level', lvl,
    'usual', case when t_now < 3 then null else greatest(5, round(t_now / 5.0) * 5)::int end,
    'quieter_at', quieter,
    'hours', typ,
    'hour', round(cur)::int);
end $$;
revoke execute on function public.gym_live(uuid) from public, anon;
grant execute on function public.gym_live(uuid) to authenticated;

create or replace function public.gym_live_set(p_gym uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Tohle nastavuje majitel nebo správce posilovny.'; end if;
  update public.gym_profiles set show_live = coalesce(p_on, true) where gym_id = p_gym;
  if not found then raise exception 'Posilovna nemá účet.'; end if;
end $$;
revoke execute on function public.gym_live_set(uuid, boolean) from public, anon;
grant execute on function public.gym_live_set(uuid, boolean) to authenticated;
