-- Nahlášení závady v posilovně (17. 12. 2026, `docs/ucty-posiloven.md`, fáze 15).
-- Lidé z posilovny (členové a ti, kdo ji mají jako svou) nahlásí rozbitý stroj, sprchu, úklid…; vidí otevřená hlášení
-- ostatních (bez jmen) a můžou se přidat „Taky mi to vadí“ místo nového hlášení. Tým posilovny hlášení vidí se jménem,
-- označí „Řešíme“ / „Opraveno“ / „Zamítnuto“ s poznámkou; nahlašovatel a přidaní dostanou upozornění (druh gym_issues).

create table if not exists public.gym_issues (
  id           uuid primary key default gen_random_uuid(),
  gym_id       uuid not null references public.gyms (id) on delete cascade,
  user_id      uuid references public.profiles (id) on delete set null,
  category     text not null check (category in ('equipment', 'locker', 'cleaning', 'climate', 'other')),
  what         text not null check (char_length(what) between 2 and 80),
  note         text check (note is null or char_length(note) <= 500),
  status       text not null default 'open' check (status in ('open', 'progress', 'resolved', 'rejected')),
  staff_note   text check (staff_note is null or char_length(staff_note) <= 200),
  handled_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists gym_issues_gym_idx on public.gym_issues (gym_id, status, created_at desc);
create index if not exists gym_issues_user_idx on public.gym_issues (user_id);
create index if not exists gym_issues_handled_by_fk_idx on public.gym_issues (handled_by);

create table if not exists public.gym_issue_followers (
  issue_id    uuid not null references public.gym_issues (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (issue_id, user_id)
);
create index if not exists gym_issue_followers_user_fk_idx on public.gym_issue_followers (user_id);

alter table public.gym_issues enable row level security;
alter table public.gym_issue_followers enable row level security;
revoke all on public.gym_issues, public.gym_issue_followers from anon, authenticated;

-- Řádek hlášení; jméno nahlašovatele jen pro tým
create or replace function public._issue_row(p_me uuid, i public.gym_issues, p_staff boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', i.id, 'category', i.category, 'what', i.what, 'note', i.note, 'status', i.status, 'staff_note', i.staff_note,
    'created_at', i.created_at, 'updated_at', i.updated_at, 'mine', i.user_id = p_me,
    'followers', (select count(*) from public.gym_issue_followers f where f.issue_id = i.id),
    'following', exists (select 1 from public.gym_issue_followers f where f.issue_id = i.id and f.user_id = p_me),
    'user', case when p_staff then (select public._person_mini(p) from public.profiles p where p.id = i.user_id) end,
    'handled_by', case when p_staff then (select public._person_mini(p) from public.profiles p where p.id = i.handled_by) end);
$$;
revoke execute on function public._issue_row(uuid, public.gym_issues, boolean) from public, anon, authenticated;

-- Pro lidi z posilovny: otevřená hlášení (bez jmen) a moje hlášení za 60 dní; can_report = smím nahlásit
create or replace function public.gym_issues_public(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  staff boolean := public._gym_role(p_gym, me) is not null;
begin
  if not public._gym_verified(p_gym) then raise exception 'Závady jde hlásit jen v ověřené posilovně.'; end if;
  return jsonb_build_object(
    'can_report', staff or public._gym_circle(p_gym, me),
    'staff', staff,
    'open', coalesce((select jsonb_agg(public._issue_row(me, i, false) order by i.created_at desc)
                        from public.gym_issues i where i.gym_id = p_gym and i.status in ('open', 'progress')), '[]'::jsonb),
    'mine', coalesce((select jsonb_agg(public._issue_row(me, i, false) order by i.created_at desc)
                        from public.gym_issues i where i.gym_id = p_gym and i.user_id = me and i.status in ('resolved', 'rejected')
                         and i.updated_at > now() - interval '60 days'), '[]'::jsonb));
end $$;

create or replace function public.gym_issue_create(p_gym uuid, p_category text, p_what text, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  id_ uuid;
  who text;
  r record;
begin
  if not public._gym_verified(p_gym) then raise exception 'Závady jde hlásit jen v ověřené posilovně.'; end if;
  if public._gym_role(p_gym, me) is null and not public._gym_circle(p_gym, me) then
    raise exception 'Závadu nahlásí člen posilovny nebo ten, kdo ji má jako svou.';
  end if;
  if (select count(*) from public.gym_issues where user_id = me and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Za den můžeš nahlásit nejvýš 5 závad.';
  end if;
  if (select count(*) from public.gym_issues where gym_id = p_gym and user_id = me and status in ('open', 'progress')) >= 5 then
    raise exception 'Máš tu otevřených 5 hlášení. Počkej, až je posilovna vyřeší.';
  end if;
  if p_note ~* '(https?://|www\.)' or p_what ~* '(https?://|www\.)' then raise exception 'Odkazy sem psát nejde.'; end if;
  begin
    insert into public.gym_issues (gym_id, user_id, category, what, note)
    values (p_gym, me, p_category, public._clean_opt(p_what, 80), public._clean_opt(p_note, 500))
    returning id into id_;
  exception when check_violation or not_null_violation then
    raise exception 'Napiš, co nefunguje (2–80 znaků), a vyber druh.';
  end;
  select coalesce(nick, name) into who from public.profiles where id = me;
  for r in select s.user_id, coalesce(p.lang, 'cs') as lang from public.gym_staff s join public.profiles p on p.id = s.user_id
            where s.gym_id = p_gym and s.role in ('owner', 'manager') and s.user_id <> me loop
    perform public._notify(r.user_id, 'clubs',
      public._l(r.lang, 'Nahlášená závada', 'Reported issue', 'Повідомлення про несправність', 'Сообщение о неисправности'),
      public._clean_opt(p_what, 80),
      '/gym-manage/' || p_gym || '?tab=zavady');
  end loop;
  return id_;
end $$;

-- „Taky mi to vadí“ (přepínač): upozornění dostaneš, až se hlášení vyřeší
create or replace function public.gym_issue_follow(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  i public.gym_issues;
begin
  select * into i from public.gym_issues where id = p_id;
  if not found or not public._gym_circle(i.gym_id, me) then raise exception 'Hlášení nenalezeno.'; end if;
  if i.user_id = me then raise exception 'Tohle hlášení je tvoje.'; end if;
  if i.status not in ('open', 'progress') then raise exception 'Hlášení už je vyřízené.'; end if;
  if exists (select 1 from public.gym_issue_followers where issue_id = p_id and user_id = me) then
    delete from public.gym_issue_followers where issue_id = p_id and user_id = me;
    return false;
  end if;
  insert into public.gym_issue_followers (issue_id, user_id) values (p_id, me);
  return true;
end $$;

-- Pro tým posilovny: otevřená a řešená + vyřízená za 30 dní, se jmény
create or replace function public.gym_issues_staff(p_gym uuid)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_staff(p_gym);
begin
  return query
    select public._issue_row(me, i, true) from public.gym_issues i
     where i.gym_id = p_gym and (i.status in ('open', 'progress') or i.updated_at > now() - interval '30 days')
     order by i.status not in ('open', 'progress'), i.status = 'progress', i.created_at desc
     limit 100;
end $$;

-- Tým změní stav (každý z týmu, i trenér); nahlašovatel a přidaní dostanou upozornění
create or replace function public.gym_issue_update(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  i public.gym_issues;
  r record;
begin
  select * into i from public.gym_issues where id = p_id for update;
  if not found or public._gym_role(i.gym_id, me) is null then raise exception 'Hlášení nenalezeno.'; end if;
  if p_status not in ('open', 'progress', 'resolved', 'rejected') then raise exception 'Neznámý stav hlášení.'; end if;
  if p_status = i.status and coalesce(public._clean_opt(p_note, 200), '') = coalesce(i.staff_note, '') then return; end if;
  update public.gym_issues set status = p_status, staff_note = coalesce(public._clean_opt(p_note, 200), staff_note),
         handled_by = me, updated_at = now() where id = p_id returning * into i;
  if p_status = 'open' then return; end if;
  for r in select x.uid, coalesce(p.lang, 'cs') as lang
             from (select i.user_id as uid union select f.user_id from public.gym_issue_followers f where f.issue_id = p_id) x
             join public.profiles p on p.id = x.uid where x.uid <> me loop
    perform public._notify(r.uid, 'gym_issues',
      case p_status
        when 'resolved' then public._l(r.lang, 'Opraveno ✓', 'Fixed ✓', 'Виправлено ✓', 'Исправлено ✓')
        when 'progress' then public._l(r.lang, 'Posilovna závadu řeší', 'The gym is on it', 'Зал вирішує несправність', 'Зал решает неисправность')
        else public._l(r.lang, 'Hlášení uzavřené', 'Report closed', 'Повідомлення закрито', 'Сообщение закрыто') end,
      i.what || coalesce(' – ' || i.staff_note, ''),
      '/gym-issue/' || i.gym_id);
  end loop;
end $$;

-- Úklid: vyřízená hlášení po 180 dnech pryč (každou noc)
create or replace function public.gym_issues_purge()
returns void language sql security definer set search_path = public as $$
  delete from public.gym_issues where status in ('resolved', 'rejected') and updated_at < now() - interval '180 days';
$$;
revoke execute on function public.gym_issues_purge() from public, anon, authenticated;

-- Testovací režim a statistiky adminů
create or replace function public.admin_gym_test_end(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._admin_level(me) is distinct from 'owner' then raise exception 'Testovací režim má jen hlavní admin.'; end if;
  if not public._gym_test(p_gym) then raise exception 'Tahle posilovna není v testovacím režimu.'; end if;
  delete from public.gym_issues where gym_id = p_gym;            -- + „taky mi to vadí“
  delete from public.gym_pt_bookings where gym_id = p_gym;
  delete from public.gym_pt_offers where gym_id = p_gym;
  delete from public.gym_challenges where gym_id = p_gym;     -- + účastníci a odměny (XP se přepočítá)
  delete from public.gym_rankers where gym_id = p_gym;
  delete from public.gym_classes where gym_id = p_gym;        -- + termíny a přihlášky (i akce)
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

create or replace function public._activity_days(p_since date)
returns table (user_id uuid, day date)
language sql stable security definer set search_path = public as $$
  select distinct u, d from (
    select created_by as u, (created_at at time zone 'Europe/Prague')::date as d from public.workouts where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.food_entries where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.water_entries where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.measurements where created_at >= p_since
    union all select client_id, (created_at at time zone 'Europe/Prague')::date from public.body_measures where created_at >= p_since
    union all select author_id, (created_at at time zone 'Europe/Prague')::date from public.posts where created_at >= p_since
    union all select author_id, (created_at at time zone 'Europe/Prague')::date from public.post_comments where created_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.post_reactions where created_at >= p_since
    union all select sender_id, (created_at at time zone 'Europe/Prague')::date from public.dm_messages where created_at >= p_since
    union all select owner_id, (created_at at time zone 'Europe/Prague')::date from public.meal_plan_items where created_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.class_bookings where created_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.gym_pt_bookings where created_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.gym_issues where created_at >= p_since
  ) a(u, d) where u is not null;
$$;
revoke execute on function public._activity_days(date) from public, anon, authenticated;

do $$
begin
  perform cron.schedule('posilka-gym-issues-purge', '41 3 * * *', 'select public.gym_issues_purge()');
exception when others then
  raise notice 'pg_cron není k dispozici – stará hlášení závad se nemažou (%).', sqlerrm;
end $$;

revoke execute on function public.gym_issues_public(uuid), public.gym_issue_create(uuid, text, text, text), public.gym_issue_follow(uuid),
  public.gym_issues_staff(uuid), public.gym_issue_update(uuid, text, text) from public, anon;
grant execute on function public.gym_issues_public(uuid), public.gym_issue_create(uuid, text, text, text), public.gym_issue_follow(uuid),
  public.gym_issues_staff(uuid), public.gym_issue_update(uuid, text, text) to authenticated;
