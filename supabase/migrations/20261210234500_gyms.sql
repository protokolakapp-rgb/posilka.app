-- Posilovny (modul `social`): seznam z OpenStreetMap + doplnění od lidí (schvaluje admin), hledání, detail,
-- moje posilovna na profilu (soukromí `gym`, výchozí přátelé), kdo z přátel tam cvičí, hodnocení hvězdičkami,
-- vybavení (potvrzují lidé), inzerát „Hledám parťáka“ v konkrétní posilovně.
-- Import z OSM: pg_net stáhne z Overpass API posilovny v ČR (gyms_osm_request), pg_cron odpověď zpracuje (gyms_osm_ingest),
-- obnova jednou měsíčně. Údaje z OSM: © přispěvatelé OpenStreetMap (ODbL) – aplikace to u seznamu uvádí.
-- Mapa se špendlíky přijde s novým APK (MapLibre); tady jsou jen data a funkce.

-- ---------- tabulky ----------
create table if not exists public.gyms (
  id            uuid primary key default gen_random_uuid(),
  source        text not null check (source in ('osm', 'user')),
  osm_type      text check (osm_type in ('node', 'way', 'relation')),
  osm_id        bigint,
  name          text not null check (char_length(name) between 2 and 80),
  city          text check (city is null or char_length(city) <= 60),
  street        text check (street is null or char_length(street) <= 80),
  lat           double precision check (lat is null or lat between -90 and 90),
  lon           double precision check (lon is null or lon between -180 and 180),
  website       text check (website is null or website ~ '^https?://'),
  opening_hours text check (opening_hours is null or char_length(opening_hours) <= 200),
  -- active = v seznamu; pending = navržená, čeká na admina; rejected = zamítnutá; gone = zmizela z OSM
  status        text not null default 'active' check (status in ('active', 'pending', 'rejected', 'gone')),
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- normalizovaný text pro hledání (bez diakritiky, malá písmena)
  search        text not null default '',
  unique (osm_type, osm_id)
);
create index if not exists gyms_status_idx on public.gyms (status);
create index if not exists gyms_created_by_fk_idx on public.gyms (created_by);

