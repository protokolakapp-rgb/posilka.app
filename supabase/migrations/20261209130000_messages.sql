-- Fáze 5b (modul Sociální síť): soukromé zprávy mezi přáteli – jen text a emoji, jen 1 : 1.
-- Psát si můžou jen přátelé (rozhodnutí Nezmy), blokování psaní zastaví, zprávu jde nahlásit.
-- Živé doručení: aplikace odebírá přes Supabase Realtime změny řádků dm_threads (bez obsahu zpráv)
-- a nové zprávy si pak načte funkcí dm_messages. Obsah zpráv z aplikace přímo číst nejde.

create table if not exists public.dm_threads (
  id          uuid primary key default gen_random_uuid(),
  user_a      uuid not null references public.profiles (id) on delete cascade,
  user_b      uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  last_at     timestamptz,                        -- poslední zpráva
  a_read_at   timestamptz,                        -- do kdy má přečteno user_a
  b_read_at   timestamptz,
  a_cleared_at timestamptz,                       -- „Smazat konverzaci“ u sebe: starší zprávy už neuvidí
  b_cleared_at timestamptz,
  check (user_a < user_b),
  unique (user_a, user_b)
);
create index if not exists dm_threads_b_idx on public.dm_threads (user_b);

create table if not exists public.dm_messages (
  id            uuid primary key default gen_random_uuid(),
  thread_id     uuid not null references public.dm_threads (id) on delete cascade,
  sender_id     uuid not null references public.profiles (id) on delete cascade,
  body          text,
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz,                      -- smazal odesílatel (text se zahodí)
  hidden_at     timestamptz,                      -- skryl moderátor
  hidden_reason text,
  check (deleted_at is not null or length(body) between 1 and 2000)
);
create index if not exists dm_messages_thread_idx on public.dm_messages (thread_id, created_at desc);
create index if not exists dm_messages_sender_idx on public.dm_messages (sender_id, created_at desc);

alter table public.dm_threads  enable row level security;
alter table public.dm_messages enable row level security;
revoke all on public.dm_threads, public.dm_messages from anon, authenticated;

-- Realtime: účastník smí „vidět“ svůj řádek konverzace (jen id a časy, žádný text)
grant select on public.dm_threads to authenticated;
drop policy if exists dm_threads_select on public.dm_threads;
create policy dm_threads_select on public.dm_threads for select to authenticated
  using (auth.uid() in (user_a, user_b));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'dm_threads') then
    alter publication supabase_realtime add table public.dm_threads;
  end if;
end $$;

-- ---------- pomocné ----------
create or replace function public._dm_thread_for(p_thread uuid, p_me uuid)
returns public.dm_threads language plpgsql stable security definer set search_path = public as $$
declare t public.dm_threads;
begin
  select * into t from public.dm_threads where id = p_thread and p_me in (user_a, user_b);
  if not found then raise exception 'Konverzace nenalezena.'; end if;
  return t;
end $$;

create or replace function public._dm_other(t public.dm_threads, p_me uuid)
returns uuid language sql immutable as $$
  select case when t.user_a = p_me then t.user_b else t.user_a end;
$$;

