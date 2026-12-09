-- Fáze 7b (2. část): „Hledám parťáka“ – inzerát ve skupině (bez přesné polohy), „Mám zájem“ → autor vidí zájemce.
-- Psát si pak můžou až jako přátelé (zprávy jsou jen mezi přáteli). Vše přes funkce.

create table if not exists public.partner_ads (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  activity   text not null check (activity in ('gym', 'run', 'bike', 'swim', 'home', 'calisthenics', 'other')),
  days       int[] not null default '{}' check (days <@ array[1, 2, 3, 4, 5, 6, 7]),   -- 1 = pondělí
  times      text[] not null default '{}' check (times <@ array['morning', 'afternoon', 'evening']),
  place      text check (place is null or length(place) <= 60),               -- město / čtvrť, nikdy adresa
  level      text not null default 'any' check (level in ('beginner', 'intermediate', 'advanced', 'any')),
  note       text check (note is null or length(note) <= 300),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  closed_at  timestamptz
);
create index if not exists partner_ads_group_idx on public.partner_ads (group_id, created_at desc);
create table if not exists public.partner_interest (
  ad_id      uuid not null references public.partner_ads (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  note       text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  primary key (ad_id, user_id)
);
alter table public.partner_ads enable row level security;
alter table public.partner_interest enable row level security;
revoke all on public.partner_ads, public.partner_interest from anon, authenticated;

create or replace function public._partner_row(p_me uuid, a public.partner_ads)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'group_id', a.group_id, 'activity', a.activity, 'days', to_jsonb(a.days), 'times', to_jsonb(a.times),
    'place', a.place, 'level', a.level, 'note', a.note, 'created_at', a.created_at, 'expires_at', a.expires_at,
    'author', jsonb_build_object('id', p.id, 'name', p.name, 'nick', p.nick, 'avatar', p.avatar_path),
    'mine', a.author_id = p_me,
    'interested', (select count(*) from public.partner_interest i where i.ad_id = a.id),
    'my_interest', exists (select 1 from public.partner_interest i where i.ad_id = a.id and i.user_id = p_me),
    'can_close', a.author_id = p_me or public._is_group_admin(a.group_id, p_me))
  from public.profiles p where p.id = a.author_id;
$$;

-- Inzeráty ve skupině (platné, nezavřené, bez zablokovaných)
create or replace function public.partner_list(p_group uuid)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  if not public._group_visible(p_group, me) then raise exception 'Skupina nenalezena.'; end if;
  return query
    select public._partner_row(me, a) from public.partner_ads a
     where a.group_id = p_group and a.closed_at is null and a.expires_at > now()
       and public._social_ready(a.author_id) and not public._blocked(me, a.author_id)
     order by a.created_at desc limit 50;
end $$;

create or replace function public.partner_create(p_group uuid, p_activity text, p_days int[], p_times text[], p_place text, p_level text, p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  id uuid;
begin
  if public._group_role(p_group, me) is null then raise exception 'Inzerát může dát jen člen skupiny.'; end if;
  if p_activity is null or p_activity not in ('gym', 'run', 'bike', 'swim', 'home', 'calisthenics', 'other') then raise exception 'Vyber, co chceš dělat.'; end if;
  if (select count(*) from public.partner_ads where author_id = me and closed_at is null and expires_at > now()) >= 3 then
    raise exception 'Otevřené můžeš mít nejvýš 3 inzeráty – nějaký uzavři.';
  end if;
  insert into public.partner_ads (group_id, author_id, activity, days, times, place, level, note)
  values (p_group, me, p_activity,
          coalesce((select array_agg(distinct d order by d) from unnest(p_days) d where d between 1 and 7), '{}'),
          coalesce((select array_agg(distinct t) from unnest(p_times) t where t in ('morning', 'afternoon', 'evening')), '{}'),
          public._clean_text(p_place, 60),
          case when p_level in ('beginner', 'intermediate', 'advanced') then p_level else 'any' end,
          public._clean_text(p_note, 300))
  returning partner_ads.id into id;
  return id;
end $$;

-- Uzavřít (autor nebo správce skupiny)
create or replace function public.partner_close(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  a public.partner_ads;
begin
  select * into a from public.partner_ads where id = p_id;
  if not found or not (a.author_id = me or public._is_group_admin(a.group_id, me)) then raise exception 'Inzerát nenalezen.'; end if;
  update public.partner_ads set closed_at = now() where id = p_id and closed_at is null;
end $$;

-- „Mám zájem“ (s krátkou poznámkou); znovu = zrušit zájem
create or replace function public.partner_interest_toggle(p_id uuid, p_note text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  a public.partner_ads;
  who text;
  L text;
begin
  select * into a from public.partner_ads where id = p_id;
  if not found or a.closed_at is not null or a.expires_at <= now() or not public._group_visible(a.group_id, me)
     or public._blocked(me, a.author_id) then
    raise exception 'Inzerát nenalezen.';
  end if;
  if a.author_id = me then raise exception 'Na vlastní inzerát reagovat nejde.'; end if;
  delete from public.partner_interest where ad_id = p_id and user_id = me;
  if found then return false; end if;
  if (select count(*) from public.partner_interest where user_id = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Moc reakcí najednou – zkus to zítra.';
  end if;
  insert into public.partner_interest (ad_id, user_id, note) values (p_id, me, public._clean_text(p_note, 200));
  select name into who from public.profiles where id = me;
  select coalesce(lang, 'cs') into L from public.profiles where id = a.author_id;
  perform public._notify(a.author_id, 'social',
    public._l(L, 'Někdo chce trénovat s tebou', 'Someone wants to train with you', 'Хтось хоче тренуватися з тобою', 'Кто-то хочет тренироваться с тобой'),
    who, '/group/' || a.group_id);
  return true;
end $$;

-- Zájemci o můj inzerát (jen autor)
create or replace function public.partner_interested(p_id uuid)
returns table (id uuid, name text, nick text, avatar text, note text, created_at timestamptz, relation text)
language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := public._require_social();
begin
  if not exists (select 1 from public.partner_ads a where a.id = p_id and a.author_id = v_me) then raise exception 'Inzerát nenalezen.'; end if;
  return query
    select p.id, p.name, p.nick, p.avatar_path, i.note, i.created_at, public._relation(v_me, p.id)
      from public.partner_interest i join public.profiles p on p.id = i.user_id
     where i.ad_id = p_id and public._social_ready(p.id) and not public._blocked(v_me, p.id)
     order by i.created_at;
end $$;

revoke execute on function public._partner_row(uuid, public.partner_ads) from public, anon, authenticated;
revoke execute on function public.partner_list(uuid), public.partner_create(uuid, text, int[], text[], text, text, text),
  public.partner_close(uuid), public.partner_interest_toggle(uuid, text), public.partner_interested(uuid) from public, anon;
grant execute on function public.partner_list(uuid), public.partner_create(uuid, text, int[], text[], text, text, text),
  public.partner_close(uuid), public.partner_interest_toggle(uuid, text), public.partner_interested(uuid) to authenticated;
