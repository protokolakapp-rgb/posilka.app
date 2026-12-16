-- Automatické připomínky členům a novinky jen pro část lidí (16. 12. 2026, `docs/ucty-posiloven.md`).
--  * Připomínky zapíná posilovna (majitel nebo správce) v Členové: „permanentka končí za 3 dny“ (výchozí zapnuto)
--    a „chybíš nám“ po 3 týdnech bez návštěvy s nejbližší lekcí, kde je volno (výchozí vypnuto). Posílá je databáze
--    jednou denně v 10:00 (pg_cron), každou jen jednou; člen je vypne v Upozornění → „Připomínky z posilovny“.
--  * Novinka má komu: všichni (lidé s posilovnou jako svou + aktivní členové), členové, členové bez platné permanentky,
--    členové, kteří 30 dní nepřišli. Cílená novinka není veřejná – vidí ji jen příjemci a tým posilovny.

alter table public.gym_profiles
  add column if not exists reminders jsonb not null default '{"pass_end": true, "comeback": false}'::jsonb;

create table if not exists public.gym_reminder_log (
  gym_id  uuid not null references public.gyms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind    text not null check (kind in ('pass_end', 'comeback')),
  ref     text not null,
  sent_at timestamptz not null default now(),
  primary key (gym_id, user_id, kind, ref)
);
create index if not exists gym_reminder_log_user_fk_idx on public.gym_reminder_log (user_id);
alter table public.gym_reminder_log enable row level security;
revoke all on public.gym_reminder_log from anon, authenticated;

alter table public.gym_news
  add column if not exists audience text not null default 'all' check (audience in ('all', 'members', 'no_pass', 'inactive')),
  add column if not exists recipients int;

create table if not exists public.gym_news_to (
  news_id uuid not null references public.gym_news (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (news_id, user_id)
);
create index if not exists gym_news_to_user_fk_idx on public.gym_news_to (user_id);
alter table public.gym_news_to enable row level security;
revoke all on public.gym_news_to from anon, authenticated;

-- ---------- pomocné ----------
-- má člen teď platnou permanentku (od data p_from dál)?
create or replace function public._gym_has_pass(p_gym uuid, p_user uuid, p_from date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.gym_passes ps
                  where ps.gym_id = p_gym and ps.user_id = p_user and ps.cancelled_at is null and ps.valid_from <= public._today()
                    and ((ps.kind = 'time' and ps.valid_until >= p_from)
                      or (ps.kind = 'entries' and ps.entries_left > 0 and (ps.valid_until is null or ps.valid_until >= p_from))));
$$;
revoke execute on function public._gym_has_pass(uuid, uuid, date) from public, anon, authenticated;

-- příjemci novinky podle `audience` (bez autora, se zapnutým modulem, bez blokace)
create or replace function public._gym_audience(p_gym uuid, p_audience text, p_me uuid)
returns table (user_id uuid) language sql stable security definer set search_path = public as $$
  with mem as (select m.user_id from public.gym_members m where m.gym_id = p_gym and m.status = 'active'),
  pick as (
    select p.id as user_id from public.profiles p where p_audience = 'all' and p.home_gym = p_gym and public._social_ready(p.id)
    union
    select user_id from mem where p_audience in ('all', 'members')
    union
    select user_id from mem where p_audience = 'no_pass' and not public._gym_has_pass(p_gym, mem.user_id, public._today())
    union
    select user_id from mem where p_audience = 'inactive'
       and not exists (select 1 from public.gym_checkins c where c.gym_id = p_gym and c.user_id = mem.user_id and c.at > now() - interval '30 days')
  )
  select x.user_id from pick x
   where x.user_id <> p_me and public.module_on('clubs', x.user_id) and not public._blocked(p_me, x.user_id);
$$;
revoke execute on function public._gym_audience(uuid, text, uuid) from public, anon, authenticated;

-- ---------- novinky s příjemci ----------
create or replace function public._gym_news_row(p_me uuid, n public.gym_news)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', n.id, 'gym_id', n.gym_id, 'title', n.title, 'body', n.body, 'created_at', n.created_at,
    'author', (select public._person_mini(p) from public.profiles p where p.id = n.author_id),
    'can_delete', n.author_id = p_me or public._gym_manager(n.gym_id, p_me),
    'audience', n.audience,
    'recipients', case when public._gym_role(n.gym_id, p_me) is not null then n.recipients end);