create table if not exists public.gym_ratings (
  gym_id     uuid not null references public.gyms (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  stars      int not null check (stars between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (gym_id, user_id)
);
create index if not exists gym_ratings_user_id_fk_idx on public.gym_ratings (user_id);

create table if not exists public.gym_equipment (
  gym_id     uuid not null references public.gyms (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  item       text not null check (item in ('rack', 'platform', 'heavy_db', 'machines', 'cables', 'cardio', 'functional',
                                           'showers', 'sauna', 'parking', 'nonstop', 'women')),
  created_at timestamptz not null default now(),
  primary key (gym_id, user_id, item)
);
create index if not exists gym_equipment_user_id_fk_idx on public.gym_equipment (user_id);

create table if not exists public.gym_imports (
  id          bigserial primary key,
  request_id  bigint,
  requested_at timestamptz not null default now(),
  done_at     timestamptz,
  found       int,
  error       text
);

alter table public.gyms enable row level security;
alter table public.gym_ratings enable row level security;
alter table public.gym_equipment enable row level security;
alter table public.gym_imports enable row level security;
revoke all on public.gyms, public.gym_ratings, public.gym_equipment, public.gym_imports from anon, authenticated;

-- moje posilovna (soukromí jako ostatní položky profilu, výchozí přátelé)
alter table public.profiles add column if not exists home_gym uuid references public.gyms (id) on delete set null;
create index if not exists profiles_home_gym_fk_idx on public.profiles (home_gym);
alter table public.profiles alter column privacy
  set default '{"level": "public", "badges": "friends", "workouts": "friends", "weight": "me", "gym": "friends"}'::jsonb;
update public.profiles set privacy = privacy || '{"gym": "friends"}'::jsonb where not privacy ? 'gym';

-- inzerát parťáka může být v konkrétní posilovně
alter table public.partner_ads add column if not exists gym_id uuid references public.gyms (id) on delete set null;
create index if not exists partner_ads_gym_id_fk_idx on public.partner_ads (gym_id);

-- ---------- pomocné ----------
create or replace function public._gym_norm(p text)
returns text language sql immutable as $$
  select translate(lower(coalesce(p, '')), 'áäčďéěëíľĺňóöôřŕšťúůüýžÁÄČĎÉĚËÍĽĹŇÓÖÔŘŔŠŤÚŮÜÝŽ', 'aacdeeeillnooorrstuuuyzaacdeeeillnooorrstuuuyz');
$$;

create or replace function public._gyms_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.search := public._gym_norm(concat_ws(' ', new.name, new.city, new.street));
  return new;
end $$;
drop trigger if exists gyms_touch on public.gyms;
create trigger gyms_touch before insert or update on public.gyms for each row execute function public._gyms_touch();

create or replace function public._require_gyms()
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('social', auth.uid()) then raise exception 'Komunita je vypnutá.'; end if;
  return auth.uid();
end $$;

-- přátelé, kteří mají posilovnu jako svoji a ukazují ji (soukromí `gym`)
create or replace function public._gym_friends(p_me uuid, p_gym uuid)
returns setof public.profiles language sql stable security definer set search_path = public as $$
  select p.* from public.profiles p
   where p.home_gym = p_gym and p.id <> p_me
     and public._relation(p_me, p.id) = 'friend' and public._can_see(p_me, p.id, 'gym')
     and public._social_ready(p.id) and not public._blocked(p_me, p.id);
$$;

create or replace function public._gym_row(p_me uuid, g public.gyms)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'name', g.name, 'city', g.city, 'street', g.street, 'lat', g.lat, 'lon', g.lon,
    'source', g.source, 'status', g.status,
    'rating', (select round(avg(stars)::numeric, 1) from public.gym_ratings r where r.gym_id = g.id),
    'ratings', (select count(*) from public.gym_ratings r where r.gym_id = g.id),
    'friends', (select count(*) from public._gym_friends(p_me, g.id)),
    'home', exists (select 1 from public.profiles where id = p_me and home_gym = g.id));
$$;

-- ---------- hledání a detail ----------
-- Bez dotazu: moje posilovna, posilovny přátel, moje návrhy. S dotazem: všechna slova v názvu / městě / ulici.
create or replace function public.gyms_search(p_q text default null)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  words text[] := array_remove(regexp_split_to_array(public._gym_norm(trim(coalesce(p_q, ''))), '\s+'), '');
begin
  if cardinality(words) = 0 then
    return query
      select public._gym_row(me, g) from public.gyms g
       where (g.status = 'active' and (g.id = (select home_gym from public.profiles where id = me)
                                      or exists (select 1 from public._gym_friends(me, g.id))))
          or (g.created_by = me and g.status = 'pending')
       order by (g.id = (select home_gym from public.profiles where id = me)) desc, g.name limit 30;
  else
    return query
      select public._gym_row(me, g) from public.gyms g
       where (g.status = 'active' or (g.created_by = me and g.status = 'pending'))
         and (select bool_and(g.search like '%' || w || '%') from unnest(words) w)
       order by (g.id = (select home_gym from public.profiles where id = me)) desc,
                (select count(*) from public.gym_ratings r where r.gym_id = g.id) desc, g.name
       limit 40;
  end if;
end $$;

create or replace function public.gym_detail(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  g public.gyms;
  members int;
begin
  select * into g from public.gyms where id = p_id and (status = 'active' or (created_by = me and status = 'pending'));
  if not found then raise exception 'Posilovna nenalezena.'; end if;
  select count(*) into members from public.profiles p where p.home_gym = g.id and public._social_ready(p.id);
  return public._gym_row(me, g) || jsonb_build_object(
    'website', g.website, 'opening_hours', g.opening_hours,
    'my_rating', (select stars from public.gym_ratings where gym_id = g.id and user_id = me),
    'equipment', coalesce((select jsonb_object_agg(item, n) from (select item, count(*) n from public.gym_equipment where gym_id = g.id group by item) e), '{}'::jsonb),
    'my_equipment', coalesce((select jsonb_agg(item) from public.gym_equipment where gym_id = g.id and user_id = me), '[]'::jsonb),
    'friend_list', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'nick', f.nick, 'avatar', f.avatar_path) order by f.name)
                               from public._gym_friends(me, g.id) f), '[]'::jsonb),
    -- počet lidí jen od 3 (aby z čísla nešlo poznat jednotlivce)
    'members', case when members >= 3 then members end,
    'partner_ads', coalesce((select jsonb_agg(public._partner_row(me, a) order by a.created_at desc)
                               from public.partner_ads a
                              where a.gym_id = g.id and a.closed_at is null and a.expires_at > now()
                                and public._group_visible(a.group_id, me)
                                and public._social_ready(a.author_id) and not public._blocked(me, a.author_id)), '[]'::jsonb));
