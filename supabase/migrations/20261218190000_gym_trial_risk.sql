-- Zkušební vstup pro nováčky a členové, kteří přestávají chodit (18. 12. 2026).
-- Zkušební vstup: posilovna (majitel / správce) nabídne 1–3 vstupy zdarma na 7 / 14 / 30 dní. Nováček si ho vezme
-- v detailu posilovny (= souhlas se sdílením jako u členství) → je hned členem a má permanentku „Zkušební vstup“.
-- Jednou za rok na člověka a posilovnu, jen kdo tu ještě neměl jinou permanentku. Tým vidí, kdo přišel a kdo si pak koupil.
-- Přestávají chodit: aktivní členové, kteří chodili pravidelně (aspoň 4 dny za 8 týdnů před poslední návštěvou)
-- a teď nepřišli 3× déle než obvykle (nejméně 14 dní, nejvýš 120). Majitel / správce jim může poslat „Chybíš nám“
-- (jednou za 14 dní na člena, push druhu gym_reminders – člen si ho může vypnout).

alter table public.gym_profiles add column if not exists trial jsonb
  check (trial is null or (jsonb_typeof(trial) = 'object'
    and (trial ->> 'entries')::int between 1 and 3 and (trial ->> 'days')::int in (7, 14, 30)
    and char_length(coalesce(trial ->> 'note', '')) <= 200));

