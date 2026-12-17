-- Měsíční souhrn a export do CSV (17. 12. 2026, `docs/ucty-posiloven.md` fáze 19).
--  * `_gym_month_data(gym, měsíc)`: souhrnná čísla za kalendářní měsíc (vstupy, členové, permanentky, lekce, akce,
--    osobní tréninky, závady, odměny, výzvy). Bez jmen. Běžící měsíc se počítá „zatím“.
--  * `gym_monthly_reports`: snímek za uzavřený měsíc. Ukládá ho `gym_monthly_run()` 1. den v měsíci v 9:00 a pošle
--    majitelům a správcům upozornění (druh `clubs`). Snímek drží čísla i potom, co se staré termíny lekcí uklidí (90 dní).
--  * `gym_month_summary(gym, měsíc)`: měsíc + předchozí měsíc pro porovnání a seznam měsíců (nejvýš 12). Jen majitel a správce.
--  * Export do CSV: `gym_export_link` vytvoří odkaz platný 10 minut (nejvýš 5 stažení), Edge Function `gym-export`
--    ho vymění přes `gym_export_take` (jen service_role) za soubor. CSV se otevře v prohlížeči a stáhne se.
--    Obsahuje jména členů (posilovna je jejich správce údajů), proto jen majitel a správce a jen nevypršené členství.
--    `gym_export_links` se maže po dni, do `_activity_days` nepatří (je to jednorázový odkaz, ne činnost v aplikaci).

create table if not exists public.gym_monthly_reports (
  gym_id      uuid not null references public.gyms (id) on delete cascade,
  month       date not null check (extract(day from month) = 1),
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  primary key (gym_id, month)
);
alter table public.gym_monthly_reports enable row level security;
revoke all on public.gym_monthly_reports from anon, authenticated;

