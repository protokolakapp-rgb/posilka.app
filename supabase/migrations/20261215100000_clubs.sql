-- Účty posiloven, fáze 1 (15. 12. 2026, plán `docs/ucty-posiloven.md`):
-- modul `clubs`, žádost o převzetí posilovny (IČO, ARES ověří Edge Function `ares`, schválí admin),
-- správci posilovny (`gym_staff`) a oficiální profil (`gym_profiles` – zvlášť od `gyms`, aby ho import z OSM nepřepsal).
-- Tabulky nejsou z aplikace čitelné, všechno jde přes funkce níž.

alter table public.app_modules drop constraint if exists app_modules_key_check;
alter table public.app_modules add constraint app_modules_key_check
  check (key in ('trainers', 'gamification', 'social', 'shop', 'mealplan', 'sports', 'clubs'));
insert into public.app_modules (key, enabled) values ('clubs', false) on conflict (key) do nothing;

-- ---------- tabulky ----------
create table if not exists public.gym_profiles (
  gym_id        uuid primary key references public.gyms (id) on delete cascade,
  description   text check (description is null or char_length(description) <= 1000),
  opening_hours text check (opening_hours is null or char_length(opening_hours) <= 300),
  prices        text check (prices is null or char_length(prices) <= 1000),
  phone         text check (phone is null or phone ~ '^\+?[0-9 ]{9,20}$'),
  email         text check (email is null or (char_length(email) <= 120 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  website       text check (website is null or (char_length(website) <= 200 and website ~ '^https?://')),
  instagram     text check (instagram is null or instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  facebook      text check (facebook is null or (char_length(facebook) <= 200 and facebook ~ '^https://(www\.|m\.)?facebook\.com/')),
  ico           text check (ico is null or ico ~ '^[0-9]{8}$'),
  company       text check (company is null or char_length(company) <= 160),
  verified_at   timestamptz,
  -- tarif: zatím všichni free, placené funkce později
  plan          text not null default 'free' check (plan in ('free', 'pro')),
  updated_by    uuid references public.profiles (id) on delete set null,
  updated_at    timestamptz not null default now()
);
create index if not exists gym_profiles_updated_by_fk_idx on public.gym_profiles (updated_by);

create table if not exists public.gym_claims (
  id          uuid primary key default gen_random_uuid(),
  gym_id      uuid not null references public.gyms (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  relation    text not null check (relation in ('owner', 'operator')),
  ico         text not null check (ico ~ '^[0-9]{8}$'),
  -- název firmy, jak ho žadatel viděl v ARES (admin si ARES ověří znovu sám)
  company     text check (company is null or char_length(company) <= 160),
  contact     text not null check (char_length(contact) between 5 and 120),
  note        text check (note is null or char_length(note) <= 500),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  reason      text check (reason is null or char_length(reason) <= 300),
  decided_by  uuid references public.profiles (id) on delete set null,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists gym_claims_one_pending on public.gym_claims (gym_id, user_id) where status = 'pending';
create index if not exists gym_claims_gym_fk_idx on public.gym_claims (gym_id);
create index if not exists gym_claims_user_fk_idx on public.gym_claims (user_id);
create index if not exists gym_claims_decided_by_fk_idx on public.gym_claims (decided_by);

create table if not exists public.gym_staff (
  gym_id     uuid not null references public.gyms (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       text not null check (role in ('owner', 'manager', 'trainer')),
  added_by   uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (gym_id, user_id)
);
create index if not exists gym_staff_user_fk_idx on public.gym_staff (user_id);
create index if not exists gym_staff_added_by_fk_idx on public.gym_staff (added_by);

alter table public.gym_profiles enable row level security;
alter table public.gym_claims enable row level security;
alter table public.gym_staff enable row level security;
revoke all on public.gym_profiles, public.gym_claims, public.gym_staff from anon, authenticated;

-- ---------- pomocné ----------
-- IČO: 8 číslic, kontrolní číslice podle váh 8..2 (mod 11)
create or replace function public._ico_ok(p_ico text)
returns boolean language plpgsql immutable as $$
declare s int := 0; r int; c int;
begin
  if p_ico is null or p_ico !~ '^[0-9]{8}$' then return false; end if;
  for i in 1..7 loop s := s + substr(p_ico, i, 1)::int * (9 - i); end loop;
  r := s % 11;
  c := case when r = 0 then 1 when r = 1 then 0 else 11 - r end;
  return c = substr(p_ico, 8, 1)::int;
end $$;

create or replace function public._require_clubs()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_gyms();
begin
  if not public.module_on('clubs', me) then raise exception 'Účty posiloven jsou vypnuté.'; end if;
  return me;
end $$;

create or replace function public._gym_role(p_gym uuid, p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from public.gym_staff where gym_id = p_gym and user_id = p_user;
$$;

create or replace function public._gym_verified(p_gym uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.gym_profiles where gym_id = p_gym and verified_at is not null)
     and public.module_on('clubs', null);
$$;

create or replace function public._clean_opt(p text, n int)
returns text language sql immutable as $$
  select nullif(left(btrim(regexp_replace(coalesce(p, ''), '[\r\t]', '', 'g')), n), '');
$$;

revoke execute on function public._require_clubs(), public._gym_role(uuid, uuid), public._gym_verified(uuid) from public, anon;

-- řádek posilovny v seznamech: navíc štítek Ověřeno
create or replace function public._gym_row(p_me uuid, g public.gyms)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area), 'street', g.street, 'lat', g.lat, 'lon', g.lon,
    'source', g.source, 'status', g.status,
    'rating', (select round(avg(stars)::numeric, 1) from public.gym_ratings r where r.gym_id = g.id),
    'ratings', (select count(*) from public.gym_ratings r where r.gym_id = g.id),
    'friends', (select count(*) from public._gym_friends(p_me, g.id)),
    'home', exists (select 1 from public.profiles where id = p_me and home_gym = g.id),
    'verified', public._gym_verified(g.id));
$$;

-- ---------- oficiální profil (vidí každý, kdo vidí posilovny) ----------
-- official: údaje od ověřené posilovny (jinak null); my_role: moje role ve správě; my_claim: moje poslední žádost;
-- can_claim: modul je zapnutý a posilovnu nespravuji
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
  if not on_ then return jsonb_build_object('official', null, 'my_role', null, 'my_claim', null, 'can_claim', false); end if;
  select * into p from public.gym_profiles where gym_id = p_id and verified_at is not null;
  return jsonb_build_object(
    'official', case when p.gym_id is not null then jsonb_build_object(
      'description', p.description, 'opening_hours', p.opening_hours, 'prices', p.prices, 'phone', p.phone, 'email', p.email,
      'website', p.website, 'instagram', p.instagram, 'facebook', p.facebook, 'company', p.company, 'ico', p.ico,
      'verified_at', p.verified_at, 'updated_at', p.updated_at) end,
    'my_role', role_,
    'my_claim', (select jsonb_build_object('id', c.id, 'status', c.status, 'reason', c.reason, 'created_at', c.created_at)
                   from public.gym_claims c where c.gym_id = p_id and c.user_id = me and c.status in ('pending', 'rejected')
                  order by c.created_at desc limit 1),
    'can_claim', role_ is null);
end $$;

-- posilovny, které spravuji, a moje žádosti
create or replace function public.my_gyms()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) or not public.module_on('social', me) then
    return jsonb_build_object('staff', '[]'::jsonb, 'claims', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area), 'role', s.role,
                                                           'verified', public._gym_verified(g.id)) order by g.name)
                         from public.gym_staff s join public.gyms g on g.id = s.gym_id
                        where s.user_id = me and g.status in ('active', 'pending')), '[]'::jsonb),
    'claims', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'gym', jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area)),
                                                            'status', c.status, 'reason', c.reason, 'created_at', c.created_at) order by c.created_at desc)
                          from public.gym_claims c join public.gyms g on g.id = c.gym_id
                         where c.user_id = me and (c.status = 'pending' or (c.status = 'rejected' and c.decided_at > now() - interval '30 days'))), '[]'::jsonb));
