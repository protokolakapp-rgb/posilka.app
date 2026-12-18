-- Trenéři – menší upgrade, část 2 (18. 12. 2026): balíčky tréninků s evidencí plateb a šablona tréninku od trenéra.
--  * `coach_packages` (např. 10 tréninků za 6 000 Kč), `coach_package_uses` (odečtený trénink – ručně, nebo sám po
--    proběhlém potvrzeném termínu přes pg_cron `posilka-coach-packages`), `coach_payments` (zaplaceno kolik a kdy).
--    Jen evidence – v aplikaci se neplatí. Vidí trenér a jeho klient.
--  * Šablona od trenéra: `coach_template_send` zkopíruje trenérovu šablonu klientovi (`workout_templates.from_trainer`).
--    Spouštěč `_workout_templates_guard` jinak vlastníka vždy přepíše na přihlášeného – výjimku dovolí jen
--    nastavení `posilka.tpl_for` uvnitř téhle funkce (z aplikace ho nastavit nejde).
--  * `trainer_attention` má navíc důvody `owes` (dluží) a `package` (zbývá 0–1 trénink).

create table if not exists public.coach_packages (
  id              uuid primary key default gen_random_uuid(),
  trainer_id      uuid not null references public.profiles (id) on delete cascade,
  client_id       uuid not null references public.profiles (id) on delete cascade,
  title           text not null check (char_length(title) between 2 and 60),
  sessions_total  int not null check (sessions_total between 1 and 200),
  price           numeric(10, 2) check (price is null or price between 0 and 1000000),
  valid_until     date,
  note            text check (note is null or char_length(note) <= 200),
  created_at      timestamptz not null default now(),
  closed_at       timestamptz
);
create index if not exists coach_packages_trainer_idx on public.coach_packages (trainer_id, client_id);
create index if not exists coach_packages_client_idx on public.coach_packages (client_id);

create table if not exists public.coach_package_uses (
  id          uuid primary key default gen_random_uuid(),
  package_id  uuid not null references public.coach_packages (id) on delete cascade,
  session_id  uuid unique references public.sessions (id) on delete set null,
  used_at     timestamptz not null default now(),
  by_user     uuid references public.profiles (id) on delete set null
);
create index if not exists coach_package_uses_pkg_idx on public.coach_package_uses (package_id, used_at);
create index if not exists coach_package_uses_by_idx on public.coach_package_uses (by_user);

create table if not exists public.coach_payments (
  id          uuid primary key default gen_random_uuid(),
  package_id  uuid not null references public.coach_packages (id) on delete cascade,
  amount      numeric(10, 2) not null check (amount > 0 and amount <= 1000000),
  paid_on     date not null default current_date,
  note        text check (note is null or char_length(note) <= 120),
  by_user     uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists coach_payments_pkg_idx on public.coach_payments (package_id);
create index if not exists coach_payments_by_idx on public.coach_payments (by_user);

alter table public.coach_packages enable row level security;
alter table public.coach_package_uses enable row level security;
alter table public.coach_payments enable row level security;
revoke all on public.coach_packages, public.coach_package_uses, public.coach_payments from anon, authenticated;

-- trenér klienta (jen skutečný trenér a zapnutý modul)
create or replace function public._require_coach_of(p_client uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('trainers', me) then raise exception 'Trenéři teď nejsou zapnutí.'; end if;
  if not public._is_trainer(me) or not exists (select 1 from public.profiles where id = p_client and trainer_id = me and id <> me) then
    raise exception 'Tohle není tvůj klient.';
  end if;
  return me;
end $$;
revoke execute on function public._require_coach_of(uuid) from public, anon, authenticated;

create or replace function public._package_row(x public.coach_packages, p_full boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', x.id, 'title', x.title, 'sessions_total', x.sessions_total, 'price', x.price, 'valid_until', x.valid_until, 'note', x.note,
    'created_at', x.created_at, 'closed', x.closed_at is not null,
    'used', u.n, 'left', greatest(0, x.sessions_total - u.n), 'paid', p.s,
    'owed', case when x.price is not null then greatest(0, x.price - p.s) end,
    'expired', x.valid_until is not null and x.valid_until < public._today(),
    'uses', case when p_full then (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', used_at, 'session', session_id is not null) order by used_at desc), '[]'::jsonb)
                                    from (select * from public.coach_package_uses where package_id = x.id order by used_at desc limit 20) q) end,
    'payments', case when p_full then (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'amount', amount, 'paid_on', paid_on, 'note', note) order by paid_on desc, created_at desc), '[]'::jsonb)
                                        from public.coach_payments where package_id = x.id) end)
    from (select count(*)::int as n from public.coach_package_uses where package_id = x.id) u,
         (select coalesce(sum(amount), 0) as s from public.coach_payments where package_id = x.id) p;
