-- Účty posiloven, fáze 2 (15. 12. 2026, `docs/ucty-posiloven.md`): tým posilovny a novinky.
-- Tým: majitel zve správce a trenéry, správce zve trenéry; pozvaný musí pozvánku přijmout (`gym_staff_invites`).
-- Trenéry posilovny vidí všichni v jejím detailu. Novinky (`gym_news`) píše majitel nebo správce ověřené posilovny,
-- vidí je každý v detailu posilovny a lidé, kteří ji mají jako svou, dostanou push a řádek na Přehledu.
-- Novinky jde nahlásit (`report_content('gym_news', …)`) a moderátor je může skrýt.

create table if not exists public.gym_staff_invites (
  gym_id     uuid not null references public.gyms (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       text not null check (role in ('manager', 'trainer')),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (gym_id, user_id)
);
create index if not exists gym_staff_invites_user_fk_idx on public.gym_staff_invites (user_id);
create index if not exists gym_staff_invites_invited_by_fk_idx on public.gym_staff_invites (invited_by);

create table if not exists public.gym_news (
  id            uuid primary key default gen_random_uuid(),
  gym_id        uuid not null references public.gyms (id) on delete cascade,
  author_id     uuid references public.profiles (id) on delete set null,
  title         text not null check (char_length(title) between 2 and 80),
  body          text check (body is null or char_length(body) <= 1000),
  hidden_at     timestamptz,
  hidden_reason text,
  created_at    timestamptz not null default now()
);
create index if not exists gym_news_gym_idx on public.gym_news (gym_id, created_at desc);
create index if not exists gym_news_author_fk_idx on public.gym_news (author_id);

alter table public.gym_staff_invites enable row level security;
alter table public.gym_news enable row level security;
revoke all on public.gym_staff_invites, public.gym_news from anon, authenticated;

alter table public.reports drop constraint if exists reports_target_kind_check;
alter table public.reports add constraint reports_target_kind_check
  check (target_kind in ('user', 'post', 'comment', 'message', 'group', 'gym_news'));

-- ---------- pomocné ----------
create or replace function public._gym_manager(p_gym uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public._gym_role(p_gym, p_user) in ('owner', 'manager'), false);
$$;
revoke execute on function public._gym_manager(uuid, uuid) from public, anon, authenticated;

create or replace function public._person_mini(p public.profiles)
returns jsonb language sql stable as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'nick', p.nick, 'avatar', p.avatar_path);
$$;