end $$;

-- ---------- žádost o převzetí ----------
create or replace function public.gym_claim_create(p_gym uuid, p_relation text, p_ico text, p_company text, p_contact text, p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  ico_ text := regexp_replace(coalesce(p_ico, ''), '\s', '', 'g');
  contact_ text := public._clean_opt(p_contact, 120);
  id_ uuid;
begin
  if not exists (select 1 from public.gyms where id = p_gym and (status = 'active' or (created_by = me and status = 'pending'))) then
    raise exception 'Posilovna nenalezena.';
  end if;
  if p_relation is null or p_relation not in ('owner', 'operator') then raise exception 'Vyber, jestli posilovnu vlastníš, nebo provozuješ.'; end if;
  if not public._ico_ok(ico_) then raise exception 'IČO nesedí – má 8 číslic a poslední je kontrolní.'; end if;
  if contact_ is null or char_length(contact_) < 5 then raise exception 'Napiš telefon nebo e-mail, kde tě ověříme.'; end if;
  if public._gym_role(p_gym, me) in ('owner', 'manager') then raise exception 'Tuhle posilovnu už spravuješ.'; end if;
  if exists (select 1 from public.gym_claims where gym_id = p_gym and user_id = me and status = 'pending') then
    raise exception 'Žádost o tuhle posilovnu už čeká na schválení.';
  end if;
  if (select count(*) from public.gym_claims where user_id = me and status = 'pending') >= 3 then
    raise exception 'Čekat můžou nejvýš 3 žádosti najednou.';
  end if;
  insert into public.gym_claims (gym_id, user_id, relation, ico, company, contact, note)
  values (p_gym, me, p_relation, ico_, public._clean_opt(p_company, 160), contact_, public._clean_opt(p_note, 500))
  returning id into id_;
  return id_;
end $$;

create or replace function public.gym_claim_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.gym_claims set status = 'cancelled' where id = p_id and user_id = auth.uid() and status = 'pending';
  if not found then raise exception 'Žádost nenalezena.'; end if;
end $$;

-- ---------- úprava oficiálního profilu (majitel a správce) ----------
create or replace function public.gym_profile_save(p_gym uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  ig text := nullif(regexp_replace(coalesce(p ->> 'instagram', ''), '^@|\s', '', 'g'), '');
  ph text := nullif(regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+ ]', '', 'g'), '');
  web text := public._clean_opt(p ->> 'website', 200);
begin
  if coalesce(public._gym_role(p_gym, me), '') not in ('owner', 'manager') then
    raise exception 'Profil posilovny upravuje jen její správce.';
  end if;
  if web is not null and web !~ '^https?://' then web := 'https://' || web; end if;
  begin
    update public.gym_profiles set
      description   = public._clean_opt(p ->> 'description', 1000),
      opening_hours = public._clean_opt(p ->> 'opening_hours', 300),
      prices        = public._clean_opt(p ->> 'prices', 1000),
      phone         = ph,
      email         = lower(public._clean_opt(p ->> 'email', 120)),
      website       = web,
      instagram     = ig,
      facebook      = public._clean_opt(p ->> 'facebook', 200),
      updated_by    = me,
      updated_at    = now()
     where gym_id = p_gym;
  exception when check_violation then
    raise exception 'Zkontroluj kontakty: telefon jen číslice, e-mail ve tvaru jmeno@domena.cz, Instagram bez mezer, Facebook jako odkaz facebook.com/…';
  end;
end $$;

-- ---------- admin ----------
create or replace function public.admin_gym_claims()
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare owner_ boolean := public.my_admin() = 'owner';
begin
  perform public._require_admin();
  return query
    select jsonb_build_object(
      'id', c.id, 'relation', c.relation, 'ico', c.ico, 'company', c.company, 'contact', c.contact, 'note', c.note, 'created_at', c.created_at,
      'gym', jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area), 'street', g.street, 'website', g.website,
                                'status', g.status, 'source', g.source),
      'user', jsonb_build_object('id', p.id, 'name', p.name, 'nick', p.nick,
                                 'email', case when owner_ then (select u.email from auth.users u where u.id = p.id) end),
      'managers', coalesce((select jsonb_agg(jsonb_build_object('name', sp.name, 'role', s.role))
                              from public.gym_staff s join public.profiles sp on sp.id = s.user_id
                             where s.gym_id = g.id and s.role in ('owner', 'manager')), '[]'::jsonb),
      'others', (select count(*) from public.gym_claims o where o.gym_id = g.id and o.status = 'pending' and o.id <> c.id))
      from public.gym_claims c join public.gyms g on g.id = c.gym_id join public.profiles p on p.id = c.user_id
     where c.status = 'pending'
     order by c.created_at;
