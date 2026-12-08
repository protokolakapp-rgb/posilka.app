-- Fáze 2 (modul Sociální síť): profil v komunitě, soukromí, přátelé (žádost – přijetí),
-- hledání podle přezdívky, pozvánka QR kódem, blokování a nahlášení.
-- Všechno jen přes funkce níže; tabulky samy o sobě nikdo z aplikace nečte.

-- modul Sociální síť se zapíná pro celou aplikaci (rozhodnutí 8. 12. 2026)
update public.app_modules set enabled = true where key = 'social';

-- ---------- profil v komunitě ----------
alter table public.profiles
  add column if not exists nick text,
  add column if not exists about text,                 -- krátký popis v komunitě (bio trenéra je zvlášť)
  add column if not exists privacy jsonb not null
    default '{"level": "public", "badges": "friends", "workouts": "friends", "weight": "me"}'::jsonb,
  add column if not exists discoverable boolean not null default true,
  add column if not exists social_ok_at timestamptz,   -- potvrdil/a 15+ a pravidla komunity
  add column if not exists friend_code text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_nick_format') then
    alter table public.profiles add constraint profiles_nick_format
      check (nick is null or nick ~ '^[a-z][a-z0-9_.]{2,19}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_about_len') then
    alter table public.profiles add constraint profiles_about_len check (about is null or length(about) <= 160);
  end if;
end $$;
create unique index if not exists profiles_nick_key on public.profiles (nick);
create unique index if not exists profiles_friend_code_key on public.profiles (friend_code);

