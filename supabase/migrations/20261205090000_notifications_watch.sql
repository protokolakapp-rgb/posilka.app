-- =========================================================
-- Posilka – upozornění v telefonu (push) a aktivita z chytrých hodinek
-- Push: databáze po události (termín, žádost, odznak, pochvala, výzva) pošle zprávu přes Expo Push Service
-- (https://exp.host) rozšířením pg_net. Kdo co dostává, si každý nastaví v Profilu (profiles.notify_prefs).
-- Hodinky: aplikace čte denní souhrny z Health Connect (Android) a ukládá je do activity_days.
-- Jde spustit opakovaně.
-- =========================================================

-- pg_net posílá HTTP požadavky z databáze až po potvrzení transakce (uložení se tím nezdrží)
do $$ begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net není k dispozici – upozornění se nebudou odesílat (%).', sqlerrm;
end $$;

-- ---------- nastavení upozornění ----------
-- klíče: sessions, requests, badges, challenges, streak, activity; chybějící klíč = zapnuto

alter table public.profiles add column if not exists notify_prefs jsonb not null default '{}'::jsonb;
grant update (notify_prefs) on public.profiles to authenticated;

-- ---------- push tokeny zařízení ----------

create table if not exists public.push_tokens (
  token      text primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  platform   text,
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
-- žádné politiky: tokeny čte a zapisuje jen databáze přes funkce níže
revoke all on public.push_tokens from authenticated, anon;

create or replace function public.register_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid()) then raise exception 'Nejdřív se přihlas.'; end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[.+\]$' then raise exception 'Neplatný token.'; end if;
  -- token patří vždy jen poslednímu přihlášenému (sdílený telefon, odhlášení a přihlášení jiného účtu)
  insert into public.push_tokens (token, user_id, platform, updated_at) values (p_token, auth.uid(), left(p_platform, 20), now())
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

create or replace function public.unregister_push_token(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;

-- ---------- odeslání ----------

-- záznam odeslaných upozornění (kvůli ladění; starší než 30 dní se mažou)
create table if not exists public.push_log (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  kind       text not null,
  title      text not null,
  body       text,
  url        text,
  tokens     int not null,
  created_at timestamptz not null default now()
);
create index if not exists push_log_created_idx on public.push_log (created_at);
alter table public.push_log enable row level security;
revoke all on public.push_log from authenticated, anon;

create or replace function public._notify(p_user uuid, p_kind text, p_title text, p_body text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare
  msgs jsonb;
  n int;
begin
  if p_user is null then return; end if;
  if (select coalesce((notify_prefs ->> p_kind)::boolean, true) from public.profiles where id = p_user) is not true then return; end if;
  select jsonb_agg(jsonb_build_object(
           'to', token, 'title', p_title, 'body', coalesce(p_body, ''), 'sound', 'default',
           'channelId', 'default', 'priority', 'high', 'data', jsonb_build_object('url', coalesce(p_url, '/')))),
         count(*)
    into msgs, n
    from public.push_tokens where user_id = p_user;
  if coalesce(n, 0) = 0 then return; end if;
  insert into public.push_log (user_id, kind, title, body, url, tokens) values (p_user, p_kind, p_title, p_body, p_url, n);
  delete from public.push_log where created_at < now() - interval '30 days';
  begin
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := msgs,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
  exception when others then
    raise warning 'Upozornění se nepodařilo odeslat: %', sqlerrm;   -- odeslání nikdy nezablokuje uložení
  end;
end;
$$;

-- česká množná čísla: 1 týden, 2–4 týdny, 5+ týdnů
create or replace function public._cz(n numeric, one text, few text, many text)
returns text language sql immutable as $$
  select case when n = 1 then one when n between 2 and 4 then few else many end;
$$;

-- „Série · 8 týdnů“ – název úrovně odznaku pro text upozornění (stejné jako v aplikaci)
create or replace function public._ach_title(p_key text, p_tier int)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  t numeric;
  cnt int;
  nm text;
  amt text;
begin
  select threshold into t from public.achievement_tiers where key = p_key and tier = p_tier;
  select count(*) into cnt from public.achievement_tiers where key = p_key;
  nm := case p_key
    when 'first_workout' then 'První krok' when 'streak_weeks' then 'Série' when 'tonnage' then 'Tunový klub'
    when 'records' then 'Rekordman' when 'variety' then 'Všestranný' when 'bodyweight' then 'Vlastní váha'
    when 'sessions_done' then 'Spolehlivý' when 'no_excuses' then 'Bez výmluv' when 'food_streak' then 'Zapisovatel'
    when 'protein_days' then 'Proteinová mašina' when 'water_streak' then 'Pitný režim' when 'kcal_weeks' then 'V cíli'
    when 'scanner' then 'Skener' when 'measure_weeks' then 'Měřím se' else p_key end;
  if t is null or cnt <= 1 then return nm; end if;
  amt := case
    when p_key in ('streak_weeks', 'kcal_weeks', 'measure_weeks') then t || ' ' || public._cz(t, 'týden', 'týdny', 'týdnů')
    when p_key = 'tonnage' then (t / 1000)::int || ' t'
    when p_key = 'records' then t || ' ' || public._cz(t, 'rekord', 'rekordy', 'rekordů')
    when p_key = 'variety' then t || ' ' || public._cz(t, 'cvik', 'cviky', 'cviků')
    when p_key = 'bodyweight' then t || ' ze 3'
    when p_key = 'sessions_done' then t || ' ' || public._cz(t, 'termín', 'termíny', 'termínů')
    when p_key = 'no_excuses' then t || ' v řadě'
    when p_key = 'scanner' then t || ' ' || public._cz(t, 'výrobek', 'výrobky', 'výrobků')
    else t || ' ' || public._cz(t, 'den', 'dny', 'dní') end;
  return nm || ' · ' || amt;
end;
$$;

-- „út 8. 12. v 18:00“ v českém čase
create or replace function public._when(p_at timestamptz)
returns text language sql stable as $$
  select (array['ne','po','út','st','čt','pá','so'])[extract(dow from p_at at time zone 'Europe/Prague')::int + 1]
         || ' ' || to_char(p_at at time zone 'Europe/Prague', 'FMDD. FMMM. "v" HH24:MI');
$$;

create or replace function public._name(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(name), ''), 'Někdo') from public.profiles where id = p_user;
$$;

-- ---------- spouštěče: termíny ----------

create or replace function public._notify_sessions()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  actor uuid := coalesce(auth.uid(), case when tg_op = 'INSERT' then new.proposed_by end);
  other uuid;
  title text;
begin
  begin
    if actor is null then return null; end if;
    other := case when actor = new.trainer_id then new.client_id else new.trainer_id end;
    if tg_op = 'INSERT' then
      if new.status <> 'proposed' then return null; end if;
      title := 'Nový návrh termínu';
    elsif old.status is distinct from new.status then
      title := case new.status when 'confirmed' then 'Termín potvrzen ✓' when 'declined' then 'Termín odmítnut'
                               when 'cancelled' then 'Termín zrušen' end;
      if title is null then return null; end if;
    else
      return null;
    end if;
    perform public._notify(other, 'sessions', title,
      public._name(actor) || ' · ' || public._when(new.start_at) || coalesce(' · ' || nullif(trim(new.place), ''), ''),
      '/calendar');
  exception when others then
    raise warning 'Upozornění k termínu selhalo: %', sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists notify_sessions_insert on public.sessions;
create trigger notify_sessions_insert after insert on public.sessions
  for each row execute function public._notify_sessions();
drop trigger if exists notify_sessions_status on public.sessions;
create trigger notify_sessions_status after update of status on public.sessions
  for each row execute function public._notify_sessions();

-- ---------- spouštěče: žádosti o trénink ----------

create or replace function public._notify_requests()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if tg_op = 'INSERT' and new.status = 'pending' then
      perform public._notify(new.trainer_id, 'requests', 'Nová žádost o trénink',
        new.client_name || coalesce(': ' || left(nullif(trim(new.message), ''), 120), ''), '/');
    elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
      perform public._notify(new.client_id, 'requests', 'Trenér tě přijal 🎉',
        public._name(new.trainer_id) || ' je teď tvůj trenér.', '/');
    elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'declined' then
      perform public._notify(new.client_id, 'requests', 'Žádost o trénink odmítnuta',
        public._name(new.trainer_id) || ' teď nové klienty nebere. Zkus jiného trenéra.', '/trainers');
    end if;
  exception when others then
    raise warning 'Upozornění k žádosti selhalo: %', sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists notify_requests_insert on public.trainer_requests;
create trigger notify_requests_insert after insert on public.trainer_requests
  for each row execute function public._notify_requests();
drop trigger if exists notify_requests_status on public.trainer_requests;
create trigger notify_requests_status after update of status on public.trainer_requests
  for each row execute function public._notify_requests();

-- ---------- spouštěče: odznaky, pochvaly, cíl, výzva ----------
-- Klient, který odznak získal vlastní akcí, vidí oslavu v aplikaci – push dostane jen tehdy,
-- když odznak vznikl akcí někoho jiného (trenér zapsal trénink, pochválil, potvrdil cíl).

create or replace function public._notify_achievement()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  c public.profiles;
  by_other boolean := auth.uid() is distinct from new.client_id;
  top int;
begin
  begin
    select * into c from public.profiles where id = new.client_id;
    if new.key = 'kudos' then
      perform public._notify(new.client_id, 'badges', 'Pochvala od trenéra 👏',
        coalesce(new.label, '') || coalesce(' – ' || new.note, ''), '/badges');
    elsif new.key = 'goal_done' then
      perform public._notify(new.client_id, 'badges', 'Cíl splněn 🏁', new.label, '/badges');
    elsif new.key = 'challenge' then
      if by_other then
        perform public._notify(new.client_id, 'badges', 'Výzva splněna 🎉', new.label, '/badges');
      end if;
      if auth.uid() is distinct from c.trainer_id then
        perform public._notify(c.trainer_id, 'activity', public._short_name(c.name) || ' splnil/a výzvu', new.label, '/challenges');
      end if;
    else
      if by_other then
        perform public._notify(new.client_id, 'badges', 'Nový odznak 🏅', public._ach_title(new.key, new.tier), '/badges');
      end if;
      select max(tier) into top from public.achievement_tiers where key = new.key;
      if new.tier >= coalesce(top, 1) and auth.uid() is distinct from c.trainer_id then   -- trenér o vlastní akci zprávu nepotřebuje
        perform public._notify(c.trainer_id, 'activity', public._short_name(c.name) || ' · zlatý odznak',
          public._ach_title(new.key, new.tier), '/client/' || new.client_id);
      end if;
    end if;
  exception when others then
    raise warning 'Upozornění k odznaku selhalo: %', sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists notify_achievement on public.achievements_earned;
create trigger notify_achievement after insert on public.achievements_earned
  for each row execute function public._notify_achievement();

-- nová výzva: všem klientům trenéra (výzva pro všechny) nebo vybraným (challenge_clients)
create or replace function public._notify_challenge()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  ch public.challenges;
  cl uuid;
begin
  begin
    if tg_table_name = 'challenges' then
      if not new.all_clients then return null; end if;
      for cl in select id from public.profiles where trainer_id = new.trainer_id and role = 'client' loop
        perform public._notify(cl, 'challenges', 'Nová výzva od trenéra 🏆', new.title, '/');
      end loop;
    else
      select * into ch from public.challenges where id = new.challenge_id;
      perform public._notify(new.client_id, 'challenges', 'Nová výzva od trenéra 🏆', ch.title, '/');
    end if;
  exception when others then
    raise warning 'Upozornění k výzvě selhalo: %', sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists notify_challenge on public.challenges;
create trigger notify_challenge after insert on public.challenges
  for each row execute function public._notify_challenge();
drop trigger if exists notify_challenge_clients on public.challenge_clients;
create trigger notify_challenge_clients after insert on public.challenge_clients
  for each row execute function public._notify_challenge();

-- ---------- aktivita z hodinek (Health Connect) ----------
-- Denní souhrn za každý den; zapisuje klient ze svého telefonu, čte klient a jeho trenér.

create table if not exists public.activity_days (
  client_id    uuid not null references public.profiles (id) on delete cascade,
  date         date not null,
  steps        int check (steps is null or steps between 0 and 200000),
  active_kcal  int check (active_kcal is null or active_kcal between 0 and 20000),
  avg_hr       int check (avg_hr is null or avg_hr between 20 and 250),
  resting_hr   int check (resting_hr is null or resting_hr between 20 and 250),
  sleep_min    int check (sleep_min is null or sleep_min between 0 and 1440),
  exercise_min int check (exercise_min is null or exercise_min between 0 and 1440),
  exercises    jsonb not null default '[]'::jsonb,   -- [{type, title, start, minutes}]
  sources      text[] not null default '{}',         -- aplikace, odkud data jsou (com.garmin.android.apps.connectmobile…)
  synced_at    timestamptz not null default now(),
  primary key (client_id, date)
);

alter table public.activity_days enable row level security;

drop policy if exists "activity: read" on public.activity_days;
create policy "activity: read" on public.activity_days for select to authenticated
  using (public.can_access_client(client_id));
drop policy if exists "activity: own insert" on public.activity_days;
create policy "activity: own insert" on public.activity_days for insert to authenticated
  with check (client_id = auth.uid());
drop policy if exists "activity: own update" on public.activity_days;
create policy "activity: own update" on public.activity_days for update to authenticated
  using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "activity: own delete" on public.activity_days;
create policy "activity: own delete" on public.activity_days for delete to authenticated
  using (client_id = auth.uid());

grant select, insert, update, delete on public.activity_days to authenticated;

-- ---------- práva funkcí ----------

revoke execute on function public.register_push_token(text, text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
revoke execute on function public._notify(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public._ach_title(text, int) from public, anon, authenticated;
revoke execute on function public._name(uuid) from public, anon, authenticated;
revoke execute on function public._notify_sessions() from public, anon, authenticated;
revoke execute on function public._notify_requests() from public, anon, authenticated;
revoke execute on function public._notify_achievement() from public, anon, authenticated;
revoke execute on function public._notify_challenge() from public, anon, authenticated;

grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;