end $$;

create or replace function public.admin_gym_claim_decide(p_id uuid, p_ok boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c public.gym_claims;
  gname text;
  lang text;
begin
  perform public._require_admin();
  select * into c from public.gym_claims where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Žádost nenalezena.'; end if;
  select g.name into gname from public.gyms g where g.id = c.gym_id;
  select coalesce(p.lang, 'cs') into lang from public.profiles p where p.id = c.user_id;
  if p_ok then
    update public.gym_claims set status = 'approved', decided_by = me, decided_at = now() where id = p_id;
    -- navržená posilovna, kterou žadatel sám přidal, se schválením žádosti zveřejní
    update public.gyms set status = 'active' where id = c.gym_id and status = 'pending';
    insert into public.gym_staff (gym_id, user_id, role, added_by) values (c.gym_id, c.user_id, 'owner', me)
      on conflict (gym_id, user_id) do update set role = 'owner';
    insert into public.gym_profiles (gym_id, ico, company, verified_at, updated_by)
    values (c.gym_id, c.ico, c.company, now(), me)
      on conflict (gym_id) do update set ico = excluded.ico, company = coalesce(excluded.company, gym_profiles.company),
                                         verified_at = coalesce(gym_profiles.verified_at, now());
    perform public._notify(c.user_id, 'clubs',
      public._l(lang, 'Posilovna ověřena ✓', 'Gym verified ✓', 'Зал підтверджено ✓', 'Зал подтверждён ✓'),
      public._l(lang, gname || ': teď můžeš upravovat její profil.', gname || ': you can now edit its profile.',
                      gname || ': тепер можеш редагувати його профіль.', gname || ': теперь можешь редактировать его профиль.'),
      '/gym-manage/' || c.gym_id);
  else
    update public.gym_claims set status = 'rejected', decided_by = me, decided_at = now(),
                                 reason = public._clean_opt(p_reason, 300) where id = p_id;
    perform public._notify(c.user_id, 'clubs',
      public._l(lang, 'Žádost o posilovnu zamítnuta', 'Gym request declined', 'Запит щодо залу відхилено', 'Запрос по залу отклонён'),
      coalesce(public._clean_opt(p_reason, 300), gname), '/gym/' || c.gym_id);
  end if;
end $$;

-- odebrat správce (třeba když se posilovna prodá) – jen admin
create or replace function public.admin_gym_staff_remove(p_gym uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  delete from public.gym_staff where gym_id = p_gym and user_id = p_user;
  if not found then raise exception 'Správce nenalezen.'; end if;
end $$;

revoke execute on function public.gym_official(uuid), public.my_gyms(), public.gym_claim_create(uuid, text, text, text, text, text),
  public.gym_claim_cancel(uuid), public.gym_profile_save(uuid, jsonb), public.admin_gym_claims(),
  public.admin_gym_claim_decide(uuid, boolean, text), public.admin_gym_staff_remove(uuid, uuid) from public, anon;
grant execute on function public.gym_official(uuid), public.my_gyms(), public.gym_claim_create(uuid, text, text, text, text, text),
  public.gym_claim_cancel(uuid), public.gym_profile_save(uuid, jsonb), public.admin_gym_claims(),
  public.admin_gym_claim_decide(uuid, boolean, text), public.admin_gym_staff_remove(uuid, uuid) to authenticated;