$$;
revoke execute on function public._package_row(public.coach_packages, boolean) from public, anon, authenticated;

-- balíčky klienta: trenér klienta, nebo klient sám (od svého současného trenéra; uzavřené za 90 dní)
create or replace function public.coach_packages(p_client uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c uuid := coalesce(p_client, auth.uid());
  t uuid;
begin
  if me is null or not public.module_on('trainers', me) then return '[]'::jsonb; end if;
  if c = me then
    select trainer_id into t from public.profiles where id = me;
  else
    perform public._require_coach_of(c);
    t := me;
  end if;
  if t is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(public._package_row(x, true) order by x.closed_at is not null, x.created_at desc)
                     from public.coach_packages x
                    where x.client_id = c and x.trainer_id = t and (x.closed_at is null or x.closed_at > now() - interval '90 days')), '[]'::jsonb);
end $$;

create or replace function public.coach_package_save(p_client uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_coach_of(p_client);
  id_ uuid;
  paid numeric;
  L text;
begin
  if (select count(*) from public.coach_packages where trainer_id = me and client_id = p_client and closed_at is null) >= 5 then
    raise exception 'Klient má nejvýš 5 otevřených balíčků – nějaký uzavři.';
  end if;
  begin
    insert into public.coach_packages (trainer_id, client_id, title, sessions_total, price, valid_until, note)
    values (me, p_client, left(trim(coalesce(p ->> 'title', '')), 60), (p ->> 'sessions')::int, nullif(p ->> 'price', '')::numeric,
            nullif(p ->> 'valid_until', '')::date, nullif(left(trim(coalesce(p ->> 'note', '')), 200), ''))
    returning id into id_;
  exception when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or numeric_value_out_of_range then
    raise exception 'Zkontroluj balíček: název, počet tréninků 1–200, cena.';
  end;
  paid := nullif(p ->> 'paid', '')::numeric;
  if paid > 0 then insert into public.coach_payments (package_id, amount, by_user) values (id_, paid, me); end if;
  select coalesce(lang, 'cs') into L from public.profiles where id = p_client;
  perform public._notify(p_client, 'coach', public._l(L, 'Nový balíček tréninků', 'New training package', 'Новий пакет тренувань', 'Новый пакет тренировок'),
    left(trim(p ->> 'title'), 60), '/');
  return id_;
end $$;

-- odečíst (+1) nebo vrátit poslední (−1) trénink
create or replace function public.coach_package_use(p_package uuid, p_delta int default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  x public.coach_packages;
  me uuid;
  lft int;
  L text;
begin
  select * into x from public.coach_packages where id = p_package for update;
  if not found then raise exception 'Balíček nenalezen.'; end if;
  me := public._require_coach_of(x.client_id);
  if x.trainer_id <> me then raise exception 'Balíček nenalezen.'; end if;
  if p_delta >= 0 then
    if x.closed_at is not null then raise exception 'Balíček je uzavřený.'; end if;
    if (select count(*) from public.coach_package_uses where package_id = x.id) >= x.sessions_total then raise exception 'Balíček je vyčerpaný.'; end if;
    insert into public.coach_package_uses (package_id, by_user) values (x.id, me);
    lft := x.sessions_total - (select count(*) from public.coach_package_uses where package_id = x.id);
    if lft = 1 then
      select coalesce(lang, 'cs') into L from public.profiles where id = x.client_id;
      perform public._notify(x.client_id, 'coach', public._l(L, 'Zbývá poslední trénink z balíčku', 'One session left in your package',
        'Залишилося останнє тренування в пакеті', 'Осталась последняя тренировка в пакете'), x.title, '/');
    end if;
  else
    delete from public.coach_package_uses where id = (select id from public.coach_package_uses where package_id = x.id order by used_at desc limit 1);
  end if;
  return public._package_row((select p from public.coach_packages p where p.id = x.id), true);
end $$;

create or replace function public.coach_payment_add(p_package uuid, p_amount numeric, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare x public.coach_packages; me uuid;
begin
  select * into x from public.coach_packages where id = p_package;
  if not found then raise exception 'Balíček nenalezen.'; end if;
  me := public._require_coach_of(x.client_id);
  if x.trainer_id <> me then raise exception 'Balíček nenalezen.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'Zadej částku.'; end if;
  insert into public.coach_payments (package_id, amount, note, by_user) values (x.id, round(p_amount, 2), nullif(left(trim(coalesce(p_note, '')), 120), ''), me);
end $$;

create or replace function public.coach_payment_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare x public.coach_packages;
begin
  select k.* into x from public.coach_packages k join public.coach_payments pm on pm.package_id = k.id where pm.id = p_id;
  if not found then raise exception 'Platba nenalezena.'; end if;
  perform public._require_coach_of(x.client_id);
  if x.trainer_id <> auth.uid() then raise exception 'Platba nenalezena.'; end if;
  delete from public.coach_payments where id = p_id;
end $$;

create or replace function public.coach_package_close(p_package uuid, p_close boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare x public.coach_packages;
begin
  select * into x from public.coach_packages where id = p_package;
  if not found then raise exception 'Balíček nenalezen.'; end if;
  perform public._require_coach_of(x.client_id);
  if x.trainer_id <> auth.uid() then raise exception 'Balíček nenalezen.'; end if;
  update public.coach_packages set closed_at = case when p_close then now() end where id = x.id;
end $$;

revoke execute on function public.coach_packages(uuid), public.coach_package_save(uuid, jsonb), public.coach_package_use(uuid, int),
  public.coach_payment_add(uuid, numeric, text), public.coach_payment_delete(uuid), public.coach_package_close(uuid, boolean) from public, anon;
grant execute on function public.coach_packages(uuid), public.coach_package_save(uuid, jsonb), public.coach_package_use(uuid, int),
  public.coach_payment_add(uuid, numeric, text), public.coach_payment_delete(uuid), public.coach_package_close(uuid, boolean) to authenticated;

-- po proběhlém potvrzeném termínu se sám odečte trénink z nejstaršího otevřeného balíčku (jednou za termín)
create or replace function public.coach_packages_tick()
returns int language plpgsql security definer set search_path = public as $$
declare
  s record;
  pk uuid;
  n int := 0;
  lft int;
  L text;
begin
  for s in
    select ss.* from public.sessions ss
     where ss.status = 'confirmed' and ss.start_at + make_interval(mins => ss.duration) <= now()
       and ss.start_at > now() - interval '7 days'
       and not exists (select 1 from public.coach_package_uses u where u.session_id = ss.id)
  loop
    select k.id into pk from public.coach_packages k
     where k.trainer_id = s.trainer_id and k.client_id = s.client_id and k.closed_at is null
       and (k.valid_until is null or k.valid_until >= (s.start_at at time zone 'Europe/Prague')::date)
       and (select count(*) from public.coach_package_uses u where u.package_id = k.id) < k.sessions_total
     order by k.created_at limit 1;
    continue when pk is null;
    insert into public.coach_package_uses (package_id, session_id, used_at) values (pk, s.id, s.start_at) on conflict (session_id) do nothing;
    n := n + 1;
    select k.sessions_total - (select count(*) from public.coach_package_uses u where u.package_id = k.id) into lft from public.coach_packages k where k.id = pk;
    if lft = 1 then
      select coalesce(lang, 'cs') into L from public.profiles where id = s.client_id;
      perform public._notify(s.client_id, 'coach', public._l(L, 'Zbývá poslední trénink z balíčku', 'One session left in your package',
        'Залишилося останнє тренування в пакеті', 'Осталась последняя тренировка в пакете'), (select title from public.coach_packages where id = pk), '/');
    end if;
  end loop;
  return n;
end $$;
revoke execute on function public.coach_packages_tick() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('posilka-coach-packages', '7 * * * *', 'select public.coach_packages_tick()');
exception when others then
  raise notice 'pg_cron není k dispozici – tréninky z balíčků se po termínu neodečítají samy (%).', sqlerrm;
end $$;

-- ---------- šablona od trenéra ----------
alter table public.workout_templates add column if not exists from_trainer uuid references public.profiles (id) on delete set null;
alter table public.workout_templates add column if not exists trainer_note text check (trainer_note is null or char_length(trainer_note) <= 300);
create index if not exists workout_templates_from_trainer_idx on public.workout_templates (from_trainer) where from_trainer is not null;

create or replace function public._workout_templates_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    -- šablona je vždy tvoje; výjimka jen pro coach_template_send (nastavení posilka.tpl_for, z aplikace nedostupné)
    if coalesce(current_setting('posilka.tpl_for', true), '') = new.owner_id::text then
      null;
    else
      new.owner_id := coalesce(auth.uid(), new.owner_id);
      new.from_trainer := null;
      new.trainer_note := null;
    end if;
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.workout_templates where owner_id = new.owner_id) >= 50 then
    raise exception 'Šablon můžeš mít nejvýš 50 – nějakou smaž.';
  end if;
  if tg_op = 'UPDATE' then
    new.owner_id := old.owner_id; new.created_at := old.created_at; new.updated_at := now();
    new.from_trainer := old.from_trainer;
  end if;
  return new;
end $$;

create or replace function public.coach_template_send(p_client uuid, p_template uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_coach_of(p_client);
  t public.workout_templates;
  id_ uuid;
  L text;
begin
  select * into t from public.workout_templates where id = p_template and owner_id = me;
  if not found then raise exception 'Šablona nenalezena.'; end if;
  if (select count(*) from public.workout_templates where from_trainer = me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Šablon je dnes moc, zkus to zítra.';
  end if;
  if (select count(*) from public.workout_templates where owner_id = p_client) >= 50 then
    raise exception 'Klient má plno šablon (50).';
  end if;
  perform set_config('posilka.tpl_for', p_client::text, true);
  insert into public.workout_templates (owner_id, name, exercises, rest_sec, from_trainer, trainer_note)
  values (p_client, t.name, t.exercises, t.rest_sec, me, nullif(left(trim(coalesce(p_note, '')), 300), ''))
  returning id into id_;
  perform set_config('posilka.tpl_for', '', true);
  select coalesce(lang, 'cs') into L from public.profiles where id = p_client;
  perform public._notify(p_client, 'coach', public._l(L, 'Trenér ti poslal trénink', 'Your trainer sent you a workout',
    'Тренер надіслав тобі тренування', 'Тренер прислал тебе тренировку'), t.name, '/workout-new?template=' || id_);
  return id_;
end $$;
revoke execute on function public.coach_template_send(uuid, uuid, text) from public, anon;
grant execute on function public.coach_template_send(uuid, uuid, text) to authenticated;

-- klient: šablony od trenéra za 14 dní, které ještě nespustil (Přehled)
create or replace function public.my_coach_templates()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'note', t.trainer_note, 'trainer', p.name, 'created_at', t.created_at)
                    order by t.created_at desc), '[]'::jsonb)
    from public.workout_templates t join public.profiles p on p.id = t.from_trainer
   where t.owner_id = auth.uid() and t.used_at is null and t.created_at > now() - interval '14 days'
     and public.module_on('trainers', auth.uid());
$$;
revoke execute on function public.my_coach_templates() from public, anon;
grant execute on function public.my_coach_templates() to authenticated;

-- ---------- kdo potřebuje pozornost: + dluží, balíček končí ----------
create or replace function public.trainer_attention()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  d date := public._today();
begin
  if me is null or not public._is_trainer(me) or not public.module_on('trainers', me) then return '[]'::jsonb; end if;
  return coalesce((
    with cl as (select id, name, created_at from public.profiles where trainer_id = me and id <> me),
    -- série cviků s váhou za 8 týdnů (jméno cviku bez ohledu na velikost písmen)
    ex as (
      select w.client_id, w.date, lower(trim(e ->> 'name')) as k, e ->> 'name' as nm, (e ->> 'weight')::numeric as kg
        from public.workouts w join cl on cl.id = w.client_id
        cross join lateral jsonb_array_elements(w.exercises) e
       where w.date >= d - 56 and coalesce((e ->> 'weight')::numeric, 0) > 0
    ),
    prior_max as (   -- rekord před posledními 7 dny (celá historie)
      select w.client_id, lower(trim(e ->> 'name')) as k, max((e ->> 'weight')::numeric) as kg
        from public.workouts w join cl on cl.id = w.client_id
        cross join lateral jsonb_array_elements(w.exercises) e
       where w.date < d - 6 and coalesce((e ->> 'weight')::numeric, 0) > 0
       group by 1, 2
    ),
    rec as (
      select distinct on (x.client_id) x.client_id, x.nm, x.kg
        from (select client_id, k, (array_agg(nm order by date desc))[1] as nm, max(kg) as kg from ex where date >= d - 6 group by 1, 2) x
        join prior_max p on p.client_id = x.client_id and p.k = x.k and x.kg > p.kg
       order by x.client_id, x.kg - p.kg desc
    ),
    stall as (   -- nejčastější cvik posledních 4 týdnů, který proti předchozím 4 týdnům nepřidal
      select distinct on (a.client_id) a.client_id, a.nm, a.kg
        from (select client_id, k, (array_agg(nm order by date desc))[1] as nm, max(kg) as kg, count(distinct date) as n from ex where date >= d - 27 group by 1, 2) a
        join (select client_id, k, max(kg) as kg from ex where date < d - 27 group by 1, 2) b on b.client_id = a.client_id and b.k = a.k
       where a.n >= 4 and a.kg <= b.kg
       order by a.client_id, a.n desc
    ),
    last_w as (select client_id, max(date) as last from public.workouts where client_id in (select id from cl) group by 1),
    food as (
      select client_id,
             count(distinct date) filter (where date between d - 17 and d - 4) as before_days,
             count(*) filter (where date >= d - 2) as recent
        from public.food_entries where client_id in (select id from cl) and date >= d - 17 group by 1
    ),
    pkg as (
      select k.client_id,
             sum(greatest(0, k.price - coalesce((select sum(p.amount) from public.coach_payments p where p.package_id = k.id), 0))) filter (where k.price is not null) as owed,
             min(k.sessions_total - (select count(*) from public.coach_package_uses u where u.package_id = k.id)) as min_left
        from public.coach_packages k
       where k.trainer_id = me and k.closed_at is null and k.client_id in (select id from cl)
       group by k.client_id
    ),
    reply as (
      select w.client_id, count(*) as n, (array_agg(w.id order by wc.created_at desc))[1] as workout_id
        from public.workout_comments wc join public.workouts w on w.id = wc.workout_id
       where w.client_id in (select id from cl) and wc.author_id = w.client_id and wc.seen_at is null
         and wc.created_at >= coalesce((select trainer_since from public.profiles where id = w.client_id), '-infinity'::timestamptz)
       group by 1
    ),
    items as (
      select cl.id, cl.name, l.last,
        array_remove(array[
          case when r.n > 0 then jsonb_build_object('kind', 'reply', 'n', r.n, 'workout_id', r.workout_id) end,
          case when l.last is null and cl.created_at < now() - interval '7 days' then jsonb_build_object('kind', 'idle', 'days', null)
               when l.last <= d - 7 then jsonb_build_object('kind', 'idle', 'days', d - l.last) end,
          case when f.before_days >= 4 and coalesce(f.recent, 0) = 0 then jsonb_build_object('kind', 'food', 'days', 3) end,
          case when pk.owed > 0 then jsonb_build_object('kind', 'owes', 'amount', pk.owed) end,
          case when pk.min_left <= 1 then jsonb_build_object('kind', 'package', 'left', pk.min_left) end,
          case when s.client_id is not null then jsonb_build_object('kind', 'stall', 'exercise', s.nm, 'kg', s.kg, 'weeks', 4) end,
          case when rc.client_id is not null then jsonb_build_object('kind', 'record', 'exercise', rc.nm, 'kg', rc.kg) end
        ], null) as list
        from cl
        left join last_w l on l.client_id = cl.id
        left join food f on f.client_id = cl.id
        left join stall s on s.client_id = cl.id
        left join rec rc on rc.client_id = cl.id
        left join reply r on r.client_id = cl.id
        left join pkg pk on pk.client_id = cl.id
    )
    select jsonb_agg(jsonb_build_object('client', jsonb_build_object('id', id, 'name', name), 'last_workout', last, 'items', to_jsonb(list))
             order by (list[1] ->> 'kind') = 'reply' desc, (list[1] ->> 'kind') = 'idle' desc, name)
      from items where cardinality(list) > 0
  ), '[]'::jsonb);
end $$;

-- nové balíčky jsou činnost v aplikaci (statistiky pro adminy)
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
  ) a(u, d) where u is not null;
$$;
revoke execute on function public._activity_days(date) from public, anon, authenticated;