-- ---------- přátelé, blokování, nahlášení ----------
create table if not exists public.friendships (
  requester    uuid not null references public.profiles (id) on delete cascade,
  addressee    uuid not null references public.profiles (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  check (requester <> addressee)
);
create unique index if not exists friendships_pair_key
  on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index if not exists friendships_addressee_idx on public.friendships (addressee, status);

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- Nahlášení: řeší správce v Supabase (Table editor → reports): status → resolved / dismissed
create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  target_user uuid references public.profiles (id) on delete set null,
  target_kind text not null default 'user' check (target_kind in ('user', 'post', 'comment', 'message')),
  target_id   uuid,
  reason      text not null check (reason in ('spam', 'harassment', 'inappropriate', 'fake', 'other')),
  note        text check (note is null or length(note) <= 500),
  status      text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  resolution  text,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists reports_open_idx on public.reports (status, created_at);

alter table public.friendships enable row level security;
alter table public.blocks      enable row level security;
alter table public.reports     enable row level security;
revoke all on public.friendships, public.blocks, public.reports from anon, authenticated;

-- ---------- pomocné funkce ----------
-- Člověk je v komunitě: modul zapnutý a založený profil
create or replace function public._social_ready(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.module_on('social', p_user)
     and exists (select 1 from public.profiles where id = p_user and social_ok_at is not null and nick is not null);
$$;

create or replace function public._blocked(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.blocks
                 where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a));
$$;

-- Vztah ze strany p_me: me / friend / incoming / outgoing / none
-- (žádost, kterou druhá strana odmítla, se odesílateli dál ukazuje jako odeslaná)
create or replace function public._relation(p_me uuid, p_other uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when p_me = p_other then 'me'
    else coalesce((
      select case
        when f.status = 'accepted' then 'friend'
        when f.requester = p_me then 'outgoing'
        when f.status = 'pending' then 'incoming'
        else 'none' end
      from public.friendships f
      where least(f.requester, f.addressee) = least(p_me, p_other)
        and greatest(f.requester, f.addressee) = greatest(p_me, p_other)), 'none') end;
$$;

-- Smí p_viewer vidět položku soukromí p_item u p_owner?
create or replace function public._can_see(p_viewer uuid, p_owner uuid, p_item text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_viewer = p_owner or (
    select case coalesce(privacy ->> p_item, 'me')
      when 'public' then true
      when 'friends' then public._relation(p_viewer, p_owner) = 'friend'
      else false end
    from public.profiles where id = p_owner);
$$;

create or replace function public._require_social()
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('social', auth.uid()) then raise exception 'Komunita je vypnutá.'; end if;
  if not public._social_ready(auth.uid()) then raise exception 'Nejdřív si v komunitě založ profil.'; end if;
  return auth.uid();
end $$;

create or replace function public._clean_nick(p_nick text)
returns text language sql immutable as $$
  select lower(regexp_replace(trim(coalesce(p_nick, '')), '^@', ''));
$$;

create or replace function public._check_nick(p_nick text, p_me uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_nick !~ '^[a-z][a-z0-9_.]{2,19}$' then
    raise exception 'Přezdívka musí mít 3–20 znaků: malá písmena bez diakritiky, číslice, tečka nebo podtržítko, na začátku písmeno.';
  end if;
  if p_nick in ('posilka', 'admin', 'administrator', 'moderator', 'support', 'podpora', 'system') then
    raise exception 'Tahle přezdívka už je obsazená.';
  end if;
  if exists (select 1 from public.profiles where nick = p_nick and id <> p_me) then
    raise exception 'Tahle přezdívka už je obsazená.';
  end if;
end $$;

create or replace function public._new_friend_code()
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into c from generate_series(1, 8);
    exit when not exists (select 1 from public.profiles where friend_code = c);
  end loop;
  return c;
end $$;

-- ---------- profil ----------
create or replace function public.nick_free(p_nick text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare n text := public._clean_nick(p_nick);
begin
  if auth.uid() is null then return false; end if;
  perform public._check_nick(n, auth.uid());
  return true;
exception when others then
  return false;
end $$;

-- Vstup do komunity: přezdívka + potvrzení 15+ a pravidel
create or replace function public.social_join(p_nick text, p_confirm boolean)
returns text language plpgsql security definer set search_path = public as $$
declare n text := public._clean_nick(p_nick);
begin
  if auth.uid() is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('social', auth.uid()) then raise exception 'Komunita je vypnutá.'; end if;
  if p_confirm is not true then raise exception 'Potvrď, že ti je aspoň 15 let a souhlasíš s pravidly.'; end if;
  perform public._check_nick(n, auth.uid());
  update public.profiles
     set nick = n, social_ok_at = coalesce(social_ok_at, now()),
         friend_code = coalesce(friend_code, public._new_friend_code())
   where id = auth.uid();
  return n;
end $$;

create or replace function public.update_social_profile(p_nick text, p_bio text, p_privacy jsonb, p_discoverable boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  n text := public._clean_nick(p_nick);
  b text := nullif(trim(coalesce(p_bio, '')), '');
  k text;
  pv jsonb := '{}'::jsonb;
begin
  perform public._check_nick(n, me);
  if length(b) > 160 then raise exception 'Popis může mít nejvýš 160 znaků.'; end if;
  foreach k in array array['level', 'badges', 'workouts', 'weight'] loop
    pv := pv || jsonb_build_object(k, case when p_privacy ->> k in ('public', 'friends', 'me') then p_privacy ->> k else 'me' end);
  end loop;
  update public.profiles
     set nick = n, about = b, privacy = pv, discoverable = coalesce(p_discoverable, true)
   where id = me;
end $$;

-- ---------- hledání ----------
create or replace function public.search_people(p_q text)
returns table (id uuid, nick text, name text, relation text, xp int)
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  q text := public._clean_nick(p_q);
begin
  if length(q) < 2 then return; end if;
  return query
    select p.id, p.nick, p.name, public._relation(me, p.id),
           case when public._can_see(me, p.id, 'level') and public.module_on('gamification', p.id)
                then (public._xp(p.id) ->> 'total')::int end
      from public.profiles p
     where p.id <> me
       and p.nick is not null and p.social_ok_at is not null
       and (p.nick like q || '%' or lower(p.name) like '%' || q || '%')
       and (p.discoverable or public._relation(me, p.id) = 'friend')
       and public.module_on('social', p.id)
       and not public._blocked(me, p.id)
     order by (p.nick = q) desc, (p.nick like q || '%') desc, p.nick
     limit 20;
end $$;

-- QR kód / pozvánka: najde člověka podle kódu (i když není k nalezení hledáním)
create or replace function public.person_by_code(p_code text)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  t uuid;
begin
  select id into t from public.profiles where friend_code = upper(trim(p_code));
  if t is null or not public._social_ready(t) or public._blocked(me, t) then
    raise exception 'Uživatel nenalezen.';
  end if;
  return t;
end $$;

-- ---------- přátelé ----------
create or replace function public.send_friend_request(p_to uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  f public.friendships;
  who record;
  L text;
begin
  if p_to = me then raise exception 'Sám sobě žádost poslat nejde.'; end if;
  if not public._social_ready(p_to) or public._blocked(me, p_to) then raise exception 'Uživatel nenalezen.'; end if;
  select * into f from public.friendships
   where least(requester, addressee) = least(me, p_to) and greatest(requester, addressee) = greatest(me, p_to)
   for update;
  if found then
    if f.status = 'accepted' then return 'friend'; end if;
    if f.requester = me then return 'outgoing'; end if;              -- čeká, nebo ji druhý odmítl (neprozrazujeme)
    if f.status = 'pending' then                                       -- druhý už poslal žádost mně → přijmout
      perform public.respond_friend_request(p_to, true);
      return 'friend';
    end if;
    -- dřív jsem jeho žádost odmítl/a, teď ho chci přidat já
    delete from public.friendships where requester = p_to and addressee = me;
  end if;
  if (select count(*) from public.friendships where requester = me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Moc žádostí najednou – zkus to zítra.';
  end if;
  insert into public.friendships (requester, addressee) values (me, p_to);
  select name, nick into who from public.profiles where id = me;
  select coalesce(lang, 'cs') into L from public.profiles where id = p_to;
  perform public._notify(p_to, 'friends',
    public._l(L, 'Nová žádost o přátelství', 'New friend request', 'Новий запит у друзі', 'Новая заявка в друзья'),
    who.name || ' (@' || who.nick || ')', '/person/' || me);
  return 'outgoing';
end $$;

create or replace function public.respond_friend_request(p_from uuid, p_accept boolean)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  who record;
  L text;
begin
  update public.friendships
     set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
   where requester = p_from and addressee = me and status = 'pending';
  if not found then raise exception 'Žádost nenalezena.'; end if;
  if p_accept then
    select name, nick into who from public.profiles where id = me;
    select coalesce(lang, 'cs') into L from public.profiles where id = p_from;
    perform public._notify(p_from, 'friends',
      public._l(L, 'Žádost přijata 🤝', 'Friend request accepted 🤝', 'Запит прийнято 🤝', 'Заявка принята 🤝'),
      who.name || ' (@' || who.nick || ')', '/person/' || me);
    return 'friend';
  end if;
  return 'none';
end $$;

-- Zrušit vlastní čekající žádost (odmítnutou nechat – jinak by šla posílat pořád znovu)
create or replace function public.cancel_friend_request(p_to uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  delete from public.friendships where requester = me and addressee = p_to and status = 'pending';
end $$;

create or replace function public.unfriend(p_other uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  delete from public.friendships
   where least(requester, addressee) = least(me, p_other) and greatest(requester, addressee) = greatest(me, p_other)
     and status = 'accepted';
end $$;

-- Přátelé a žádosti (příchozí, odeslané)
create or replace function public.my_friends()
returns table (id uuid, nick text, name text, relation text, since timestamptz, xp int)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  return query
    select p.id, p.nick, p.name, public._relation(me, p.id), coalesce(f.responded_at, f.created_at),
           case when public._can_see(me, p.id, 'level') and public.module_on('gamification', p.id)
                then (public._xp(p.id) ->> 'total')::int end
      from public.friendships f
      join public.profiles p on p.id = case when f.requester = me then f.addressee else f.requester end
     where (f.requester = me or f.addressee = me)
       and (f.status in ('accepted', 'pending') or (f.status = 'declined' and f.requester = me))
       and public._social_ready(p.id)
       and not public._blocked(me, p.id)
     order by p.nick;
end $$;

-- ---------- profil člověka ----------
create or replace function public.person_profile(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  p public.profiles;
  rel text;
  out jsonb;
  game boolean;
begin
  select * into p from public.profiles where id = p_id;
  if not found or (p_id <> me and (not public._social_ready(p_id) or public._blocked(me, p_id))) then
    raise exception 'Profil není dostupný.';
  end if;
  rel := public._relation(me, p_id);
  game := public.module_on('gamification', p_id);
  out := jsonb_build_object(
    'id', p.id, 'nick', p.nick, 'name', p.name, 'about', p.about, 'relation', rel,
    'friend_code', case when rel = 'me' then p.friend_code end,
    'privacy', case when rel = 'me' then p.privacy end,
    'discoverable', case when rel = 'me' then p.discoverable end,
    'friends', (select count(*) from public.friendships f
                 where (f.requester = p_id or f.addressee = p_id) and f.status = 'accepted'),
    'hidden', (select coalesce(jsonb_agg(k), '[]'::jsonb) from unnest(array['level', 'badges', 'workouts', 'weight']) k
                where not public._can_see(me, p_id, k)));

  if game and public._can_see(me, p_id, 'level') then
    out := out || jsonb_build_object('xp', public._xp(p_id));
  end if;

  if game and public._can_see(me, p_id, 'badges') then
    out := out || jsonb_build_object('badges', (
      select coalesce(jsonb_agg(jsonb_build_object('key', key, 'tier', tier, 'earned_at', earned_at,
               'tiers', (select count(*) from public.achievement_tiers t where t.key = b.key)) order by earned_at desc), '[]'::jsonb)
        from (select key, max(tier) as tier, max(earned_at) as earned_at
                from public.achievements_earned
               where client_id = p_id and key not in ('kudos', 'goal_done', 'challenge')
               group by key) b));
  end if;

  if public._can_see(me, p_id, 'workouts') then
    out := out || jsonb_build_object('workouts', jsonb_build_object(
      'total', (select count(*) from public.workouts where client_id = p_id),
      'last30', (select count(*) from public.workouts where client_id = p_id and date > current_date - 30),
      'recent', (select coalesce(jsonb_agg(r order by r.date desc), '[]'::jsonb) from (
                   select w.date, w.title, jsonb_array_length(w.exercises) as exercises,
                          (select coalesce(sum(coalesce((e ->> 'sets')::numeric, 0) * coalesce((e ->> 'reps')::numeric, 0)
                                               * coalesce((e ->> 'weight')::numeric, 0)), 0)
                             from jsonb_array_elements(w.exercises) e) as tonnage
                     from public.workouts w where w.client_id = p_id
                    order by w.date desc, w.created_at desc limit 5) r),
      'records', (select coalesce(jsonb_agg(r order by r.weight desc), '[]'::jsonb) from (
                    select distinct on (lower(e ->> 'name')) e ->> 'name' as name,
                           (e ->> 'weight')::numeric as weight, (e ->> 'reps')::int as reps, w.date
                      from public.workouts w, jsonb_array_elements(w.exercises) e
                     where w.client_id = p_id and coalesce((e ->> 'weight')::numeric, 0) > 0
                     order by lower(e ->> 'name'), (e ->> 'weight')::numeric desc, w.date
                  ) r limit 6)));
  end if;

  if public._can_see(me, p_id, 'weight') then
    out := out || jsonb_build_object('weight', (
      select jsonb_build_object('latest', (array_agg(weight order by date desc))[1],
                                'date', max(date),
                                'first', (array_agg(weight order by date))[1],
                                'target', p.target_weight)
        from public.measurements where client_id = p_id));
  end if;
  return out;
end $$;

-- ---------- blokování a nahlášení ----------
create or replace function public.block_user(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if p_id = me then return; end if;
  insert into public.blocks (blocker_id, blocked_id) values (me, p_id) on conflict do nothing;
  delete from public.friendships
   where least(requester, addressee) = least(me, p_id) and greatest(requester, addressee) = greatest(me, p_id);
end $$;

create or replace function public.unblock_user(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  delete from public.blocks where blocker_id = me and blocked_id = p_id;
end $$;

create or replace function public.my_blocks()
returns table (id uuid, nick text, name text)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  return query select p.id, p.nick, p.name from public.blocks b join public.profiles p on p.id = b.blocked_id
                where b.blocker_id = me order by b.created_at desc;
end $$;

create or replace function public.report_user(p_id uuid, p_reason text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if p_reason is null or p_reason not in ('spam', 'harassment', 'inappropriate', 'fake', 'other') then
    raise exception 'Vyber důvod nahlášení.';
  end if;
  if not exists (select 1 from public.profiles where id = p_id) or p_id = me then raise exception 'Uživatel nenalezen.'; end if;
  if exists (select 1 from public.reports where reporter_id = me and target_user = p_id and status = 'open') then
    return;                                                             -- už nahlášeno, čeká na vyřízení
  end if;
  if (select count(*) from public.reports where reporter_id = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Moc nahlášení najednou – zkus to zítra.';
  end if;
  insert into public.reports (reporter_id, target_user, target_kind, target_id, reason, note)
  values (me, p_id, 'user', p_id, p_reason, nullif(left(trim(coalesce(p_note, '')), 500), ''));
end $$;

-- ---------- oprávnění ----------
revoke execute on function public._social_ready(uuid), public._blocked(uuid, uuid), public._relation(uuid, uuid),
  public._can_see(uuid, uuid, text), public._require_social(), public._check_nick(text, uuid), public._new_friend_code()
  from public, anon, authenticated;

revoke execute on function public.nick_free(text), public.social_join(text, boolean),
  public.update_social_profile(text, text, jsonb, boolean), public.search_people(text), public.person_by_code(text),
  public.send_friend_request(uuid), public.respond_friend_request(uuid, boolean), public.cancel_friend_request(uuid),
  public.unfriend(uuid), public.my_friends(), public.person_profile(uuid), public.block_user(uuid),
  public.unblock_user(uuid), public.my_blocks(), public.report_user(uuid, text, text)
  from public, anon;
grant execute on function public.nick_free(text), public.social_join(text, boolean),
  public.update_social_profile(text, text, jsonb, boolean), public.search_people(text), public.person_by_code(text),
  public.send_friend_request(uuid), public.respond_friend_request(uuid, boolean), public.cancel_friend_request(uuid),
  public.unfriend(uuid), public.my_friends(), public.person_profile(uuid), public.block_user(uuid),
  public.unblock_user(uuid), public.my_blocks(), public.report_user(uuid, text, text)
  to authenticated;
