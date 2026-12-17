-- Rozvrh na webu posilovny (17. 12. 2026, `docs/ucty-posiloven.md` fáze 21).
-- Majitel / správce zapne „Rozvrh na webu“ a dostane kód k vložení: <script src=".../functions/v1/gym-widget?k=<klíč>">.
-- Edge Function `gym-widget` (bez přihlášení) přes `gym_web_schedule` (jen service_role) vrátí JavaScript, který rozvrh
-- vykreslí přímo na stránce (Supabase HTML na svých doménách nepovoluje, JavaScript ano). Veřejně jde jen to, co
-- posilovna sama zveřejňuje: lekce a akce na příštích 7–14 dní (čas, název, trenér, sál, cena akce, volná místa).
-- Jména členů nikdy. Vypnutí nebo nový klíč starý kód okamžitě vypne.

alter table public.gym_profiles add column if not exists web_schedule boolean not null default false;
alter table public.gym_profiles add column if not exists web_key text;
create unique index if not exists gym_profiles_web_key_idx on public.gym_profiles (web_key) where web_key is not null;

create or replace function public.gym_web_settings(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  pr public.gym_profiles;
begin
  select * into pr from public.gym_profiles where gym_id = p_gym;
  return jsonb_build_object('on', coalesce(pr.web_schedule, false) and pr.web_key is not null,
    'key', case when public._gym_manager(p_gym, me) and pr.web_schedule then pr.web_key end,
    'can_edit', public._gym_manager(p_gym, me) and public._gym_verified(p_gym));
end $$;

-- zapnout / vypnout; p_new_key = nový klíč (starý kód na webu přestane fungovat)
create or replace function public.gym_web_set(p_gym uuid, p_on boolean, p_new_key boolean default false)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  k text;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Rozvrh na webu nastavuje majitel nebo správce posilovny.'; end if;
  if not public._gym_verified(p_gym) then raise exception 'Rozvrh na webu má jen ověřená posilovna.'; end if;
  update public.gym_profiles
     set web_schedule = coalesce(p_on, false),
         web_key = case when coalesce(p_on, false) and (web_key is null or p_new_key)
                        then replace(gen_random_uuid()::text, '-', '') else web_key end
   where gym_id = p_gym
  returning case when web_schedule then web_key end into k;
  return k;
end $$;

revoke execute on function public.gym_web_settings(uuid), public.gym_web_set(uuid, boolean, boolean) from public, anon;
grant execute on function public.gym_web_settings(uuid), public.gym_web_set(uuid, boolean, boolean) to authenticated;

-- Edge Function gym-widget: veřejný rozvrh podle klíče; null = vypnuto / neplatný klíč / posilovna neověřená
create or replace function public.gym_web_schedule(p_key text, p_days int default 7)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  pr public.gym_profiles;
  n int := least(greatest(coalesce(p_days, 7), 1), 14);
  d date := public._today();
begin
  if p_key is null or p_key !~ '^[0-9a-f]{32}$' then return null; end if;
  select * into pr from public.gym_profiles where web_key = p_key and web_schedule;
  if not found or not public._gym_verified(pr.gym_id) then return null; end if;
  return jsonb_build_object(
    'gym', (select jsonb_build_object('name', g.name, 'city', coalesce(g.city, g.area)) from public.gyms g where g.id = pr.gym_id),
    'today', d,
    'days', n,
    'sessions', coalesce((select jsonb_agg(jsonb_build_object(
        'day', (s.starts_at at time zone 'Europe/Prague')::date,
        'time', to_char(s.starts_at at time zone 'Europe/Prague', 'HH24:MI'),
        'min', s.duration_min,
        'title', s.title,
        'room', s.room,
        'trainer', (select p.name from public.profiles p where p.id = s.trainer_id),
        'event', gc.once_at is not null,
        'price', gc.price,
        'cancelled', s.cancelled_at is not null,
        'free', greatest(0, s.capacity - (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked')),
        'capacity', s.capacity)
        order by s.starts_at)
      from public.class_sessions s join public.gym_classes gc on gc.id = s.class_id
     where s.gym_id = pr.gym_id and s.starts_at >= now() - interval '30 minutes'
       and s.starts_at < ((d + n)::timestamp at time zone 'Europe/Prague')), '[]'::jsonb));
end $$;
revoke execute on function public.gym_web_schedule(text, int) from public, anon, authenticated;
grant execute on function public.gym_web_schedule(text, int) to service_role;