create table if not exists public.gym_trials (
  gym_id     uuid not null references public.gyms (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  pass_id    uuid references public.gym_passes (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (gym_id, user_id)
);
create index if not exists gym_trials_user_fk_idx on public.gym_trials (user_id);
create index if not exists gym_trials_pass_fk_idx on public.gym_trials (pass_id);
create index if not exists gym_trials_gym_idx on public.gym_trials (gym_id, created_at desc);
alter table public.gym_trials enable row level security;
revoke all on public.gym_trials from anon, authenticated;

alter table public.gym_reminder_log drop constraint if exists gym_reminder_log_kind_check;
alter table public.gym_reminder_log add constraint gym_reminder_log_kind_check check (kind in ('pass_end', 'comeback', 'nudge'));

-- ---------- zkušební vstup ----------
-- stav pro člověka: staff | had_pass (už tu měl/a permanentku) | used | available
create or replace function public._trial_state(p_gym uuid, p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when public._gym_role(p_gym, p_user) is not null then 'staff'
    when exists (select 1 from public.gym_trials t where t.gym_id = p_gym and t.user_id = p_user) then 'used'
    when exists (select 1 from public.gym_passes x where x.gym_id = p_gym and x.user_id = p_user) then 'had_pass'
    else 'available' end;
$$;

-- přehled zkoušek pro tým (90 dní): kdo přišel, kdo si potom koupil permanentku
create or replace function public._trial_rows(p_gym uuid)
returns table (user_id uuid, created_at timestamptz, visits int, last_visit timestamptz, bought boolean, pass_ok boolean)
language sql stable security definer set search_path = public as $$
  select t.user_id, t.created_at,
         (select count(*)::int from public.gym_checkins c where c.gym_id = t.gym_id and c.user_id = t.user_id and c.at >= t.created_at),
         (select max(c.at) from public.gym_checkins c where c.gym_id = t.gym_id and c.user_id = t.user_id and c.at >= t.created_at),
         exists (select 1 from public.gym_passes x where x.gym_id = t.gym_id and x.user_id = t.user_id
                  and x.id is distinct from t.pass_id and x.created_at >= t.created_at and x.cancelled_at is null),
         exists (select 1 from public.gym_passes x where x.id = t.pass_id and x.cancelled_at is null
                  and x.valid_until >= public._today() and x.entries_left > 0)
    from public.gym_trials t
   where t.gym_id = p_gym and t.created_at > now() - interval '90 days';
$$;

create or replace function public.gym_trial(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  t jsonb;
  mgr boolean;
begin
  if not public._gym_verified(p_gym) then return null; end if;
  select trial into t from public.gym_profiles where gym_id = p_gym;
  mgr := public._gym_manager(p_gym, me);
  return jsonb_build_object(
    'on', t is not null, 'entries', coalesce((t ->> 'entries')::int, 1), 'days', coalesce((t ->> 'days')::int, 14), 'note', t ->> 'note',
    'state', public._trial_state(p_gym, me), 'can_edit', mgr,
    'stats', case when mgr then (select jsonb_build_object('total', count(*), 'came', count(*) filter (where r.visits > 0),
                                   'bought', count(*) filter (where r.bought)) from public._trial_rows(p_gym) r) end);
end $$;

create or replace function public.gym_trial_set(p_gym uuid, p_on boolean, p_entries int default 1, p_days int default 14, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public._gym_manager(p_gym, public._require_clubs()) then raise exception 'Zkušební vstup nastavuje majitel nebo správce.'; end if;
  if p_on and (coalesce(p_entries, 0) not between 1 and 3 or coalesce(p_days, 0) not in (7, 14, 30)) then
    raise exception 'Zkušební vstup: 1–3 vstupy na 7, 14 nebo 30 dní.';
  end if;
  update public.gym_profiles
     set trial = case when p_on then jsonb_strip_nulls(jsonb_build_object('entries', p_entries, 'days', p_days, 'note', public._clean_opt(p_note, 200))) end
   where gym_id = p_gym;
end $$;

-- Nováček si vezme zkušební vstup (volání = souhlas se sdílením, aplikace ho ukáže před tím)
create or replace function public.gym_trial_claim(p_gym uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  t jsonb;
  st text;
  pid uuid;
  gname text;
  r record;
begin
  if not public._gym_verified(p_gym) then raise exception 'Zkušební vstup má jen ověřená posilovna.'; end if;
  select trial into t from public.gym_profiles where gym_id = p_gym;
  if t is null then raise exception 'Posilovna teď zkušební vstup nenabízí.'; end if;
  perform pg_advisory_xact_lock(hashtext('gym_trial:' || p_gym || ':' || me));
  st := public._trial_state(p_gym, me);
  if st = 'staff' then raise exception 'Jsi v týmu posilovny.'; end if;
  if st = 'used' then raise exception 'Zkušební vstup už jsi tu měl/a.'; end if;
  if st = 'had_pass' then raise exception 'Zkušební vstup je pro nováčky – tady už jsi permanentku měl/a.'; end if;
  if (select count(*) from public.gym_trials where gym_id = p_gym and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Posilovna dnes rozdala moc zkušebních vstupů, zkus to zítra.';
  end if;
  if (select count(*) from public.gym_trials where user_id = me and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Dnes už máš 3 zkušební vstupy, další zítra.';
  end if;
  perform public._member_start(p_gym, me, 'active');
  insert into public.gym_passes (gym_id, user_id, kind, title, entries_total, entries_left, valid_from, valid_until, note)
  values (p_gym, me, 'entries', 'Zkušební vstup', (t ->> 'entries')::int, (t ->> 'entries')::int,
          public._today(), public._today() + (t ->> 'days')::int, t ->> 'note')
  returning id into pid;
  insert into public.gym_trials (gym_id, user_id, pass_id) values (p_gym, me, pid);
  select name into gname from public.gyms where id = p_gym;
  for r in select s.user_id, coalesce(p.lang, 'cs') as lang from public.gym_staff s join public.profiles p on p.id = s.user_id
            where s.gym_id = p_gym and s.role in ('owner', 'manager') loop
    perform public._notify(r.user_id, 'clubs',
      public._l(r.lang, 'Nový zájemce: zkušební vstup', 'New trial visitor', 'Новий пробний вхід', 'Новый пробный вход'),
      gname || ': ' || (select name from public.profiles where id = me), '/gym-manage/' || p_gym || '?tab=clenove');
  end loop;
  return pid;
end $$;

-- seznam zkoušek pro tým: waiting (ještě nepřišel) | came (přišel, nekoupil) | bought | expired (nepřišel a vypršelo)
create or replace function public.gym_trials_list(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_staff(p_gym);
  return coalesce((select jsonb_agg(public._person_mini(p) || jsonb_build_object(
             'created_at', r.created_at, 'visits', r.visits, 'last_visit', r.last_visit,
             'status', case when r.bought then 'bought' when r.visits > 0 then 'came' when r.pass_ok then 'waiting' else 'expired' end,
             'member', exists (select 1 from public.gym_members m where m.gym_id = p_gym and m.user_id = r.user_id and m.status = 'active'))
           order by (r.visits > 0 and not r.bought) desc, r.created_at desc)
    from public._trial_rows(p_gym) r join public.profiles p on p.id = r.user_id), '[]'::jsonb);
end $$;

-- ---------- přestávají chodit ----------
create or replace function public.gym_members_at_risk(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  d date := public._today();
begin
  return coalesce((
    with v as (
      select c.user_id, (c.at at time zone 'Europe/Prague')::date as day
        from public.gym_checkins c
        join public.gym_members m on m.gym_id = c.gym_id and m.user_id = c.user_id and m.status = 'active'
       where c.gym_id = p_gym and c.at > now() - interval '180 days'
       group by 1, 2),
    l as (select user_id, max(day) as last from v group by 1),
    s as (select l.user_id, l.last, (select count(*) from v where v.user_id = l.user_id and v.day > l.last - 56)::int as n from l)
    select jsonb_agg(public._person_mini(p) || jsonb_build_object(
             'last_visit', s.last, 'days', d - s.last, 'per_week', round(s.n / 8.0, 1),
             'pass', exists (select 1 from public.gym_passes x where public._pass_usable(x.gym_id, x.network, p_gym) and x.user_id = s.user_id
                              and x.cancelled_at is null and x.valid_from <= d and (x.valid_until is null or x.valid_until >= d)
                              and (x.kind = 'time' or x.entries_left > 0)),
             'nudged_at', (select max(sent_at) from public.gym_reminder_log g where g.gym_id = p_gym and g.user_id = s.user_id and g.kind in ('nudge', 'comeback')),
             'can_nudge', public._gym_manager(p_gym, me)
               and not exists (select 1 from public.gym_reminder_log g where g.gym_id = p_gym and g.user_id = s.user_id
                                 and g.kind = 'nudge' and g.sent_at > now() - interval '14 days'))
           order by s.n desc, s.last)
      from s join public.profiles p on p.id = s.user_id
     where s.n >= 4 and d - s.last >= greatest(14, ceil(168.0 / s.n)) and d - s.last <= 120), '[]'::jsonb);
end $$;

create or replace function public.gym_member_nudge(p_gym uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  L text;
  gname text;
  nxt record;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Členům píše majitel nebo správce.'; end if;
  if not exists (select 1 from public.gym_members where gym_id = p_gym and user_id = p_user and status = 'active') then raise exception 'Člen nenalezen.'; end if;
  perform pg_advisory_xact_lock(hashtext('gym_nudge:' || p_gym || ':' || p_user));
  if exists (select 1 from public.gym_reminder_log where gym_id = p_gym and user_id = p_user and kind = 'nudge' and sent_at > now() - interval '14 days') then
    raise exception 'Tomuhle členovi už posilovna psala v posledních 14 dnech.';
  end if;
  insert into public.gym_reminder_log (gym_id, user_id, kind, ref) values (p_gym, p_user, 'nudge', now()::text);
  select name into gname from public.gyms where id = p_gym;
  select coalesce(lang, 'cs') into L from public.profiles where id = p_user;
  select s.title, s.starts_at into nxt
    from public.class_sessions s join public.gym_classes k on k.id = s.class_id
   where s.gym_id = p_gym and s.cancelled_at is null and s.starts_at > now() + interval '2 hours'
     and s.starts_at < now() + interval '4 days' and s.starts_at - make_interval(days => k.book_days) <= now()
     and (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked') < s.capacity
   order by s.starts_at limit 1;
  perform public._notify(p_user, 'gym_reminders',
    public._l(L, 'Chybíš nám v ', 'We miss you at ', 'Нам тебе бракує в ', 'Нам тебя не хватает в ') || gname,
    public._l(L, 'Dlouho jsme tě neviděli. Těšíme se na tebe!', 'We haven''t seen you for a while. Hope to see you soon!',
                 'Давно тебе не бачили. Чекаємо на тебе!', 'Давно тебя не видели. Ждём тебя!')
      || case when nxt.title is not null then ' ' || public._l(L, 'Volné místo: ', 'Free spot: ', 'Вільне місце: ', 'Свободное место: ')
           || nxt.title || ' · ' || to_char(nxt.starts_at at time zone 'Europe/Prague', 'FMDD. FMMM. HH24:MI') else '' end,
    '/gym/' || p_gym);
end $$;

-- zkoušky starší než rok se mažou (pak jde zkusit znovu)
create or replace function public.gym_trials_purge()
returns void language sql security definer set search_path = public as $$
  delete from public.gym_trials where created_at < now() - interval '365 days';
$$;
revoke execute on function public.gym_trials_purge() from public, anon, authenticated;
do $$
begin
  perform cron.schedule('posilka-gym-trials-purge', '41 4 * * *', 'select public.gym_trials_purge()');
exception when others then
  raise notice 'pg_cron není k dispozici – staré zkušební vstupy se nemažou (%).', sqlerrm;
end $$;

revoke execute on function public._trial_state(uuid, uuid), public._trial_rows(uuid) from public, anon, authenticated;
revoke execute on function public.gym_trial(uuid), public.gym_trial_set(uuid, boolean, int, int, text), public.gym_trial_claim(uuid),
  public.gym_trials_list(uuid), public.gym_members_at_risk(uuid), public.gym_member_nudge(uuid, uuid) from public, anon;
grant execute on function public.gym_trial(uuid), public.gym_trial_set(uuid, boolean, int, int, text), public.gym_trial_claim(uuid),
  public.gym_trials_list(uuid), public.gym_members_at_risk(uuid), public.gym_member_nudge(uuid, uuid) to authenticated;

-- konec testovacího režimu maže i zkoušky
create or replace function public.admin_gym_test_end(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._admin_level(me) is distinct from 'owner' then raise exception 'Testovací režim má jen hlavní admin.'; end if;
  if not public._gym_test(p_gym) then raise exception 'Tahle posilovna není v testovacím režimu.'; end if;
  perform public._network_leave(p_gym);
  delete from public.gym_monthly_reports where gym_id = p_gym;
  delete from public.gym_export_links where gym_id = p_gym;
  delete from public.gym_plans where gym_id = p_gym;
  delete from public.gym_rewards where gym_id = p_gym;           -- + poukazy
  delete from public.gym_issues where gym_id = p_gym;            -- + „taky mi to vadí“
  delete from public.gym_pt_bookings where gym_id = p_gym;
  delete from public.gym_pt_offers where gym_id = p_gym;
  delete from public.gym_challenges where gym_id = p_gym;     -- + účastníci a odměny (XP se přepočítá)
  delete from public.gym_rankers where gym_id = p_gym;
  delete from public.gym_classes where gym_id = p_gym;        -- + termíny a přihlášky (i akce)
  delete from public.class_sessions where gym_id = p_gym;
  delete from public.gym_checkins where gym_id = p_gym;
  delete from public.gym_passes where gym_id = p_gym;         -- i ty do všech poboček (vstupy v jiných pobočkách zůstanou bez permanentky)
  delete from public.gym_members where gym_id = p_gym;
  delete from public.gym_news where gym_id = p_gym;           -- + příjemci cílených novinek
  delete from public.gym_reminder_log where gym_id = p_gym;
  delete from public.gym_trials where gym_id = p_gym;
  delete from public.gym_staff_invites where gym_id = p_gym;
  delete from public.gym_staff where gym_id = p_gym;
  delete from public.gym_profiles where gym_id = p_gym;
end $$;

-- zkušební vstupy jsou činnost v aplikaci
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
    union all select author_id, (created_at at time zone 'Europe/Prague')::date from public.workout_comments where created_at >= p_since
    union all select trainer_id, (created_at at time zone 'Europe/Prague')::date from public.coach_packages where created_at >= p_since
    union all select owner_id, (updated_at at time zone 'Europe/Prague')::date from public.training_programs where updated_at >= p_since
    union all select user_id, (created_at at time zone 'Europe/Prague')::date from public.gym_trials where created_at >= p_since
  ) a(u, d) where u is not null;
$$;
revoke execute on function public._activity_days(date) from public, anon, authenticated;