end $$;

-- moje posilovna (null = žádná)
create or replace function public.set_home_gym(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_gyms();
begin
  if p_id is not null and not exists (select 1 from public.gyms where id = p_id and status = 'active') then
    raise exception 'Posilovna nenalezena.';
  end if;
  update public.profiles set home_gym = p_id where id = me;
end $$;

-- posilovna člověka na jeho profilu (podle soukromí)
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
  return jsonb_build_object('id', g.id, 'name', g.name, 'city', g.city);
end $$;

-- ---------- příspěvky od lidí (potřebují profil v komunitě) ----------
create or replace function public.gym_rate(p_id uuid, p_stars int)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if not exists (select 1 from public.gyms where id = p_id and status = 'active') then raise exception 'Posilovna nenalezena.'; end if;
  if p_stars is null then
    delete from public.gym_ratings where gym_id = p_id and user_id = me;
  elsif p_stars between 1 and 5 then
    insert into public.gym_ratings (gym_id, user_id, stars) values (p_id, me, p_stars)
    on conflict (gym_id, user_id) do update set stars = excluded.stars, updated_at = now();
  else
    raise exception 'Hodnocení je 1 až 5 hvězdiček.';
  end if;
end $$;

create or replace function public.gym_equipment_toggle(p_id uuid, p_item text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if not exists (select 1 from public.gyms where id = p_id and status = 'active') then raise exception 'Posilovna nenalezena.'; end if;
  if p_item is null or p_item not in ('rack', 'platform', 'heavy_db', 'machines', 'cables', 'cardio', 'functional',
                                      'showers', 'sauna', 'parking', 'nonstop', 'women') then
    raise exception 'Neznámé vybavení.';
  end if;
  if exists (select 1 from public.gym_equipment where gym_id = p_id and user_id = me and item = p_item) then
    delete from public.gym_equipment where gym_id = p_id and user_id = me and item = p_item;
  else
    insert into public.gym_equipment (gym_id, user_id, item) values (p_id, me, p_item);
  end if;
end $$;

-- návrh chybějící posilovny (schvaluje admin)
create or replace function public.gym_suggest(p_name text, p_city text, p_street text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  n text := public._clean_text(p_name, 80);
  c text := public._clean_text(p_city, 60);
  s text := public._clean_text(p_street, 80);
  id uuid;
begin
  if n is null or char_length(n) < 2 then raise exception 'Napiš název posilovny.'; end if;
  if c is null then raise exception 'Napiš město.'; end if;
  if n ~* '(https?://|www\.)' or coalesce(s, '') ~* '(https?://|www\.)' then raise exception 'Odkazy sem nepatří.'; end if;
  if (select count(*) from public.gyms where created_by = me and status = 'pending') >= 3 then
    raise exception 'Nejvýš 3 návrhy můžou čekat na schválení.';
  end if;
  if exists (select 1 from public.gyms where status in ('active', 'pending')
              and public._gym_norm(name) = public._gym_norm(n) and public._gym_norm(coalesce(city, '')) = public._gym_norm(c)) then
    raise exception 'Tahle posilovna už v seznamu je.';
  end if;
  insert into public.gyms (source, name, city, street, status, created_by)
  values ('user', n, c, s, 'pending', me) returning gyms.id into id;
  return id;
end $$;

-- ---------- admin ----------
create or replace function public.admin_gyms_pending()
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return query
    select jsonb_build_object('id', g.id, 'name', g.name, 'city', g.city, 'street', g.street, 'created_at', g.created_at,
                              'author', jsonb_build_object('id', p.id, 'name', p.name, 'nick', p.nick))
      from public.gyms g left join public.profiles p on p.id = g.created_by
     where g.status = 'pending' order by g.created_at;
end $$;

create or replace function public.admin_gym_review(p_id uuid, p_ok boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  update public.gyms set status = case when p_ok then 'active' else 'rejected' end where id = p_id and status = 'pending';
  if not found then raise exception 'Návrh nenalezen.'; end if;
end $$;

-- ---------- inzerát parťáka v posilovně ----------
drop function if exists public.partner_create(uuid, text, int[], text[], text, text, text);
create or replace function public.partner_create(p_group uuid, p_activity text, p_days int[], p_times text[], p_place text, p_level text, p_note text,
                                                 p_gym uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  id uuid;
  gname text;
begin
  if public._group_role(p_group, me) is null then raise exception 'Inzerát může dát jen člen skupiny.'; end if;
  if p_activity is null or p_activity not in ('gym', 'run', 'bike', 'swim', 'home', 'calisthenics', 'other') then raise exception 'Vyber, co chceš dělat.'; end if;
  if (select count(*) from public.partner_ads where author_id = me and closed_at is null and expires_at > now()) >= 3 then
    raise exception 'Otevřené můžeš mít nejvýš 3 inzeráty – nějaký uzavři.';
  end if;
  if p_gym is not null then
    select coalesce(g.city, g.name) into gname from public.gyms g where g.id = p_gym and g.status = 'active';
    if not found then raise exception 'Posilovna nenalezena.'; end if;
  end if;
  insert into public.partner_ads (group_id, author_id, activity, days, times, place, level, note, gym_id)
  values (p_group, me, p_activity,
          coalesce((select array_agg(distinct d order by d) from unnest(p_days) d where d between 1 and 7), '{}'),
          coalesce((select array_agg(distinct t) from unnest(p_times) t where t in ('morning', 'afternoon', 'evening')), '{}'),
          coalesce(public._clean_text(p_place, 60), gname),
          case when p_level in ('beginner', 'intermediate', 'advanced') then p_level else 'any' end,
          public._clean_text(p_note, 300), p_gym)
  returning partner_ads.id into id;
  return id;
end $$;

create or replace function public._partner_row(p_me uuid, a public.partner_ads)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'group_id', a.group_id, 'activity', a.activity, 'days', to_jsonb(a.days), 'times', to_jsonb(a.times),
    'place', a.place, 'level', a.level, 'note', a.note, 'created_at', a.created_at, 'expires_at', a.expires_at,
    'author', jsonb_build_object('id', p.id, 'name', p.name, 'nick', p.nick, 'avatar', p.avatar_path),
    'mine', a.author_id = p_me,
    'interested', (select count(*) from public.partner_interest i where i.ad_id = a.id),
    'my_interest', exists (select 1 from public.partner_interest i where i.ad_id = a.id and i.user_id = p_me),
    'can_close', a.author_id = p_me or public._is_group_admin(a.group_id, p_me),
    'gym', (select jsonb_build_object('id', g.id, 'name', g.name, 'city', g.city) from public.gyms g where g.id = a.gym_id and g.status = 'active'))
  from public.profiles p where p.id = a.author_id;
$$;

-- ---------- soukromí: přidaná položka `gym` (starší verze aplikace ji neposílá → zůstane, jak byla) ----------
create or replace function public.update_social_profile(p_nick text, p_bio text, p_privacy jsonb, p_discoverable boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  n text := public._clean_nick(p_nick);
  b text := nullif(trim(coalesce(p_bio, '')), '');
  k text;
  pv jsonb := '{}'::jsonb;
  prev jsonb := (select privacy from public.profiles where id = me);
begin
  perform public._check_nick(n, me);
  if length(b) > 160 then raise exception 'Popis může mít nejvýš 160 znaků.'; end if;
  foreach k in array array['level', 'badges', 'workouts', 'weight'] loop
    pv := pv || jsonb_build_object(k, case when p_privacy ->> k in ('public', 'friends', 'me') then p_privacy ->> k else 'me' end);
  end loop;
  pv := pv || jsonb_build_object('gym', case when p_privacy ->> 'gym' in ('public', 'friends', 'me') then p_privacy ->> 'gym'
                                             else coalesce(prev ->> 'gym', 'friends') end);
  update public.profiles
     set nick = n, about = b, privacy = pv, discoverable = coalesce(p_discoverable, true)
   where id = me;
end $$;

-- ---------- import z OpenStreetMap (Overpass API přes pg_net) ----------
create or replace function public.gyms_osm_request()
returns bigint language plpgsql security definer set search_path = public as $$
declare
  rid bigint;
  q text := '[out:json][timeout:120];area["ISO3166-1"="CZ"][admin_level=2]->.cz;('
         || 'nwr["leisure"="fitness_centre"](area.cz);'
         || 'nwr["leisure"="sports_centre"]["sport"~"fitness|weightlifting|crossfit|bodybuilding|powerlifting"](area.cz););'
         || 'out center tags;';
begin
  select net.http_get(url := 'https://overpass-api.de/api/interpreter',
                      params := jsonb_build_object('data', q),
                      headers := '{"User-Agent": "Posilka (posilka.app) gym list import, monthly"}'::jsonb,
                      timeout_milliseconds := 180000) into rid;
  insert into public.gym_imports (request_id) values (rid);
  return rid;
end $$;

-- Zpracuje hotovou odpověď (volá pg_cron každých 10 minut; když nic nečeká, nic nedělá)
create or replace function public.gyms_osm_ingest()
returns int language plpgsql security definer set search_path = public as $$
declare
  imp public.gym_imports;
  resp record;
  els jsonb;
  n int := 0;
begin
  select * into imp from public.gym_imports where done_at is null and requested_at > now() - interval '5 hours'
   order by requested_at desc limit 1;
  if not found then return 0; end if;
  select status_code, content, timed_out, error_msg into resp from net._http_response where id = imp.request_id;
  if not found then return 0; end if;                       -- ještě nedoběhlo
  if resp.status_code is distinct from 200 then
    update public.gym_imports set done_at = now(), error = coalesce(resp.error_msg, 'HTTP ' || resp.status_code) where id = imp.id;
    return 0;
  end if;
  begin
    els := resp.content::jsonb -> 'elements';
  exception when others then
    update public.gym_imports set done_at = now(), error = 'Neplatná odpověď' where id = imp.id;
    return 0;
  end;

  with e as (
    select x ->> 'type' t, (x ->> 'id')::bigint oid, x -> 'tags' tg,
           coalesce((x ->> 'lat')::float8, (x -> 'center' ->> 'lat')::float8) lat,
           coalesce((x ->> 'lon')::float8, (x -> 'center' ->> 'lon')::float8) lon
      from jsonb_array_elements(coalesce(els, '[]'::jsonb)) x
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

  -- co z OSM zmizelo, schovat (jen když import vypadá úplně – ochrana proti useknuté odpovědi)
  if n >= 100 then
    update public.gyms set status = 'gone'
     where source = 'osm' and status = 'active' and updated_at < now();
  end if;
  update public.gym_imports set done_at = now(), found = n where id = imp.id;
  return n;
end $$;

-- ---------- práva ----------
revoke execute on function public._gym_friends(uuid, uuid), public._gym_row(uuid, public.gyms), public._require_gyms(),
  public.gyms_osm_request(), public.gyms_osm_ingest() from public, anon, authenticated;
revoke execute on function public.gyms_search(text), public.gym_detail(uuid), public.set_home_gym(uuid), public.person_gym(uuid),
  public.gym_rate(uuid, int), public.gym_equipment_toggle(uuid, text), public.gym_suggest(text, text, text),
  public.admin_gyms_pending(), public.admin_gym_review(uuid, boolean),
  public.partner_create(uuid, text, int[], text[], text, text, text, uuid) from public, anon;
grant execute on function public.gyms_search(text), public.gym_detail(uuid), public.set_home_gym(uuid), public.person_gym(uuid),
  public.gym_rate(uuid, int), public.gym_equipment_toggle(uuid, text), public.gym_suggest(text, text, text),
  public.admin_gyms_pending(), public.admin_gym_review(uuid, boolean),
  public.partner_create(uuid, text, int[], text[], text, text, text, uuid) to authenticated;

-- ---------- plán: obnova jednou měsíčně, zpracování každých 10 minut, první stažení hned ----------
do $$
begin
  perform cron.schedule('posilka-gyms-osm', '17 3 1 * *', 'select public.gyms_osm_request()');
  perform cron.schedule('posilka-gyms-ingest', '*/10 * * * *', 'select public.gyms_osm_ingest()');
exception when others then
  raise notice 'pg_cron není k dispozici – posilovny z OSM se nenačtou (%).', sqlerrm;
end $$;

do $$
begin
  perform public.gyms_osm_request();
exception when others then
  raise notice 'pg_net není k dispozici – první stažení posiloven se nespustilo (%).', sqlerrm;
end $$;
