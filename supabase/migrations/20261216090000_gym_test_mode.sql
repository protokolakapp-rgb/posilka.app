-- Testovací režim účtů posiloven (16. 12. 2026): hlavní admin (app_admins.level = 'owner', nastavuje se ručně v Supabase,
-- nikdy v migraci) si může vzít libovolnou posilovnu do správy bez IČO a bez schvalování, aby vyzkoušel celou správu
-- (profil, členy, permanentky, rozvrh, výzvy, Režim Posilovna). Posilovna má štítek TEST místo Ověřeno.
-- Ukončením testu se smažou všechna data účtu posilovny (tým, členové, permanentky, vstupy, lekce, výzvy, novinky).
-- Posilovnu, kterou už spravuje ověřený provozovatel, do testu vzít nejde.

alter table public.gym_profiles add column if not exists test boolean not null default false;

create or replace function public._gym_test(p_gym uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select test from public.gym_profiles where gym_id = p_gym), false);
$$;
revoke execute on function public._gym_test(uuid) from public, anon, authenticated;

create or replace function public._gym_row(p_me uuid, g public.gyms)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area), 'street', g.street, 'lat', g.lat, 'lon', g.lon,
    'source', g.source, 'status', g.status,
    'rating', (select round(avg(stars)::numeric, 1) from public.gym_ratings r where r.gym_id = g.id),
    'ratings', (select count(*) from public.gym_ratings r where r.gym_id = g.id),
    'friends', (select count(*) from public._gym_friends(p_me, g.id)),
    'home', exists (select 1 from public.profiles where id = p_me and home_gym = g.id),
    'verified', public._gym_verified(g.id),
    'test', public._gym_test(g.id));
$$;

-- + official.test; can_test = hlavní admin může posilovnu vzít do testovacího režimu
create or replace function public.gym_official(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  g public.gyms;
  p public.gym_profiles;
  on_ boolean := public.module_on('clubs', me);
  role_ text := public._gym_role(p_id, me);
begin
  select * into g from public.gyms where id = p_id and (status = 'active' or (created_by = me and status = 'pending'));
  if not found then raise exception 'Posilovna nenalezena.'; end if;
  if not on_ then return jsonb_build_object('official', null, 'my_role', null, 'my_claim', null, 'can_claim', false, 'can_test', false); end if;
  select * into p from public.gym_profiles where gym_id = p_id and verified_at is not null;
  return jsonb_build_object(
    'official', case when p.gym_id is not null then jsonb_build_object(
      'description', p.description, 'opening_hours', p.opening_hours, 'prices', p.prices, 'phone', p.phone, 'email', p.email,
      'website', p.website, 'instagram', p.instagram, 'facebook', p.facebook, 'company', p.company, 'ico', p.ico,
      'verified_at', p.verified_at, 'updated_at', p.updated_at, 'test', p.test) end,
    'my_role', role_,
    'my_claim', (select jsonb_build_object('id', c.id, 'status', c.status, 'reason', c.reason, 'created_at', c.created_at)
                   from public.gym_claims c where c.gym_id = p_id and c.user_id = me and c.status in ('pending', 'rejected')
                  order by c.created_at desc limit 1),
    'can_claim', role_ is null,
    'can_test', public._admin_level(me) = 'owner' and g.status = 'active' and (p.gym_id is null or p.test));
end $$;

-- + staff[].test
create or replace function public.my_gyms()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) or not public.module_on('social', me) then
    return jsonb_build_object('staff', '[]'::jsonb, 'claims', '[]'::jsonb, 'invites', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area), 'role', s.role,
                                                           'verified', public._gym_verified(g.id), 'test', public._gym_test(g.id)) order by g.name)
                         from public.gym_staff s join public.gyms g on g.id = s.gym_id
                        where s.user_id = me and g.status in ('active', 'pending')), '[]'::jsonb),
    'claims', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'gym', jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area)),
                                                            'status', c.status, 'reason', c.reason, 'created_at', c.created_at) order by c.created_at desc)
                          from public.gym_claims c join public.gyms g on g.id = c.gym_id
                         where c.user_id = me and (c.status = 'pending' or (c.status = 'rejected' and c.decided_at > now() - interval '30 days'))), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('gym', jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area)),
                                                             'role', i.role, 'by', (select p.name from public.profiles p where p.id = i.invited_by)) order by i.created_at)
                           from public.gym_staff_invites i join public.gyms g on g.id = i.gym_id
                          where i.user_id = me and g.status = 'active'), '[]'::jsonb));
end $$;

-- Vzít posilovnu do testovacího režimu: jen hlavní admin, bez IČO a bez schvalování
create or replace function public.admin_gym_test(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  p public.gym_profiles;
begin
  if public._admin_level(me) is distinct from 'owner' then raise exception 'Testovací režim má jen hlavní admin.'; end if;
  if not exists (select 1 from public.gyms where id = p_gym and status = 'active') then raise exception 'Posilovna nenalezena.'; end if;
  select * into p from public.gym_profiles where gym_id = p_gym;
  if p.gym_id is not null and p.verified_at is not null and not p.test then
    raise exception 'Tuhle posilovnu už spravuje ověřený provozovatel. Na test vyber jinou.';
  end if;
  insert into public.gym_profiles (gym_id, verified_at, updated_by, test)
  values (p_gym, now(), me, true)
  on conflict (gym_id) do update set verified_at = coalesce(public.gym_profiles.verified_at, now()), test = true;
  insert into public.gym_staff (gym_id, user_id, role, added_by) values (p_gym, me, 'owner', me)
    on conflict (gym_id, user_id) do update set role = 'owner';
  update public.gym_claims set status = 'cancelled' where gym_id = p_gym and user_id = me and status = 'pending';
end $$;

-- Ukončit testovací režim: smaže všechna data účtu posilovny (tým, členy, permanentky, vstupy, lekce, výzvy, novinky)
create or replace function public.admin_gym_test_end(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._admin_level(me) is distinct from 'owner' then raise exception 'Testovací režim má jen hlavní admin.'; end if;
  if not public._gym_test(p_gym) then raise exception 'Tahle posilovna není v testovacím režimu.'; end if;
  delete from public.gym_challenges where gym_id = p_gym;     -- + účastníci a odměny (XP se přepočítá)
  delete from public.gym_rankers where gym_id = p_gym;
  delete from public.gym_classes where gym_id = p_gym;        -- + termíny a přihlášky
  delete from public.class_sessions where gym_id = p_gym;
  delete from public.gym_checkins where gym_id = p_gym;
  delete from public.gym_passes where gym_id = p_gym;
  delete from public.gym_members where gym_id = p_gym;
  delete from public.gym_news where gym_id = p_gym;
  delete from public.gym_staff_invites where gym_id = p_gym;
  delete from public.gym_staff where gym_id = p_gym;
  delete from public.gym_profiles where gym_id = p_gym;
end $$;

revoke execute on function public.admin_gym_test(uuid), public.admin_gym_test_end(uuid) from public, anon;
grant execute on function public.admin_gym_test(uuid), public.admin_gym_test_end(uuid) to authenticated;