create table if not exists public.gym_export_links (
  token       text primary key default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  gym_id      uuid not null references public.gyms (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('members', 'checkins', 'passes')),
  since       date not null,
  until       date not null,
  uses        int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists gym_export_links_gym_fk_idx on public.gym_export_links (gym_id);
create index if not exists gym_export_links_user_idx on public.gym_export_links (user_id, created_at);
alter table public.gym_export_links enable row level security;
revoke all on public.gym_export_links from anon, authenticated;

-- název měsíce (1. pád; po „za“ je v češtině, ukrajinštině i ruštině stejný)
create or replace function public._month_name(p_lang text, p_month date)
returns text language sql immutable set search_path = public as $$
  select (case coalesce(p_lang, 'cs')
    when 'en' then array['January','February','March','April','May','June','July','August','September','October','November','December']
    when 'uk' then array['січень','лютий','березень','квітень','травень','червень','липень','серпень','вересень','жовтень','листопад','грудень']
    when 'ru' then array['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь']
    else array['leden','únor','březen','duben','květen','červen','červenec','srpen','září','říjen','listopad','prosinec'] end)
    [extract(month from p_month)::int]
$$;

-- ---------- souhrn za měsíc ----------
create or replace function public._gym_month_data(p_gym uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  m0 date := date_trunc('month', p_month)::date;
  m1 date := (date_trunc('month', p_month) + interval '1 month')::date;
  t0 timestamptz := (m0::timestamp at time zone 'Europe/Prague');
  t1 timestamptz := (m1::timestamp at time zone 'Europe/Prague');
  last_day date := least(m1 - 1, public._today());
  n_days int := greatest(1, least(m1 - 1, public._today()) - m0 + 1);
begin
  return (
    with v as materialized (
      select c.user_id, c.pass_id, c.by_user, (c.at at time zone 'Europe/Prague') as lt
        from public.gym_checkins c where c.gym_id = p_gym and c.at >= t0 and c.at < t1
    ),
    per_user as (select user_id, count(*) as n from v group by user_id),
    per_day as (select lt::date as day, count(*) as n from v group by 1),
    mem as materialized (select * from public.gym_members where gym_id = p_gym),
    ses as materialized (
      select s.id, s.title, s.capacity, s.cancelled_at, (gc.once_at is not null) as event,
             (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked') as booked,
             (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked' and b.attended) as came,
             (select count(*) from public.class_bookings b where b.session_id = s.id and b.status = 'booked' and b.attended = false) as noshow
        from public.class_sessions s
        left join public.gym_classes gc on gc.id = s.class_id
       where s.gym_id = p_gym and s.starts_at >= t0 and s.starts_at < least(t1, now())
    ),
    les as (select * from ses where not event),
    psold as (select * from public.gym_passes where gym_id = p_gym and cancelled_at is null and created_at >= t0 and created_at < t1)
    select jsonb_build_object(
      'month', m0,
      'partial', m1 > public._today(),
      'days', n_days,
      'visits', jsonb_build_object(
        'total', (select count(*) from v),
        'people', (select count(*) from per_user),
        'regular', (select count(*) from per_user where n >= 8),
        'self', (select count(*) from v where by_user = user_id),
        'with_pass', (select count(*) from v where pass_id is not null),
        'per_day', round((select count(*) from v)::numeric / n_days, 1),
        'best_day', (select jsonb_build_object('day', day, 'n', n) from per_day order by n desc, day limit 1),
        'wd', (select extract(isodow from lt)::int from v group by 1 order by count(*) desc, 1 limit 1),
        'h', (select extract(hour from lt)::int from v group by 1 order by count(*) desc, 1 limit 1)
      ),
      'members', jsonb_build_object(
        'joined', (select count(*) from mem where joined_at >= t0 and joined_at < t1),
        'ended', (select count(*) from mem where status = 'ended' and ended_at >= t0 and ended_at < t1),
        'active', (select count(*) from mem where joined_at < least(t1, now())
                     and (status = 'active' or (status = 'ended' and ended_at >= least(t1, now()))))
      ),
      'passes', jsonb_build_object(
        'sold', (select count(*) from psold),
        'time', (select count(*) from psold where kind = 'time'),
        'entries', (select count(*) from psold where kind = 'entries')
      ),
      'classes', jsonb_build_object(
        'held', (select count(*) from les where cancelled_at is null),
        'cancelled', (select count(*) from les where cancelled_at is not null),
        'booked', (select coalesce(sum(booked), 0) from les where cancelled_at is null),
        'occupancy', (select round(100.0 * sum(booked) / nullif(sum(capacity), 0)) from les where cancelled_at is null),
        'came', (select coalesce(sum(came), 0) from les where cancelled_at is null),
        'noshow', (select coalesce(sum(noshow), 0) from les where cancelled_at is null),
        'top', (select title from les where cancelled_at is null group by title order by sum(booked) desc, title limit 1)
      ),
      'events', jsonb_build_object(
        'held', (select count(*) from ses where event and cancelled_at is null),
        'booked', (select coalesce(sum(booked), 0) from ses where event and cancelled_at is null)
      ),
      'pt', (select count(*) from public.gym_pt_bookings b where b.gym_id = p_gym and b.status = 'confirmed'
               and b.starts_at >= t0 and b.starts_at < least(t1, now())),
      'issues', jsonb_build_object(
        'reported', (select count(*) from public.gym_issues i where i.gym_id = p_gym and i.created_at >= t0 and i.created_at < t1),
        'resolved', (select count(*) from public.gym_issues i where i.gym_id = p_gym and i.status = 'resolved'
                       and i.updated_at >= t0 and i.updated_at < t1)
      ),
      'rewards', jsonb_build_object(
        'earned', (select count(*) from public.gym_reward_vouchers r where r.gym_id = p_gym and r.earned_at >= t0 and r.earned_at < t1),
        'used', (select count(*) from public.gym_reward_vouchers r where r.gym_id = p_gym and r.used_at >= t0 and r.used_at < t1)
      ),
      'challenges', jsonb_build_object(
        'count', (select count(*) from public.gym_challenges c where c.gym_id = p_gym and c.cancelled_at is null
                    and c.starts_on <= last_day and c.ends_on >= m0),
        'completed', (select count(*) from public.gym_challenge_members m join public.gym_challenges c on c.id = m.challenge_id
                        where c.gym_id = p_gym and m.completed_at >= t0 and m.completed_at < t1)
      )
    )
  );
end $$;
revoke execute on function public._gym_month_data(uuid, date) from public, anon, authenticated;

-- Měsíc pro aplikaci: uložený snímek, jinak spočítaný; k tomu předchozí měsíc a seznam měsíců (od ověření, nejvýš 12)
create or replace function public.gym_month_summary(p_gym uuid, p_month date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  cur date := date_trunc('month', public._today())::date;
  f0 date;
  m0 date;
  pm date;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Měsíční souhrn vidí majitel a správce posilovny.'; end if;
  if not public._gym_verified(p_gym) then raise exception 'Statistiky má jen ověřená posilovna.'; end if;
  f0 := greatest(
    least(date_trunc('month', (select verified_at from public.gym_profiles where gym_id = p_gym) at time zone 'Europe/Prague')::date,
          coalesce((select min(month) from public.gym_monthly_reports where gym_id = p_gym), cur)),
    (cur - interval '11 months')::date);
  m0 := least(cur, greatest(f0, coalesce(date_trunc('month', p_month)::date, cur)));
  pm := (m0 - interval '1 month')::date;
  return jsonb_build_object(
    'gym', (select name from public.gyms where id = p_gym),
    'month', m0,
    'months', (select jsonb_agg(g::date order by g desc) from generate_series(f0, cur, interval '1 month') g),
    'data', coalesce((select data from public.gym_monthly_reports where gym_id = p_gym and month = m0), public._gym_month_data(p_gym, m0)),
    'prev', case when pm >= f0 then
      coalesce((select data from public.gym_monthly_reports where gym_id = p_gym and month = pm), public._gym_month_data(p_gym, pm)) end
  );
end $$;
revoke execute on function public.gym_month_summary(uuid, date) from public, anon;
grant execute on function public.gym_month_summary(uuid, date) to authenticated;

-- 1. den v měsíci v 9:00: snímek za minulý měsíc + upozornění majitelům a správcům; každou hodinu úklid odkazů na export
create or replace function public.gym_monthly_run(p_force boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare
  d date := public._today();
  m0 date := (date_trunc('month', public._today()) - interval '1 month')::date;
  t1 timestamptz := (date_trunc('month', public._today())::timestamp at time zone 'Europe/Prague');
  sent int := 0;
  r record;
  s record;
  x jsonb;
  prev jsonb;
  tot int;
  chg text;
begin
  delete from public.gym_export_links where created_at < now() - interval '1 day';
  if not p_force and (extract(day from d) <> 1 or extract(hour from now() at time zone 'Europe/Prague') <> 9) then return 0; end if;
  for r in
    select gp.gym_id, g.name from public.gym_profiles gp join public.gyms g on g.id = gp.gym_id
     where gp.verified_at is not null and gp.verified_at < t1 and public._gym_verified(gp.gym_id)
  loop
    x := public._gym_month_data(r.gym_id, m0);
    insert into public.gym_monthly_reports (gym_id, month, data) values (r.gym_id, m0, x) on conflict do nothing;
    continue when not found;
    tot := (x -> 'visits' ->> 'total')::int;
    continue when tot = 0 and (x -> 'classes' ->> 'held')::int = 0 and (x -> 'members' ->> 'joined')::int = 0;
    prev := (select data from public.gym_monthly_reports where gym_id = r.gym_id and month = (m0 - interval '1 month')::date);
    chg := case when (prev -> 'visits' ->> 'total')::int > 0 then
      ' (' || to_char(round(100.0 * (tot - (prev -> 'visits' ->> 'total')::int) / (prev -> 'visits' ->> 'total')::int), 'FMSG990') || ' %)' else '' end;
    for s in
      select st.user_id, coalesce(p.lang, 'cs') as lang
        from public.gym_staff st join public.profiles p on p.id = st.user_id
       where st.gym_id = r.gym_id and st.role in ('owner', 'manager') and public.module_on('clubs', st.user_id)
    loop
      perform public._notify(s.user_id, 'clubs',
        r.name || ': ' || public._l(s.lang, 'souhrn za ', 'summary for ', 'підсумок за ', 'итоги за ') || public._month_name(s.lang, m0),
        public._l(s.lang, 'Vstupy: ', 'Check-ins: ', 'Відвідування: ', 'Посещения: ') || tot || chg || ' · '
          || public._l(s.lang, 'noví členové: ', 'new members: ', 'нові учасники: ', 'новые участники: ') || (x -> 'members' ->> 'joined'),
        '/gym-report/' || r.gym_id || '?month=' || to_char(m0, 'YYYY-MM'));
      sent := sent + 1;
    end loop;
  end loop;
  return sent;
end $$;
revoke execute on function public.gym_monthly_run(boolean) from public, anon, authenticated;

-- ---------- export do CSV ----------
-- jedna buňka/řádek CSV pro Excel v češtině (oddělovač ;), hodnoty začínající = + - @ dostanou apostrof (vzorce)
create or replace function public._csv_row(variadic p text[])
returns text language sql immutable set search_path = public as $$
  select string_agg(
    case when w is null then ''
         when w ~ '[;"\r\n]' then '"' || replace(w, '"', '""') || '"'
         else w end, ';' order by i)
    from (select case when v ~ '^[=+\-@]' then '''' || v else v end as w, i
            from unnest(p) with ordinality as u(v, i)) x
$$;

create or replace function public.gym_export_link(p_gym uuid, p_kind text, p_from date default null, p_to date default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  t date := least(coalesce(p_to, public._today()), public._today());
  f date := coalesce(p_from, date_trunc('month', least(coalesce(p_to, public._today()), public._today()))::date);
  tok text;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Export může jen majitel a správce posilovny.'; end if;
  if not public._gym_verified(p_gym) then raise exception 'Export má jen ověřená posilovna.'; end if;
  if p_kind is null or p_kind not in ('members', 'checkins', 'passes') then raise exception 'Neznámý druh exportu.'; end if;
  if f > t or t - f > 366 then raise exception 'Export vstupů jde nejvýš za rok.'; end if;
  if (select count(*) from public.gym_export_links where user_id = me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Exportů je dnes moc, zkus to zítra.';
  end if;
  insert into public.gym_export_links (gym_id, user_id, kind, since, until) values (p_gym, me, p_kind, f, t) returning token into tok;
  return tok;
end $$;
revoke execute on function public.gym_export_link(uuid, text, date, date) from public, anon;
grant execute on function public.gym_export_link(uuid, text, date, date) to authenticated;

-- Edge Function gym-export: odkaz → {filename, csv}; null = neplatný, vypršelý nebo už bez práv
create or replace function public.gym_export_take(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  x public.gym_export_links;
  L text;
  d date := public._today();
  body text;
  fname text;
begin
  select * into x from public.gym_export_links where token = p_token;
  if not found or x.created_at < now() - interval '10 minutes' or x.uses >= 5 then return null; end if;
  if not public._gym_manager(x.gym_id, x.user_id) or not public._gym_verified(x.gym_id) or not public.module_on('clubs', x.user_id) then
    return null;
  end if;
  update public.gym_export_links set uses = uses + 1 where token = p_token;
  L := coalesce((select lang from public.profiles where id = x.user_id), 'cs');

  if x.kind = 'members' then
    with mem as (
      select m.*, p.name, p.nick from public.gym_members m join public.profiles p on p.id = m.user_id
       where m.gym_id = x.gym_id and m.status in ('active', 'pending')
    ), ps as (
      select ps.user_id, string_agg(ps.title, ', ' order by ps.created_at) as titles,
             sum(ps.entries_left) filter (where ps.kind = 'entries') as left_n, max(ps.valid_until) as until
        from public.gym_passes ps
       where ps.gym_id = x.gym_id and ps.cancelled_at is null and ps.valid_from <= d
         and ((ps.kind = 'time' and ps.valid_until >= d)
           or (ps.kind = 'entries' and ps.entries_left > 0 and (ps.valid_until is null or ps.valid_until >= d)))
       group by ps.user_id
    )
    select public._csv_row(
             public._l(L, 'Jméno', 'Name', 'Ім''я', 'Имя'), public._l(L, 'Přezdívka', 'Nickname', 'Нікнейм', 'Никнейм'),
             public._l(L, 'Stav', 'Status', 'Статус', 'Статус'), public._l(L, 'Členem od', 'Member since', 'Учасник з', 'Участник с'),
             public._l(L, 'Poslední návštěva', 'Last visit', 'Останній візит', 'Последний визит'),
             public._l(L, 'Návštěvy za 30 dní', 'Visits in 30 days', 'Візити за 30 днів', 'Визиты за 30 дней'),
             public._l(L, 'Návštěvy celkem', 'Visits in total', 'Візити загалом', 'Всего визитов'),
             public._l(L, 'Platná permanentka', 'Valid pass', 'Чинний абонемент', 'Действующий абонемент'),
             public._l(L, 'Zbývá vstupů', 'Entries left', 'Залишилось входів', 'Осталось входов'),
             public._l(L, 'Platí do', 'Valid until', 'Діє до', 'Действует до'))
           || coalesce(E'\r\n' || string_agg(public._csv_row(
             m.name, m.nick,
             case m.status when 'active' then public._l(L, 'aktivní', 'active', 'активний', 'активный')
                           else public._l(L, 'čeká na schválení', 'waiting for approval', 'очікує схвалення', 'ожидает одобрения') end,
             to_char(m.joined_at at time zone 'Europe/Prague', 'YYYY-MM-DD'),
             (select to_char(max(c.at) at time zone 'Europe/Prague', 'YYYY-MM-DD') from public.gym_checkins c
               where c.gym_id = x.gym_id and c.user_id = m.user_id),
             (select count(*)::text from public.gym_checkins c where c.gym_id = x.gym_id and c.user_id = m.user_id
                 and c.at >= now() - interval '30 days'),
             (select count(*)::text from public.gym_checkins c where c.gym_id = x.gym_id and c.user_id = m.user_id),
             ps.titles, ps.left_n::text, to_char(ps.until, 'YYYY-MM-DD')), E'\r\n' order by m.status, m.name), '')
      into body
      from mem m left join ps on ps.user_id = m.user_id;
    fname := public._l(L, 'clenove', 'members', 'members', 'members');

  elsif x.kind = 'checkins' then
    select public._csv_row(
             public._l(L, 'Datum', 'Date', 'Дата', 'Дата'), public._l(L, 'Čas', 'Time', 'Час', 'Время'),
             public._l(L, 'Jméno', 'Name', 'Ім''я', 'Имя'), public._l(L, 'Přezdívka', 'Nickname', 'Нікнейм', 'Никнейм'),
             public._l(L, 'Permanentka', 'Pass', 'Абонемент', 'Абонемент'),
             public._l(L, 'Zapsáno', 'Recorded by', 'Записано', 'Записано'))
           || coalesce(E'\r\n' || string_agg(public._csv_row(
             to_char(c.lt, 'YYYY-MM-DD'), to_char(c.lt, 'HH24:MI'), c.name, c.nick, c.title,
             case when c.self then public._l(L, 'sám u vstupu', 'self check-in', 'самостійно', 'самостоятельно')
                  else public._l(L, 'recepce', 'reception', 'рецепція', 'ресепшн') end), E'\r\n' order by c.lt), '')
      into body
      from (
        select (c.at at time zone 'Europe/Prague') as lt, p.name, p.nick, ps.title, c.by_user = c.user_id as self
          from public.gym_checkins c
          join public.gym_members m on m.gym_id = c.gym_id and m.user_id = c.user_id and m.status <> 'ended'
          join public.profiles p on p.id = c.user_id
          left join public.gym_passes ps on ps.id = c.pass_id
         where c.gym_id = x.gym_id
           and c.at >= (x.since::timestamp at time zone 'Europe/Prague')
           and c.at < ((x.until + 1)::timestamp at time zone 'Europe/Prague')
         order by c.at limit 100000
      ) c;
    fname := public._l(L, 'vstupy', 'checkins', 'checkins', 'checkins') || '-' || to_char(x.since, 'YYYY-MM-DD');

  else
    select public._csv_row(
             public._l(L, 'Jméno', 'Name', 'Ім''я', 'Имя'), public._l(L, 'Přezdívka', 'Nickname', 'Нікнейм', 'Никнейм'),
             public._l(L, 'Permanentka', 'Pass', 'Абонемент', 'Абонемент'), public._l(L, 'Druh', 'Type', 'Тип', 'Тип'),
             public._l(L, 'Platí od', 'Valid from', 'Діє з', 'Действует с'), public._l(L, 'Platí do', 'Valid until', 'Діє до', 'Действует до'),
             public._l(L, 'Vstupů', 'Entries', 'Входів', 'Входов'), public._l(L, 'Zbývá vstupů', 'Entries left', 'Залишилось входів', 'Осталось входов'),
             public._l(L, 'Zapsáno', 'Added', 'Додано', 'Добавлено'), public._l(L, 'Stav', 'Status', 'Статус', 'Статус'),
             public._l(L, 'Poznámka', 'Note', 'Примітка', 'Примечание'))
           || coalesce(E'\r\n' || string_agg(public._csv_row(
             p.name, p.nick, ps.title,
             case ps.kind when 'time' then public._l(L, 'časová', 'time', 'часовий', 'временной')
                          else public._l(L, 'vstupová', 'entries', 'на входи', 'на входы') end,
             to_char(ps.valid_from, 'YYYY-MM-DD'), to_char(ps.valid_until, 'YYYY-MM-DD'), ps.entries_total::text, ps.entries_left::text,
             to_char(ps.created_at at time zone 'Europe/Prague', 'YYYY-MM-DD'),
             case when ps.cancelled_at is not null then public._l(L, 'zrušená', 'cancelled', 'скасований', 'отменён')
                  when ps.valid_until < d then public._l(L, 'vypršela', 'expired', 'закінчився', 'истёк')
                  when ps.kind = 'entries' and ps.entries_left = 0 then public._l(L, 'vyčerpaná', 'used up', 'використаний', 'использован')
                  when ps.valid_from > d then public._l(L, 'od ', 'from ', 'з ', 'с ') || to_char(ps.valid_from, 'YYYY-MM-DD')
                  else public._l(L, 'platná', 'valid', 'чинний', 'действует') end,
             ps.note), E'\r\n' order by ps.created_at desc), '')
      into body
      from public.gym_passes ps
      join public.gym_members m on m.gym_id = ps.gym_id and m.user_id = ps.user_id and m.status <> 'ended'
      join public.profiles p on p.id = ps.user_id
     where ps.gym_id = x.gym_id;
    fname := public._l(L, 'permanentky', 'passes', 'passes', 'passes');
  end if;

  return jsonb_build_object('filename', 'posilka-' || fname || '-' || to_char(least(x.until, d), 'YYYY-MM-DD') || '.csv', 'csv', body);
end $$;
revoke execute on function public.gym_export_take(text) from public, anon, authenticated;
grant execute on function public.gym_export_take(text) to service_role;

-- konec testovacího režimu maže i souhrny a odkazy na export
create or replace function public.admin_gym_test_end(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._admin_level(me) is distinct from 'owner' then raise exception 'Testovací režim má jen hlavní admin.'; end if;
  if not public._gym_test(p_gym) then raise exception 'Tahle posilovna není v testovacím režimu.'; end if;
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
  perform cron.schedule('posilka-gym-monthly', '13 * * * *', 'select public.gym_monthly_run()');
exception when others then
  raise notice 'pg_cron není k dispozici – měsíční souhrny posiloven se neposílají (%).', sqlerrm;
end $$;
