-- Mapa posiloven (nové APK s MapLibre): všechny aktivní posilovny s polohou najednou, v kompaktním tvaru
-- [id, název, obec, lat, lon, moje?, cvičí tu přítel?] – asi 50 kB pro celou ČR, aplikace si je drží v paměti.
create or replace function public.gyms_map()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  home uuid := (select home_gym from public.profiles where id = me);
  fr uuid[];
begin
  select coalesce(array_agg(distinct f.home_gym), '{}') into fr
    from public.profiles f
   where f.home_gym is not null and f.id <> me
     and public._relation(me, f.id) = 'friend' and public._can_see(me, f.id, 'gym')
     and public._social_ready(f.id) and not public._blocked(me, f.id);
  return coalesce((
    select jsonb_agg(jsonb_build_array(g.id, g.name, coalesce(g.city, g.area), round(g.lat::numeric, 5), round(g.lon::numeric, 5),
                                       g.id = home, g.id = any (fr)) order by g.name)
      from public.gyms g
     where g.status = 'active' and g.lat is not null and g.lon is not null), '[]'::jsonb);
end $$;
revoke execute on function public.gyms_map() from public, anon;
grant execute on function public.gyms_map() to authenticated;