$$;
revoke execute on function public._gym_news_row(uuid, public.gym_news) from public, anon, authenticated;

create or replace function public.gym_news_list(p_gym uuid, p_before timestamptz default null)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  staff boolean := public._gym_role(p_gym, me) is not null;
begin
  if not public.module_on('clubs', me) then return; end if;
  return query
    select public._gym_news_row(me, n) from public.gym_news n
     where n.gym_id = p_gym and n.hidden_at is null and (p_before is null or n.created_at < p_before)
       and (n.audience = 'all' or staff or exists (select 1 from public.gym_news_to t where t.news_id = n.id and t.user_id = me))
     order by n.created_at desc limit 20;
end $$;

-- kolik lidí novinku dostane (pro výběr „Komu“)
create or replace function public.gym_news_audience(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Novinky píše majitel nebo správce posilovny.'; end if;
  return jsonb_build_object(
    'all', (select count(*) from public._gym_audience(p_gym, 'all', me)),
    'members', (select count(*) from public._gym_audience(p_gym, 'members', me)),
    'no_pass', (select count(*) from public._gym_audience(p_gym, 'no_pass', me)),
    'inactive', (select count(*) from public._gym_audience(p_gym, 'inactive', me)));
end $$;
revoke execute on function public.gym_news_audience(uuid) from public, anon;
grant execute on function public.gym_news_audience(uuid) to authenticated;

drop function if exists public.gym_news_create(uuid, text, text);
create or replace function public.gym_news_create(p_gym uuid, p_title text, p_body text, p_audience text default 'all')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  t text := public._clean_opt(p_title, 80);
  b text := public._clean_opt(p_body, 1000);
  a text := coalesce(p_audience, 'all');
  gname text;
  id_ uuid;
  n int := 0;
  r record;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Novinky píše majitel nebo správce posilovny.'; end if;
  if not public._gym_verified(p_gym) then raise exception 'Novinky může psát jen ověřená posilovna.'; end if;
  if a not in ('all', 'members', 'no_pass', 'inactive') then raise exception 'Vyber, komu novinka půjde.'; end if;
  if t is null or char_length(t) < 2 then raise exception 'Napiš nadpis novinky.'; end if;
  if (select count(*) from public.gym_news where gym_id = p_gym and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Za den jdou zveřejnit nejvýš 3 novinky.';
  end if;
  insert into public.gym_news (gym_id, author_id, title, body, audience) values (p_gym, me, t, b, a) returning id into id_;
  select name into gname from public.gyms where id = p_gym;
  for r in select x.user_id from public._gym_audience(p_gym, a, me) x loop
    if a <> 'all' then insert into public.gym_news_to (news_id, user_id) values (id_, r.user_id) on conflict do nothing; end if;
    perform public._notify(r.user_id, 'gym_news', gname, t, '/gym/' || p_gym);
    n := n + 1;
  end loop;
  update public.gym_news set recipients = n where id = id_;
  return id_;
end $$;
revoke execute on function public.gym_news_create(uuid, text, text, text) from public, anon;
grant execute on function public.gym_news_create(uuid, text, text, text) to authenticated;

-- Přehled: nejnovější novinka z mé posilovny nebo cílená pro mě (14 dní)
create or replace function public.my_gym_news()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) or not public.module_on('social', me) then return null; end if;
  return (select jsonb_build_object('id', n.id, 'title', n.title, 'created_at', n.created_at,
                                    'gym', jsonb_build_object('id', g.id, 'name', g.name))
            from public.gym_news n join public.gyms g on g.id = n.gym_id
           where n.hidden_at is null and n.created_at > now() - interval '14 days'
             and (n.author_id is null or not public._blocked(me, n.author_id))
             and ((n.audience = 'all' and g.id = (select home_gym from public.profiles where id = me))
               or exists (select 1 from public.gym_news_to t where t.news_id = n.id and t.user_id = me))
           order by n.created_at desc limit 1);
end $$;

-- ---------- nastavení připomínek ----------
create or replace function public.gym_reminders(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Připomínky nastavuje majitel nebo správce posilovny.'; end if;
  return jsonb_build_object(
    'pass_end', coalesce((select (reminders ->> 'pass_end')::boolean from public.gym_profiles where gym_id = p_gym), true),
    'comeback', coalesce((select (reminders ->> 'comeback')::boolean from public.gym_profiles where gym_id = p_gym), false),
    'sent_30', jsonb_build_object(
      'pass_end', (select count(*) from public.gym_reminder_log where gym_id = p_gym and kind = 'pass_end' and sent_at > now() - interval '30 days'),
      'comeback', (select count(*) from public.gym_reminder_log where gym_id = p_gym and kind = 'comeback' and sent_at > now() - interval '30 days')));
end $$;
revoke execute on function public.gym_reminders(uuid) from public, anon;
grant execute on function public.gym_reminders(uuid) to authenticated;

create or replace function public.gym_reminders_save(p_gym uuid, p_pass_end boolean, p_comeback boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Připomínky nastavuje majitel nebo správce posilovny.'; end if;
  update public.gym_profiles
     set reminders = jsonb_build_object('pass_end', coalesce(p_pass_end, true), 'comeback', coalesce(p_comeback, false))
   where gym_id = p_gym;
  if not found then raise exception 'Posilovna nemá účet.'; end if;
end $$;
revoke execute on function public.gym_reminders_save(uuid, boolean, boolean) from public, anon;
grant execute on function public.gym_reminders_save(uuid, boolean, boolean) to authenticated;

-- ---------- odeslání (pg_cron každou hodinu, posílá jen v 10:00 pražského času; p_force pro testy) ----------
create or replace function public.gym_reminders_run(p_force boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare
  d date := public._today();
  sent int := 0;
  r record;
  L text;
  nxt record;
begin
  if not p_force and extract(hour from now() at time zone 'Europe/Prague') <> 10 then return 0; end if;
  -- permanentka končí za 3 dny (a člen nemá jinou, která platí déle)
  for r in
    select ps.id, ps.gym_id, ps.user_id, ps.title, ps.valid_until, g.name as gname
      from public.gym_passes ps
      join public.gym_members m on m.gym_id = ps.gym_id and m.user_id = ps.user_id and m.status = 'active'
      join public.gym_profiles gp on gp.gym_id = ps.gym_id
      join public.gyms g on g.id = ps.gym_id
     where ps.cancelled_at is null and ps.valid_until = d + 3 and ps.valid_from <= d
       and (ps.kind = 'time' or ps.entries_left > 0)
       and coalesce((gp.reminders ->> 'pass_end')::boolean, true) and public._gym_verified(ps.gym_id)
       and public.module_on('clubs', ps.user_id)
       and not exists (select 1 from public.gym_passes o where o.gym_id = ps.gym_id and o.user_id = ps.user_id and o.id <> ps.id
                          and o.cancelled_at is null and (o.valid_until is null or o.valid_until > ps.valid_until)
                          and (o.kind = 'time' or o.entries_left > 0))
  loop
    insert into public.gym_reminder_log (gym_id, user_id, kind, ref) values (r.gym_id, r.user_id, 'pass_end', r.id::text)
      on conflict do nothing;
    if found then
      select coalesce(lang, 'cs') into L from public.profiles where id = r.user_id;
      perform public._notify(r.user_id, 'gym_reminders',
        r.gname || ': ' || public._l(L, 'permanentka končí za 3 dny', 'your pass ends in 3 days', 'абонемент закінчується за 3 дні', 'абонемент заканчивается через 3 дня'),
        r.title || ' · ' || public._l(L, 'platí do ', 'valid until ', 'діє до ', 'действует до ') || to_char(r.valid_until, 'FMDD. FMMM.'),
        '/membership/' || r.gym_id);
      sent := sent + 1;
    end if;
  end loop;
  -- chybíš nám: aktivní člen, poslední návštěva přesně před 21 dny
  for r in
    select m.gym_id, m.user_id, g.name as gname, max(c.at) as last_at
      from public.gym_members m
      join public.gym_profiles gp on gp.gym_id = m.gym_id
      join public.gyms g on g.id = m.gym_id
      join public.gym_checkins c on c.gym_id = m.gym_id and c.user_id = m.user_id
     where m.status = 'active' and coalesce((gp.reminders ->> 'comeback')::boolean, false) and public._gym_verified(m.gym_id)
       and public.module_on('clubs', m.user_id)
     group by m.gym_id, m.user_id, g.name
    having (max(c.at) at time zone 'Europe/Prague')::date = d - 21
  loop
    insert into public.gym_reminder_log (gym_id, user_id, kind, ref)
      values (r.gym_id, r.user_id, 'comeback', ((r.last_at at time zone 'Europe/Prague')::date)::text)
      on conflict do nothing;
    if found then
      select coalesce(lang, 'cs') into L from public.profiles where id = r.user_id;
      select s.title, s.starts_at into nxt
        from public.class_sessions s join public.gym_classes k on k.id = s.class_id
       where s.gym_id = r.gym_id and s.cancelled_at is null and s.starts_at > now() + interval '2 hours'
         and s.starts_at < now() + interval '4 days' and s.starts_at - make_interval(days => k.book_days) <= now()
         and (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked') < s.capacity
       order by s.starts_at limit 1;
      perform public._notify(r.user_id, 'gym_reminders',
        public._l(L, 'Chybíš nám v ', 'We miss you at ', 'Нам тебе бракує в ', 'Нам тебя не хватает в ') || r.gname,
        case when nxt.title is not null then
          public._l(L, 'Volné místo: ', 'Free spot: ', 'Вільне місце: ', 'Свободное место: ') || nxt.title || ' · '
            || to_char(nxt.starts_at at time zone 'Europe/Prague', 'FMDD. FMMM. HH24:MI')
        else public._l(L, 'Tři týdny jsi u nás nebyl/a. Těšíme se na tebe!', 'It''s been three weeks. See you soon!',
                       'Три тижні тебе не було. Чекаємо на тебе!', 'Три недели тебя не было. Ждём тебя!') end,
        '/gym/' || r.gym_id);
      sent := sent + 1;
    end if;
  end loop;
  delete from public.gym_reminder_log where sent_at < now() - interval '120 days';
  return sent;
end $$;
revoke execute on function public.gym_reminders_run(boolean) from public, anon, authenticated;

-- konec testovacího režimu maže i log připomínek (cílené novinky zmizí s novinkami)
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
  delete from public.gym_news where gym_id = p_gym;           -- + příjemci cílených novinek
  delete from public.gym_reminder_log where gym_id = p_gym;
  delete from public.gym_staff_invites where gym_id = p_gym;
  delete from public.gym_staff where gym_id = p_gym;
  delete from public.gym_profiles where gym_id = p_gym;
end $$;

do $$
begin
  perform cron.schedule('posilka-gym-reminders', '7 * * * *', 'select public.gym_reminders_run()');
exception when others then
  raise notice 'pg_cron není k dispozici – připomínky posiloven se neposílají (%).', sqlerrm;
end $$;
