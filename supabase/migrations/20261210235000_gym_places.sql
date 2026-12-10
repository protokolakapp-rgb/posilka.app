-- Posilovny: obec i tam, kde ji OpenStreetMap nemá v adrese (asi 2/3 posiloven), a spolehlivější import.
-- 1) Import stahuje i města a obce ČR (place = city / town / village); posilovně bez města se dopočítá obec (`area`):
--    nejbližší podle vzdálenosti dělené „dosahem“ obce (√počet obyvatel), takže okraj Prahy je Praha, ne sousední vesnice.
--    Hledání i zobrazení používá město z adresy, jinak dopočítanou obec.
-- 2) Veřejný Overpass bývá přetížený (502) nebo vrátí chybovou stránku s kódem 200 – každých 10 minut `gyms_osm_tick()`:
--    zpracuje hotovou odpověď a když posledních 30 dní nebyl úplný import, zkusí to znovu (nejdřív za hodinu,
--    střídá dva servery, nejvýš 12 pokusů za 2 dny). Odpověď s chybou nebo useknutá (remark) se nepoužije.

create table if not exists public.gym_places (
  osm_id     bigint primary key,
  name       text not null,
  kind       text not null check (kind in ('city', 'town', 'village')),
  population int,
  lat        double precision not null,
  lon        double precision not null
);
create index if not exists gym_places_latlon_idx on public.gym_places (lat, lon);
alter table public.gym_places enable row level security;
revoke all on public.gym_places from anon, authenticated;

alter table public.gyms add column if not exists area text check (area is null or char_length(area) <= 60);
alter table public.gym_imports add column if not exists places int;
alter table public.gym_imports add column if not exists endpoint text;

-- hledání i podle dopočítané obce
create or replace function public._gyms_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.search := public._gym_norm(concat_ws(' ', new.name, coalesce(new.city, new.area), new.street));
  return new;
end $$;

create or replace function public._gym_dist_km(a_lat float8, a_lon float8, b_lat float8, b_lon float8)
returns float8 language sql immutable as $$
  select 111.32 * sqrt(power(b_lat - a_lat, 2) + power((b_lon - a_lon) * cos(radians((a_lat + b_lat) / 2)), 2));
$$;

-- dosah obce v km (Praha ~14, Brno ~7,6, městečko ~1,2, vesnice 1)
create or replace function public._gym_place_reach(p public.gym_places)
returns float8 language sql immutable as $$
  select greatest(1.0, 0.012 * sqrt(coalesce(p.population, case p.kind when 'city' then 50000 when 'town' then 5000 else 300 end)));
$$;

-- dopočítat obec posilovnám bez města (jen do 15 km od nějaké obce)
create or replace function public._gyms_fill_area()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.gyms g set area = (
    select p.name from public.gym_places p
     where p.lat between g.lat - 0.15 and g.lat + 0.15 and p.lon between g.lon - 0.22 and g.lon + 0.22
       and public._gym_dist_km(g.lat, g.lon, p.lat, p.lon) <= 15
     order by public._gym_dist_km(g.lat, g.lon, p.lat, p.lon) / public._gym_place_reach(p) limit 1)
   where g.city is null and g.lat is not null and g.lon is not null;
  get diagnostics n = row_count;
  return n;
end $$;

-- zobrazovat město z adresy, jinak dopočítanou obec
create or replace function public._gym_row(p_me uuid, g public.gyms)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area), 'street', g.street, 'lat', g.lat, 'lon', g.lon,
    'source', g.source, 'status', g.status,
    'rating', (select round(avg(stars)::numeric, 1) from public.gym_ratings r where r.gym_id = g.id),
    'ratings', (select count(*) from public.gym_ratings r where r.gym_id = g.id),
    'friends', (select count(*) from public._gym_friends(p_me, g.id)),
    'home', exists (select 1 from public.profiles where id = p_me and home_gym = g.id));
$$;

create or replace function public.person_gym(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  g public.gyms;
begin
  if p_user <> me and (not public._can_see(me, p_user, 'gym') or public._blocked(me, p_user) or not public._social_ready(p_user)) then
    return null;
  end if;
  select g2.* into g from public.gyms g2 join public.profiles p on p.home_gym = g2.id where p.id = p_user and g2.status = 'active';
  if not found then return null; end if;
  return jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area));