-- Proč teď nejde psát (null = jde)
create or replace function public._dm_block_reason(p_me uuid, p_other uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when public._blocked(p_me, p_other) then 'blocked'
    when not public._social_ready(p_other) then 'away'
    when public._relation(p_me, p_other) <> 'friend' then 'not_friends'
    else null end;
$$;

create or replace function public._dm_reason_text(p_reason text)
returns text language sql immutable as $$
  select case p_reason
    when 'blocked' then 'S tímhle člověkem si psát nejde.'
    when 'away' then 'Tenhle člověk teď komunitu nepoužívá.'
    when 'not_friends' then 'Psát si můžete, jen když jste přátelé.'
    else null end;
$$;

-- ---------- konverzace ----------
-- Otevře (nebo založí) konverzaci s přítelem
create or replace function public.dm_open(p_user uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  a uuid := least(me, p_user);
  b uuid := greatest(me, p_user);
  why text;
  tid uuid;
begin
  if p_user is null or p_user = me then raise exception 'Uživatel nenalezen.'; end if;
  why := public._dm_block_reason(me, p_user);
  if why = 'blocked' or (why = 'away' and not exists (select 1 from public.profiles where id = p_user)) then
    raise exception 'Uživatel nenalezen.';
  end if;
  select id into tid from public.dm_threads where user_a = a and user_b = b;
  if tid is not null then return tid; end if;
  if why is not null then raise exception '%', public._dm_reason_text(why); end if;
  insert into public.dm_threads (user_a, user_b) values (a, b)
    on conflict (user_a, user_b) do update set user_a = excluded.user_a
    returning id into tid;
  return tid;
end $$;

-- Seznam konverzací (nejnovější první); zablokovaní se neukazují
create or replace function public.dm_threads()
returns table (id uuid, other uuid, name text, nick text, avatar text, last_body text, last_mine boolean,
               last_removed boolean, last_at timestamptz, unread int, can_write boolean)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  return query
    with t as (
      select th.*, public._dm_other(th, me) as o,
             case when th.user_a = me then th.a_read_at else th.b_read_at end as my_read,
             case when th.user_a = me then th.a_cleared_at else th.b_cleared_at end as my_cleared
        from public.dm_threads th
       where me in (th.user_a, th.user_b) and th.last_at is not null)
    select t.id, t.o, p.name, p.nick, p.avatar_path,
           case when m.deleted_at is null and m.hidden_at is null then left(m.body, 120) end,
           m.sender_id = me,
           (m.deleted_at is not null or m.hidden_at is not null),
           t.last_at,
           (select count(*)::int from public.dm_messages u
             where u.thread_id = t.id and u.sender_id <> me and u.deleted_at is null and u.hidden_at is null
               and u.created_at > coalesce(t.my_read, '-infinity') and u.created_at > coalesce(t.my_cleared, '-infinity')),
           public._dm_block_reason(me, t.o) is null
      from t
      join public.profiles p on p.id = t.o
      left join lateral (select * from public.dm_messages x where x.thread_id = t.id
                          order by x.created_at desc limit 1) m on true
     where not public._blocked(me, t.o)
       and t.last_at > coalesce(t.my_cleared, '-infinity')
     order by t.last_at desc
     limit 100;
end $$;

-- Hlavička konverzace: kdo, jestli jde psát, do kdy má druhý přečteno
create or replace function public.dm_thread(p_thread uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  t public.dm_threads := public._dm_thread_for(p_thread, me);
  o uuid := public._dm_other(t, me);
  why text := public._dm_block_reason(me, o);
  p record;
begin
  if public._blocked(me, o) then raise exception 'Konverzace nenalezena.'; end if;
  select id, name, nick, avatar_path into p from public.profiles where id = o;
  return jsonb_build_object(
    'id', t.id,
    'other', jsonb_build_object('id', p.id, 'name', p.name, 'nick', p.nick, 'avatar', p.avatar_path),
    'can_write', why is null,
    'reason', why,
    'other_read_at', case when t.user_a = me then t.b_read_at else t.a_read_at end);
end $$;

-- Zprávy: starší (p_before) nebo novější (p_after) než daný čas; vrací nejnovější první
create or replace function public.dm_messages(p_thread uuid, p_before timestamptz default null,
                                              p_after timestamptz default null, p_limit int default 40)
returns table (id uuid, sender_id uuid, mine boolean, body text, created_at timestamptz, deleted boolean, hidden boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  t public.dm_threads := public._dm_thread_for(p_thread, me);
  cleared timestamptz := case when t.user_a = me then t.a_cleared_at else t.b_cleared_at end;
begin
  if public._blocked(me, public._dm_other(t, me)) then raise exception 'Konverzace nenalezena.'; end if;
  return query
    select m.id, m.sender_id, m.sender_id = me,
           case when m.deleted_at is null and m.hidden_at is null then m.body end,
           m.created_at, m.deleted_at is not null, m.hidden_at is not null
      from public.dm_messages m
     where m.thread_id = p_thread
       and m.created_at > coalesce(cleared, '-infinity')
       and (p_before is null or m.created_at < p_before)
       and (p_after is null or m.created_at > p_after)
     order by m.created_at desc
     limit least(greatest(coalesce(p_limit, 40), 1), 100);
end $$;

-- Odeslat zprávu
create or replace function public.dm_send(p_thread uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  t public.dm_threads := public._dm_thread_for(p_thread, me);
  o uuid := public._dm_other(t, me);
  why text := public._dm_block_reason(me, o);
  b text := nullif(trim(coalesce(p_body, '')), '');
  other_read timestamptz := case when t.user_a = me then t.b_read_at else t.a_read_at end;
  mid uuid;
  ts timestamptz := clock_timestamp();
  who text;
begin
  if why = 'blocked' then raise exception 'Konverzace nenalezena.'; end if;
  if why is not null then raise exception '%', public._dm_reason_text(why); end if;
  if b is null then raise exception 'Napiš zprávu.'; end if;
  if length(b) > 2000 then raise exception 'Zpráva je moc dlouhá (nejvýš 2000 znaků).'; end if;
  if (select count(*) from public.dm_messages where sender_id = me and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Moc zpráv najednou – chvilku počkej.';
  end if;
  if (select count(*) from public.dm_messages where sender_id = me and created_at > now() - interval '1 day') >= 1000 then
    raise exception 'Moc zpráv za den – zkus to zítra.';
  end if;

  -- push jen když druhý od mě nemá jinou nepřečtenou zprávu z posledních 3 minut (ať telefon nedrnčí u každé věty)
  if not exists (select 1 from public.dm_messages
                  where thread_id = p_thread and sender_id = me and deleted_at is null
                    and created_at > greatest(coalesce(other_read, '-infinity'), now() - interval '3 minutes')) then
    select name into who from public.profiles where id = me;
    perform public._notify(o, 'messages', who, left(b, 120), '/chat/' || p_thread);
  end if;

  insert into public.dm_messages (thread_id, sender_id, body, created_at) values (p_thread, me, b, ts) returning id into mid;
  update public.dm_threads
     set last_at = ts,
         a_read_at = case when user_a = me then ts else a_read_at end,
         b_read_at = case when user_b = me then ts else b_read_at end
   where id = p_thread;
  return mid;
end $$;

-- Přečteno (jen když je co číst – ať se zbytečně nepíše)
create or replace function public.dm_read(p_thread uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  t public.dm_threads := public._dm_thread_for(p_thread, me);
  mine timestamptz := case when t.user_a = me then t.a_read_at else t.b_read_at end;
begin
  if t.last_at is null or t.last_at <= coalesce(mine, '-infinity') then return; end if;
  update public.dm_threads
     set a_read_at = case when user_a = me then now() else a_read_at end,
         b_read_at = case when user_b = me then now() else b_read_at end
   where id = p_thread;
end $$;

-- Smazat vlastní zprávu (u obou; místo ní „Zpráva smazána“)
create or replace function public.dm_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  update public.dm_messages set deleted_at = now(), body = null
   where id = p_id and sender_id = me and deleted_at is null;
  if not found then raise exception 'Zpráva nenalezena.'; end if;
  -- „dotek“ konverzace: druhému se přes Realtime obnoví zprávy
  update public.dm_threads set last_at = last_at where id = (select thread_id from public.dm_messages where id = p_id);
end $$;

-- Smazat konverzaci u sebe (druhému zůstane); s novou zprávou se zase ukáže
create or replace function public.dm_clear(p_thread uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  t public.dm_threads := public._dm_thread_for(p_thread, me);
begin
  update public.dm_threads
     set a_cleared_at = case when user_a = me then now() else a_cleared_at end,
         b_cleared_at = case when user_b = me then now() else b_cleared_at end,
         a_read_at = case when user_a = me then now() else a_read_at end,
         b_read_at = case when user_b = me then now() else b_read_at end
   where id = t.id;
end $$;

-- Počet nepřečtených zpráv (odznak na záložce Komunita); mimo komunitu 0
create or replace function public.dm_unread()
returns int language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public._social_ready(me) then return 0; end if;
  return (select count(*)::int
            from public.dm_threads t
            join public.dm_messages m on m.thread_id = t.id
           where me in (t.user_a, t.user_b)
             and m.sender_id <> me and m.deleted_at is null and m.hidden_at is null
             and m.created_at > coalesce(case when t.user_a = me then t.a_read_at else t.b_read_at end, '-infinity')
             and m.created_at > coalesce(case when t.user_a = me then t.a_cleared_at else t.b_cleared_at end, '-infinity')
             and not public._blocked(me, public._dm_other(t, me)));
end $$;

-- ---------- upozornění: druh 'messages' patří do modulu Sociální síť ----------
create or replace function public._notify(p_user uuid, p_kind text, p_title text, p_body text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare
  msgs jsonb;
  n int;
  m text := case
    when p_kind in ('sessions', 'requests', 'reminders', 'activity') then 'trainers'
    when p_kind in ('badges', 'challenges', 'streak', 'recap', 'quests') then 'gamification'
    when p_kind in ('friends', 'social', 'messages') then 'social' end;
begin
  if p_user is null then return; end if;
  if m is not null and not public.module_on(m, p_user) then return; end if;
  if (select coalesce((notify_prefs ->> p_kind)::boolean, true) from public.profiles where id = p_user) is not true then return; end if;
  select jsonb_agg(jsonb_build_object(
           'to', token, 'title', p_title, 'body', coalesce(p_body, ''), 'sound', 'default',
           'channelId', 'default', 'priority', 'high', 'data', jsonb_build_object('url', coalesce(p_url, '/')))),
         count(*)
    into msgs, n
    from public.push_tokens where user_id = p_user;
  if coalesce(n, 0) = 0 then return; end if;
  -- text zprávy se do push_log neukládá (soukromí)
  insert into public.push_log (user_id, kind, title, body, url, tokens)
  values (p_user, p_kind, p_title, case when p_kind = 'messages' then null else p_body end, p_url, n);
  delete from public.push_log where created_at < now() - interval '30 days';
  begin
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := msgs,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
  exception when others then
    raise warning 'Upozornění se nepodařilo odeslat: %', sqlerrm;
  end;
end;
$$;
revoke execute on function public._notify(uuid, text, text, text, text) from public, anon, authenticated;

-- ---------- nahlášení zprávy ----------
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
    -- nahlásit jde jen zprávu z vlastní konverzace
    select m.sender_id into target
      from public.dm_messages m join public.dm_threads t on t.id = m.thread_id
     where m.id = p_id and me in (t.user_a, t.user_b) and m.deleted_at is null;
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

-- ---------- moderování: nahlášená zpráva ----------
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
             else (select coalesce('@' || u.nick, '') || coalesce(' – ' || u.about, '') from public.profiles u where u.id = r.target_user) end,
           array_agg(distinct r.reason), array_remove(array_agg(r.note), null), count(*)::int, min(r.created_at),
           a.banned_at is not null
      from public.reports r left join public.profiles a on a.id = r.target_user
     where r.status = 'open'
     group by r.target_kind, r.target_id, r.target_user, a.nick, a.name, a.banned_at
     order by min(r.created_at);
end $$;

-- Kontext nahlášené zprávy pro moderátora: nejvýš 10 zpráv před ní a ona (nic dalšího z konverzace)
create or replace function public.mod_message_context(p_id uuid)
returns table (sender text, body text, created_at timestamptz, reported boolean)
language plpgsql stable security definer set search_path = public as $$
declare m public.dm_messages;
begin
  perform public._require_admin();
  select * into m from public.dm_messages where id = p_id;
  if not found then return; end if;
  if not exists (select 1 from public.reports r where r.target_kind = 'message' and r.target_id = p_id) then
    raise exception 'Zpráva nebyla nahlášená.';
  end if;
  return query
    select * from (
      select coalesce(p.name, '?'), case when x.deleted_at is null then x.body else '(smazaná zpráva)' end, x.created_at, x.id = p_id
        from public.dm_messages x left join public.profiles p on p.id = x.sender_id
       where x.thread_id = m.thread_id and x.created_at <= m.created_at
       order by x.created_at desc limit 11) q
    order by 3;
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
    end if;
  elsif p_action = 'ban' and target is not null then
    update public.profiles set banned_at = now() where id = target;
  end if;
  update public.reports
     set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end,
         resolution = p_action || coalesce(': ' || why, ''), resolved_at = now()
   where target_kind = p_kind and target_id = p_id and status = 'open';
  -- DSA: autor se dozví, že a proč byl obsah skrytý / účet zablokovaný
  if p_action in ('hide', 'ban') and target is not null then
    select coalesce(lang, 'cs') into L from public.profiles where id = target;
    perform public._notify(target, 'social',
      case p_action when 'hide' then public._l(L, 'Obsah skrytý moderátorem', 'Content hidden by a moderator', 'Вміст приховано модератором', 'Контент скрыт модератором')
                    else public._l(L, 'Účet v komunitě zablokovaný', 'Community account blocked', 'Акаунт у спільноті заблоковано', 'Аккаунт в сообществе заблокирован') end,
      coalesce(why, public._l(L, 'Porušení pravidel komunity.', 'Breach of the community rules.', 'Порушення правил спільноти.', 'Нарушение правил сообщества.')),
      '/friends');
  end if;
end $$;

-- ---------- oprávnění ----------
revoke execute on function public._dm_thread_for(uuid, uuid), public._dm_other(public.dm_threads, uuid),
  public._dm_block_reason(uuid, uuid), public._dm_reason_text(text) from public, anon, authenticated;

revoke execute on function public.dm_open(uuid), public.dm_threads(), public.dm_thread(uuid),
  public.dm_messages(uuid, timestamptz, timestamptz, int), public.dm_send(uuid, text), public.dm_read(uuid),
  public.dm_delete(uuid), public.dm_clear(uuid), public.dm_unread(), public.mod_message_context(uuid),
  public.report_content(text, uuid, text, text), public.mod_queue(), public.mod_resolve(text, uuid, text, text)
  from public, anon;
grant execute on function public.dm_open(uuid), public.dm_threads(), public.dm_thread(uuid),
  public.dm_messages(uuid, timestamptz, timestamptz, int), public.dm_send(uuid, text), public.dm_read(uuid),
  public.dm_delete(uuid), public.dm_clear(uuid), public.dm_unread(), public.mod_message_context(uuid),
  public.report_content(text, uuid, text, text), public.mod_queue(), public.mod_resolve(text, uuid, text, text)
  to authenticated;