-- ---------- tým ----------
-- Všichni vidí trenéry posilovny. Majitel a správce navíc celý tým a čekající pozvánky.
create or replace function public.gym_team(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  mgr boolean := public._gym_manager(p_gym, me);
begin
  if not public.module_on('clubs', me) then return jsonb_build_object('staff', '[]'::jsonb, 'invites', '[]'::jsonb, 'can_manage', false); end if;
  return jsonb_build_object(
    'staff', coalesce((select jsonb_agg(public._person_mini(p) || jsonb_build_object('role', s.role)
                                        order by case s.role when 'owner' then 0 when 'manager' then 1 else 2 end, p.name)
                         from public.gym_staff s join public.profiles p on p.id = s.user_id
                        where s.gym_id = p_gym and (mgr or s.role = 'trainer') and not public._blocked(me, p.id)), '[]'::jsonb),
    'invites', case when mgr then coalesce((select jsonb_agg(public._person_mini(p) || jsonb_build_object('role', i.role, 'created_at', i.created_at) order by i.created_at)
                                              from public.gym_staff_invites i join public.profiles p on p.id = i.user_id
                                             where i.gym_id = p_gym), '[]'::jsonb) else '[]'::jsonb end,
    'can_manage', mgr,
    'my_role', public._gym_role(p_gym, me));
end $$;

create or replace function public.gym_staff_invite(p_gym uuid, p_nick text, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  my_role text := public._gym_role(p_gym, me);
  target public.profiles;
  gname text;
begin
  if my_role is null or my_role = 'trainer' then raise exception 'Tým posilovny spravuje jen její majitel nebo správce.'; end if;
  if p_role is null or p_role not in ('manager', 'trainer') then raise exception 'Vyber roli.'; end if;
  if p_role = 'manager' and my_role <> 'owner' then raise exception 'Správce může přidat jen majitel.'; end if;
  select * into target from public.profiles where lower(nick) = lower(regexp_replace(coalesce(p_nick, ''), '^@|\s', '', 'g'));
  if not found or not public._social_ready(target.id) or public._blocked(me, target.id) then
    raise exception 'Člověka s touhle přezdívkou jsme v komunitě nenašli.';
  end if;
  if target.id = me then raise exception 'Sebe pozvat nejde.'; end if;
  if exists (select 1 from public.gym_staff where gym_id = p_gym and user_id = target.id) then raise exception 'Už je v týmu.'; end if;
  if (select count(*) from public.gym_staff_invites where gym_id = p_gym) >= 20 then raise exception 'Čekat může nejvýš 20 pozvánek.'; end if;
  insert into public.gym_staff_invites (gym_id, user_id, role, invited_by) values (p_gym, target.id, p_role, me)
    on conflict (gym_id, user_id) do update set role = excluded.role, invited_by = me, created_at = now();
  select name into gname from public.gyms where id = p_gym;
  perform public._notify(target.id, 'clubs',
    public._l(coalesce(target.lang, 'cs'), 'Pozvánka do týmu', 'Team invitation', 'Запрошення до команди', 'Приглашение в команду'),
    case p_role when 'manager'
      then public._l(coalesce(target.lang, 'cs'), gname || ': správce posilovny', gname || ': gym manager', gname || ': адміністратор залу', gname || ': администратор зала')
      else public._l(coalesce(target.lang, 'cs'), gname || ': trenér/ka', gname || ': trainer', gname || ': тренер', gname || ': тренер') end,
    '/settings?part=profil');
end $$;

create or replace function public.gym_invite_cancel(p_gym uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public._gym_manager(p_gym, auth.uid()) then raise exception 'Tým posilovny spravuje jen její majitel nebo správce.'; end if;
  delete from public.gym_staff_invites where gym_id = p_gym and user_id = p_user;
end $$;

create or replace function public.gym_invite_answer(p_gym uuid, p_ok boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  inv public.gym_staff_invites;
begin
  delete from public.gym_staff_invites where gym_id = p_gym and user_id = me returning * into inv;
  if inv.gym_id is null then raise exception 'Pozvánka nenalezena.'; end if;
  if p_ok then
    insert into public.gym_staff (gym_id, user_id, role, added_by) values (p_gym, me, inv.role, inv.invited_by)
      on conflict (gym_id, user_id) do nothing;
  end if;
end $$;

-- Odebrat z týmu: majitel kohokoli (sebe jen když zůstane jiný majitel), správce trenéry, každý sám sebe (odejít).
create or replace function public.gym_staff_remove(p_gym uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  my_role text := public._gym_role(p_gym, me);
  their text := public._gym_role(p_gym, p_user);
begin
  if their is null then raise exception 'Člověk v týmu není.'; end if;
  if not (p_user = me or my_role = 'owner' or (my_role = 'manager' and their = 'trainer')) then
    raise exception 'Tohohle člověka z týmu odebrat nemůžeš.';
  end if;
  if their = 'owner' and (select count(*) from public.gym_staff where gym_id = p_gym and role = 'owner') = 1 then
    raise exception 'Posilovna musí mít majitele. Napiš nám, kdyby se měnil.';
  end if;
  delete from public.gym_staff where gym_id = p_gym and user_id = p_user;
end $$;

-- ---------- novinky ----------
create or replace function public._gym_news_row(p_me uuid, n public.gym_news)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', n.id, 'gym_id', n.gym_id, 'title', n.title, 'body', n.body, 'created_at', n.created_at,
    'author', (select public._person_mini(p) from public.profiles p where p.id = n.author_id),
    'can_delete', n.author_id = p_me or public._gym_manager(n.gym_id, p_me));
$$;
revoke execute on function public._gym_news_row(uuid, public.gym_news) from public, anon, authenticated;

create or replace function public.gym_news_list(p_gym uuid, p_before timestamptz default null)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_gyms();
begin
  if not public.module_on('clubs', me) then return; end if;
  return query
    select public._gym_news_row(me, n) from public.gym_news n
     where n.gym_id = p_gym and n.hidden_at is null and (p_before is null or n.created_at < p_before)
     order by n.created_at desc limit 20;
end $$;

create or replace function public.gym_news_create(p_gym uuid, p_title text, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  t text := public._clean_opt(p_title, 80);
  b text := public._clean_opt(p_body, 1000);
  gname text;
  id_ uuid;
  r record;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Novinky píše majitel nebo správce posilovny.'; end if;
  if not public._gym_verified(p_gym) then raise exception 'Novinky může psát jen ověřená posilovna.'; end if;
  if t is null or char_length(t) < 2 then raise exception 'Napiš nadpis novinky.'; end if;
  if (select count(*) from public.gym_news where gym_id = p_gym and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Za den jdou zveřejnit nejvýš 3 novinky.';
  end if;
  insert into public.gym_news (gym_id, author_id, title, body) values (p_gym, me, t, b) returning id into id_;
  select name into gname from public.gyms where id = p_gym;
  -- lidé, kteří ji mají jako svou (a mají modul zapnutý; `_notify` hlídá jejich nastavení upozornění)
  for r in select p.id from public.profiles p
            where p.home_gym = p_gym and p.id <> me and public.module_on('clubs', p.id) and public._social_ready(p.id)
              and not public._blocked(me, p.id) loop
    perform public._notify(r.id, 'gym_news', gname, t, '/gym/' || p_gym);
  end loop;
  return id_;
end $$;

create or replace function public.gym_news_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  delete from public.gym_news n where n.id = p_id and (n.author_id = me or public._gym_manager(n.gym_id, me));
  if not found then raise exception 'Novinka nenalezena.'; end if;
end $$;

-- Přehled: nejnovější novinka z mé posilovny (14 dní)
create or replace function public.my_gym_news()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) or not public.module_on('social', me) then return null; end if;
  return (select jsonb_build_object('id', n.id, 'title', n.title, 'created_at', n.created_at,
                                    'gym', jsonb_build_object('id', g.id, 'name', g.name))
            from public.profiles p join public.gyms g on g.id = p.home_gym join public.gym_news n on n.gym_id = g.id
           where p.id = me and n.hidden_at is null and n.created_at > now() - interval '14 days'
             and (n.author_id is null or not public._blocked(me, n.author_id))
           order by n.created_at desc limit 1);
end $$;

-- posilovny, které spravuji, moje žádosti a pozvánky do týmu
create or replace function public.my_gyms()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) or not public.module_on('social', me) then
    return jsonb_build_object('staff', '[]'::jsonb, 'claims', '[]'::jsonb, 'invites', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area), 'role', s.role,
                                                           'verified', public._gym_verified(g.id)) order by g.name)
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

-- ---------- nahlášení a moderování (přidán druh gym_news) ----------
create or replace function public.report_content(p_kind text, p_id uuid, p_reason text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  target uuid;
begin
  if p_reason is null or p_reason not in ('spam', 'harassment', 'inappropriate', 'fake', 'other') then
    raise exception 'Vyber důvod nahlášení.';
  end if;
  if p_kind = 'post' then
    select author_id into target from public.posts where id = p_id;
  elsif p_kind = 'comment' then
    select author_id into target from public.post_comments where id = p_id;
  elsif p_kind = 'message' then
    select m.sender_id into target
      from public.dm_messages m join public.dm_threads t on t.id = m.thread_id
     where m.id = p_id and me in (t.user_a, t.user_b) and m.deleted_at is null;
  elsif p_kind = 'group' then
    if public._group_visible(p_id, me) then select owner_id into target from public.groups where id = p_id; end if;
  elsif p_kind = 'gym_news' then
    select coalesce(n.author_id, (select s.user_id from public.gym_staff s where s.gym_id = n.gym_id and s.role = 'owner' limit 1))
      into target from public.gym_news n where n.id = p_id and n.hidden_at is null;
  else
    raise exception 'Neznámý obsah.';
  end if;
  if target is null or target = me then raise exception 'Obsah nenalezen.'; end if;
  if exists (select 1 from public.reports where reporter_id = me and target_kind = p_kind and target_id = p_id and status = 'open') then
    return;
  end if;
  if (select count(*) from public.reports where reporter_id = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Moc nahlášení najednou – zkus to zítra.';
  end if;
  insert into public.reports (reporter_id, target_user, target_kind, target_id, reason, note)
  values (me, target, p_kind, p_id, p_reason, nullif(left(trim(coalesce(p_note, '')), 500), ''));
end $$;

create or replace function public.mod_queue()
returns table (target_kind text, target_id uuid, target_user uuid, nick text, name text, content text,
               reasons text[], notes text[], reports int, first_at timestamptz, banned boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return query
    select r.target_kind, r.target_id, r.target_user, a.nick, a.name,
           case r.target_kind
             when 'post' then (select coalesce(p.body, '') || case when p.kind <> 'text' then ' [' || p.kind || ': ' || coalesce(p.ref ->> 'title', p.ref ->> 'key', '') || ']' else '' end
                                 from public.posts p where p.id = r.target_id)
             when 'comment' then (select c.body from public.post_comments c where c.id = r.target_id)
             when 'message' then (select coalesce(m.body, '(smazaná zpráva)') from public.dm_messages m where m.id = r.target_id)
             when 'group' then (select g.name || coalesce(' – ' || g.about, '') from public.groups g where g.id = r.target_id)
             when 'gym_news' then (select '[' || g.name || '] ' || n.title || coalesce(' – ' || n.body, '')
                                     from public.gym_news n join public.gyms g on g.id = n.gym_id where n.id = r.target_id)
             else (select coalesce('@' || u.nick, '') || coalesce(' – ' || u.about, '') from public.profiles u where u.id = r.target_user) end,
           array_agg(distinct r.reason), array_remove(array_agg(r.note), null), count(*)::int, min(r.created_at),
           a.banned_at is not null
      from public.reports r left join public.profiles a on a.id = r.target_user
     where r.status = 'open'
     group by r.target_kind, r.target_id, r.target_user, a.nick, a.name, a.banned_at
     order by min(r.created_at);
end $$;

create or replace function public.mod_resolve(p_kind text, p_id uuid, p_action text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_admin();
  target uuid;
  why text := nullif(trim(coalesce(p_reason, '')), '');
  L text;
begin
  if p_action not in ('dismiss', 'hide', 'ban') then raise exception 'Neznámá akce.'; end if;
  select target_user into target from public.reports
   where target_kind = p_kind and target_id = p_id and status = 'open' limit 1;
  if p_action = 'ban' and target is not null and public._admin_level(target) = 'owner' then
    raise exception 'Hlavního admina zablokovat nejde.';
  end if;
  if p_action = 'hide' then
    if p_kind = 'post' then
      update public.posts set hidden_at = now(), hidden_reason = why where id = p_id;
    elsif p_kind = 'comment' then
      update public.post_comments set hidden_at = now(), hidden_reason = why where id = p_id;
    elsif p_kind = 'message' then
      update public.dm_messages set hidden_at = now(), hidden_reason = why where id = p_id;
      update public.dm_threads set last_at = last_at where id = (select thread_id from public.dm_messages where id = p_id);
    elsif p_kind = 'group' then
      update public.groups set hidden_at = now() where id = p_id;
    elsif p_kind = 'gym_news' then
      update public.gym_news set hidden_at = now(), hidden_reason = why where id = p_id;
    end if;
  elsif p_action = 'ban' and target is not null then
    update public.profiles set banned_at = now() where id = target;
  end if;
  update public.reports
     set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end,
         resolution = p_action || coalesce(': ' || why, ''), resolved_at = now()
   where target_kind = p_kind and target_id = p_id and status = 'open';
  if p_action in ('hide', 'ban') and target is not null then
    select coalesce(lang, 'cs') into L from public.profiles where id = target;
    perform public._notify(target, 'social',
      case p_action when 'hide' then public._l(L, 'Obsah skrytý moderátorem', 'Content hidden by a moderator', 'Вміст приховано модератором', 'Контент скрыт модератором')
                    else public._l(L, 'Účet v komunitě zablokovaný', 'Community account blocked', 'Акаунт у спільноті заблоковано', 'Аккаунт в сообществе заблокирован') end,
      coalesce(why, public._l(L, 'Porušení pravidel komunity.', 'Breach of the community rules.', 'Порушення правил спільноти.', 'Нарушение правил сообщества.')),
      '/friends');
  end if;
end $$;

revoke execute on function public.gym_team(uuid), public.gym_staff_invite(uuid, text, text), public.gym_invite_cancel(uuid, uuid),
  public.gym_invite_answer(uuid, boolean), public.gym_staff_remove(uuid, uuid), public.gym_news_list(uuid, timestamptz),
  public.gym_news_create(uuid, text, text), public.gym_news_delete(uuid), public.my_gym_news(), public.my_gyms() from public, anon;
grant execute on function public.gym_team(uuid), public.gym_staff_invite(uuid, text, text), public.gym_invite_cancel(uuid, uuid),
  public.gym_invite_answer(uuid, boolean), public.gym_staff_remove(uuid, uuid), public.gym_news_list(uuid, timestamptz),
  public.gym_news_create(uuid, text, text), public.gym_news_delete(uuid), public.my_gym_news(), public.my_gyms() to authenticated;
