-- Rostoucí postava (rozhodnutí Nezmy 9.–10. 12. 2026): tělo podle skutečného tréninku (5 stupňů, nikdy neubude),
-- forma podle tréninků za posledních 14 dní (při neaktivitě opadne). Nikdy podle váhy.
-- Stupeň = vyšší z: tréninky celkem 15 / 50 / 120 / 250, nebo zvednuto celkem 15 / 75 / 250 / 600 t (prahy i v lib/avatar.ts).

create or replace function public._avatar_body(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with w as (
    select count(*)::int as n,
           count(*) filter (where date > public._today() - 14)::int as recent
      from public.workouts where client_id = p_user),
  t as (
    select coalesce(sum(coalesce((e->>'sets')::numeric, 0) * coalesce((e->>'reps')::numeric, 0) * coalesce((e->>'weight')::numeric, 0)), 0) as kg
      from public.workouts x, jsonb_array_elements(x.exercises) e
     where x.client_id = p_user and coalesce(trim(e->>'name'), '') <> '')
  select jsonb_build_object(
    'stage', greatest(
       case when w.n >= 250 then 5 when w.n >= 120 then 4 when w.n >= 50 then 3 when w.n >= 15 then 2 else 1 end,
       case when t.kg >= 600000 then 5 when t.kg >= 250000 then 4 when t.kg >= 75000 then 3 when t.kg >= 15000 then 2 else 1 end),
    'form', case when w.n = 0 then 'normal' when w.recent >= 5 then 'fire' when w.recent >= 1 then 'normal' else 'rest' end,
    'workouts', w.n, 'tonnage', round(t.kg)::bigint, 'recent', w.recent)
  from w, t;
$$;

-- Peněženka: navíc tělo postavy
create or replace function public._wallet(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with x as (select coalesce(sum(xp), 0)::int as xp from public.xp_events(p_user)),
       s as (select coalesce(sum(price), 0)::int as spent from public.cosmetics_owned where user_id = p_user)
  select jsonb_build_object(
    'xp', x.xp, 'earned', x.xp / 10, 'spent', s.spent, 'iron', x.xp / 10 - s.spent, 'level', public._level_of(x.xp),
    'owned', coalesce((select jsonb_agg(key) from public.cosmetics_owned where user_id = p_user), '[]'::jsonb),
    'skills', coalesce((select jsonb_agg(node) from public.skills_owned where user_id = p_user), '[]'::jsonb),
    'look', (select avatar_look from public.profiles where id = p_user),
    'body', public._avatar_body(p_user))
  from x, s;
$$;

-- Vzhled ostatních: + stupeň a forma (jen když smím vidět jejich úroveň – stejné soukromí jako XP)
drop function if exists public.avatar_looks(uuid[]);
create function public.avatar_looks(p_ids uuid[])
returns table (id uuid, look jsonb, stage int, form text)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  return query
    select p.id, p.avatar_look, (b ->> 'stage')::int, b ->> 'form'
      from public.profiles p
      left join lateral (select public._avatar_body(p.id) as b
                          where p.id = me or public._can_see(me, p.id, 'level')) v on true
     where p.id = any (p_ids[1:200]) and p.avatar_look is not null
       and (p.id = me or (public._social_ready(p.id) and not public._blocked(me, p.id)));
end $$;

revoke execute on function public._avatar_body(uuid) from public, anon, authenticated;
revoke execute on function public.avatar_looks(uuid[]) from public, anon;
grant execute on function public.avatar_looks(uuid[]) to authenticated;