end $$;

-- ---------- import ----------
drop function if exists public.gyms_osm_request();
create or replace function public.gyms_osm_request(p_endpoint text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  rid bigint;
  ep text := coalesce(p_endpoint, 'https://overpass-api.de/api/interpreter');
  q text := '[out:json][timeout:180];area["ISO3166-1"="CZ"][admin_level=2]->.cz;('
         || 'nwr["leisure"="fitness_centre"](area.cz);'
         || 'nwr["leisure"="sports_centre"]["sport"~"fitness|weightlifting|crossfit|bodybuilding|powerlifting"](area.cz);'
         || 'node["place"~"^(city|town|village)$"](area.cz););'
         || 'out center tags;';
begin
  if ep not in ('https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter') then
    raise exception 'Neznámý server.';
  end if;
  select net.http_get(url := ep, params := jsonb_build_object('data', q),
                      headers := '{"User-Agent": "Posilka (posilka.app) gym list import, monthly"}'::jsonb,
                      timeout_milliseconds := 240000) into rid;
  insert into public.gym_imports (request_id, endpoint) values (rid, ep);
  return rid;
end $$;

create or replace function public.gyms_osm_ingest()
returns int language plpgsql security definer set search_path = public as $$
declare
  imp public.gym_imports;
  resp record;
  doc jsonb;
  els jsonb;
  n int := 0;
  np int := 0;
begin
  select * into imp from public.gym_imports where done_at is null and requested_at > now() - interval '5 hours'
   order by requested_at desc limit 1;
  if not found then
    -- nevyřízené staré požadavky uzavřít (odpověď už pg_net smazal)
    update public.gym_imports set done_at = now(), error = 'Bez odpovědi' where done_at is null;
    return 0;
  end if;
  select status_code, content, timed_out, error_msg into resp from net._http_response where id = imp.request_id;
  if not found then return 0; end if;                       -- ještě nedoběhlo
  if resp.status_code is distinct from 200 or coalesce(resp.timed_out, false) then
    update public.gym_imports set done_at = now(), error = coalesce(resp.error_msg, 'HTTP ' || coalesce(resp.status_code::text, '?')) where id = imp.id;
    return 0;
  end if;
  begin
    doc := resp.content::jsonb;
  exception when others then
    update public.gym_imports set done_at = now(), error = 'Neplatná odpověď' where id = imp.id;
    return 0;
  end;
  -- Overpass při vypršení vrátí jen část dat a „remark“ s chybou – takovou odpověď nepoužít
  if doc ? 'remark' and doc ->> 'remark' ~* '(error|timed out|out of memory)' then
    update public.gym_imports set done_at = now(), error = left(doc ->> 'remark', 200) where id = imp.id;
    return 0;
  end if;
  els := coalesce(doc -> 'elements', '[]'::jsonb);

  -- obce
  with e as (
    select (x ->> 'id')::bigint oid, x -> 'tags' tg, (x ->> 'lat')::float8 lat, (x ->> 'lon')::float8 lon
      from jsonb_array_elements(els) x
     where x ->> 'type' = 'node' and x -> 'tags' ->> 'place' in ('city', 'town', 'village') and x ? 'lat'
  ), up as (
    insert into public.gym_places (osm_id, name, kind, population, lat, lon)
    select oid, left(tg ->> 'name', 60), tg ->> 'place',
           case when tg ->> 'population' ~ '^[0-9]{1,8}$' then (tg ->> 'population')::int end, lat, lon
      from e where nullif(trim(tg ->> 'name'), '') is not null
    on conflict (osm_id) do update set name = excluded.name, kind = excluded.kind, population = excluded.population, lat = excluded.lat, lon = excluded.lon
    returning 1
  )
  select count(*) into np from up;

  -- posilovny
  with e as (
    select x ->> 'type' t, (x ->> 'id')::bigint oid, x -> 'tags' tg,
           coalesce((x ->> 'lat')::float8, (x -> 'center' ->> 'lat')::float8) lat,
           coalesce((x ->> 'lon')::float8, (x -> 'center' ->> 'lon')::float8) lon
      from jsonb_array_elements(els) x
     where x -> 'tags' ->> 'leisure' in ('fitness_centre', 'sports_centre')
  ), clean as (
    select t, oid, lat, lon,
           left(nullif(trim(coalesce(tg ->> 'name', tg ->> 'brand')), ''), 80) nm,
           left(nullif(trim(coalesce(tg ->> 'addr:city', tg ->> 'addr:place', tg ->> 'addr:suburb')), ''), 60) city,
           left(nullif(trim(concat_ws(' ', coalesce(tg ->> 'addr:street', tg ->> 'addr:place'),
                  coalesce(tg ->> 'addr:housenumber', tg ->> 'addr:conscriptionnumber'))), ''), 80) street,
           case when coalesce(tg ->> 'website', tg ->> 'contact:website') ~ '^https?://'
                then left(coalesce(tg ->> 'website', tg ->> 'contact:website'), 300) end web,
           left(tg ->> 'opening_hours', 200) oh
      from e where t in ('node', 'way', 'relation') and lat is not null and lon is not null
  ), up as (
    insert into public.gyms (source, osm_type, osm_id, name, city, street, lat, lon, website, opening_hours, status)
    select 'osm', t, oid, nm, city, street, lat, lon, web, oh, 'active' from clean where char_length(nm) >= 2
    on conflict (osm_type, osm_id) do update
      set name = excluded.name, city = excluded.city, street = excluded.street, lat = excluded.lat, lon = excluded.lon,
          website = excluded.website, opening_hours = excluded.opening_hours, status = 'active'
    returning 1
  )
  select count(*) into n from up;

  if n >= 100 then
    update public.gyms set status = 'gone'
     where source = 'osm' and status = 'active' and updated_at < now();
  end if;
  perform public._gyms_fill_area();
  update public.gym_imports set done_at = now(), found = n, places = np where id = imp.id;
  return n;
end $$;

-- Každých 10 minut: zpracovat odpověď; když není čerstvý úplný import, zkusit znovu (s odstupem, střídat servery)
create or replace function public.gyms_osm_tick()
returns text language plpgsql security definer set search_path = public as $$
declare
  n int;
  attempts int;
begin
  n := public.gyms_osm_ingest();
  if exists (select 1 from public.gym_imports gi where gi.found >= 100 and gi.places >= 1000 and gi.done_at > now() - interval '30 days') then
    return 'ok';
  end if;
  if exists (select 1 from public.gym_imports where requested_at > now() - interval '1 hour') then
    return 'waiting';
  end if;
  select count(*) into attempts from public.gym_imports where requested_at > now() - interval '2 days';
  if attempts >= 12 then return 'gave up for now'; end if;
  perform public.gyms_osm_request(case when attempts % 2 = 0 then 'https://overpass-api.de/api/interpreter'
                                       else 'https://overpass.private.coffee/api/interpreter' end);
  return 'requested';
end $$;

revoke execute on function public._gyms_fill_area(), public.gyms_osm_tick(), public.gyms_osm_request(text),
  public._gym_dist_km(float8, float8, float8, float8), public._gym_place_reach(public.gym_places) from public, anon, authenticated;

-- plán: jen tick (měsíční obnovu obstará podmínka „30 dní“)
do $$
begin
  begin perform cron.unschedule('posilka-gyms-osm'); exception when others then null; end;
  begin perform cron.unschedule('posilka-gyms-ingest'); exception when others then null; end;
  perform cron.schedule('posilka-gyms', '*/10 * * * *', 'select public.gyms_osm_tick()');
exception when others then
  raise notice 'pg_cron není k dispozici – posilovny z OSM se nenačtou (%).', sqlerrm;
end $$;

-- obce zatím nejsou → hned stáhnout (když server nestačí, tick to za hodinu zopakuje)
do $$
begin
  perform public.gyms_osm_request();
exception when others then
  raise notice 'pg_net není k dispozici – stažení posiloven se nespustilo (%).', sqlerrm;
end $$;
