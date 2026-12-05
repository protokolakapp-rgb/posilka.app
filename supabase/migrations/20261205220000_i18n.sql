-- =========================================================
-- Posilka – jazyky (čeština, angličtina, ukrajinština, ruština)
--   • profiles.lang – jazyk aplikace; zapisuje aplikace po přihlášení a po změně jazyka
--   • upozornění (push) se píšou v jazyce příjemce: _l(), _pf() (tvary podle počtu), _when_l(), _ach_title_l()
--   • odznaky Vlastní váha a Silák poznají dřep / bench / mrtvý tah i anglicky, ukrajinsky a rusky
-- Hlášky z databáze (raise exception) zůstávají česky – překládá je aplikace.
-- Jde spustit opakovaně.
-- =========================================================

alter table public.profiles add column if not exists lang text;
do $$ begin
  alter table public.profiles add constraint profiles_lang_check check (lang is null or lang in ('cs', 'en', 'uk', 'ru'));
exception when duplicate_object then null;
end $$;
grant update (lang) on public.profiles to authenticated;

-- ---------- pomocné ----------

create or replace function public._l(p_lang text, cs text, en text, uk text, ru text)
returns text language sql immutable as $$
  select case p_lang when 'en' then en when 'uk' then uk when 'ru' then ru else cs end;
$$;

-- tvar podle počtu: forms = 'one|few|many' (cs, uk, ru) nebo 'one|other' (en)
create or replace function public._pf(p_lang text, n numeric, forms text)
returns text language plpgsql immutable as $$
declare
  f text[] := string_to_array(forms, '|');
  a numeric := abs(n);
  i int;
begin
  if a <> trunc(a) then i := 2;
  elsif p_lang = 'en' then i := case when a = 1 then 1 else 2 end;
  elsif p_lang in ('uk', 'ru') then
    i := case when a % 10 = 1 and a % 100 <> 11 then 1
              when a % 10 between 2 and 4 and (a % 100 < 12 or a % 100 > 14) then 2 else 3 end;
  else i := case when a = 1 then 1 when a between 2 and 4 then 2 else 3 end;
  end if;
  return coalesce(f[least(i, array_length(f, 1))], f[1]);
end;
$$;

create or replace function public._ulang(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select lang from public.profiles where id = p_user), 'cs');
$$;

-- „po 8. 12. v 18:00“ / „Mon 8 Dec at 18:00“ / „пн 08.12 о 18:00“ / „пн 08.12 в 18:00“
create or replace function public._when_l(p_at timestamptz, p_lang text)
returns text language sql stable as $$
  select case p_lang
    when 'en' then (array['Sun','Mon','Tue','Wed','Thu','Fri','Sat'])[extract(dow from l)::int + 1] || ' '
                   || to_char(l, 'FMDD') || ' ' || (array['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'])[extract(month from l)::int]
                   || ' at ' || to_char(l, 'HH24:MI')
    when 'uk' then (array['нд','пн','вт','ср','чт','пт','сб'])[extract(dow from l)::int + 1] || ' ' || to_char(l, 'DD.MM') || ' о ' || to_char(l, 'HH24:MI')
    when 'ru' then (array['вс','пн','вт','ср','чт','пт','сб'])[extract(dow from l)::int + 1] || ' ' || to_char(l, 'DD.MM') || ' в ' || to_char(l, 'HH24:MI')
    else (array['ne','po','út','st','čt','pá','so'])[extract(dow from l)::int + 1] || ' ' || to_char(l, 'FMDD. FMMM. "v" HH24:MI')
  end
  from (select p_at at time zone 'Europe/Prague' as l) x;
$$;

create or replace function public._name_l(p_user uuid, p_lang text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim((select name from public.profiles where id = p_user)), ''),
                  public._l(p_lang, 'Někdo', 'Someone', 'Хтось', 'Кто-то'));
$$;

-- název odznaku a úrovně v jazyce příjemce
create or replace function public._ach_title_l(p_key text, p_tier int, p_lang text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  t numeric;
  cnt int;
  nm text;
  amt text;
  L text := coalesce(p_lang, 'cs');
begin
  select threshold into t from public.achievement_tiers where key = p_key and tier = p_tier;
  select count(*) into cnt from public.achievement_tiers where key = p_key;
  nm := case p_key
    when 'first_workout'   then public._l(L, 'První krok', 'First step', 'Перший крок', 'Первый шаг')
    when 'streak_weeks'    then public._l(L, 'Série', 'Streak', 'Серія', 'Серия')
    when 'tonnage'         then public._l(L, 'Tunový klub', 'Ton club', 'Тонний клуб', 'Тонный клуб')
    when 'records'         then public._l(L, 'Rekordman', 'Record breaker', 'Рекордсмен', 'Рекордсмен')
    when 'variety'         then public._l(L, 'Všestranný', 'All-rounder', 'Універсал', 'Универсал')
    when 'bodyweight'      then public._l(L, 'Vlastní váha', 'Bodyweight', 'Власна вага', 'Собственный вес')
    when 'sessions_done'   then public._l(L, 'Spolehlivý', 'Reliable', 'Надійний', 'Надёжный')
    when 'no_excuses'      then public._l(L, 'Bez výmluv', 'No excuses', 'Без відмовок', 'Без отговорок')
    when 'food_streak'     then public._l(L, 'Zapisovatel', 'Food logger', 'Літописець', 'Летописец')
    when 'protein_days'    then public._l(L, 'Proteinová mašina', 'Protein machine', 'Протеїнова машина', 'Протеиновая машина')
    when 'water_streak'    then public._l(L, 'Pitný režim', 'Hydrated', 'Питний режим', 'Питьевой режим')
    when 'kcal_weeks'      then public._l(L, 'V cíli', 'On target', 'У цілі', 'В цели')
    when 'scanner'         then public._l(L, 'Skener', 'Scanner', 'Сканер', 'Сканер')
    when 'measure_weeks'   then public._l(L, 'Měřím se', 'Tracking', 'Зважуюсь', 'Взвешиваюсь')
    when 'mentor'          then public._l(L, 'Mentor', 'Mentor', 'Ментор', 'Ментор')
    when 'full_calendar'   then public._l(L, 'Plný kalendář', 'Full calendar', 'Повний календар', 'Полный календарь')
    when 'profile_card'    then public._l(L, 'Vizitka', 'Business card', 'Візитка', 'Визитка')
    when 'mover'           then public._l(L, 'Hybatel', 'Motivator', 'Рушій', 'Мотиватор')
    when 'goal_progress'   then public._l(L, 'Na cestě k cíli', 'On the way', 'На шляху до мети', 'На пути к цели')
    when 'strength_ratio'  then public._l(L, 'Silák', 'Strongman', 'Силач', 'Силач')
    when 'workouts_total'  then public._l(L, 'Dříč', 'Hard worker', 'Трудяга', 'Трудяга')
    when 'loyal_months'    then public._l(L, 'Věrný', 'Loyal', 'Вірний', 'Верный')
    when 'comeback'        then public._l(L, 'Návrat', 'Comeback', 'Повернення', 'Возвращение')
    when 'fiber_days'      then public._l(L, 'Vláknina', 'Fiber', 'Клітковина', 'Клетчатка')
    when 'sugar_days'      then public._l(L, 'Cukr pod kontrolou', 'Sugar under control', 'Цукор під контролем', 'Сахар под контролем')
    when 'breakfast_days'  then public._l(L, 'Snídaně', 'Breakfast', 'Сніданок', 'Завтрак')
    when 'new_year'        then public._l(L, 'Novoroční', 'New Year', 'Новорічний', 'Новогодний')
    when 'weekend_warrior' then public._l(L, 'Víkendový válečník', 'Weekend warrior', 'Воїн вихідних', 'Воин выходных')
    when 'challenge_hunter' then public._l(L, 'Lovec výzev', 'Challenge hunter', 'Мисливець за викликами', 'Охотник за вызовами')
    else p_key end;
  if t is null or cnt <= 1 then return nm; end if;
  amt := case
    when p_key in ('streak_weeks', 'kcal_weeks', 'measure_weeks') then
      t || ' ' || public._pf(L, t, public._l(L, 'týden|týdny|týdnů', 'week|weeks', 'тиждень|тижні|тижнів', 'неделя|недели|недель'))
    when p_key = 'tonnage' then (t / 1000)::int || ' t'
    when p_key = 'records' then t || ' ' || public._pf(L, t, public._l(L, 'rekord|rekordy|rekordů', 'record|records', 'рекорд|рекорди|рекордів', 'рекорд|рекорда|рекордов'))
    when p_key = 'variety' then t || ' ' || public._pf(L, t, public._l(L, 'cvik|cviky|cviků', 'exercise|exercises', 'вправа|вправи|вправ', 'упражнение|упражнения|упражнений'))
    when p_key = 'bodyweight' then public._l(L, t || ' ze 3', t || ' of 3', t || ' з 3', t || ' из 3')
    when p_key = 'sessions_done' then t || ' ' || public._pf(L, t, public._l(L, 'termín|termíny|termínů', 'session|sessions', 'тренування|тренування|тренувань', 'тренировка|тренировки|тренировок'))
    when p_key = 'no_excuses' then t || ' ' || public._l(L, 'v řadě', 'in a row', 'поспіль', 'подряд')
    when p_key = 'scanner' then t || ' ' || public._pf(L, t, public._l(L, 'výrobek|výrobky|výrobků', 'product|products', 'продукт|продукти|продуктів', 'продукт|продукта|продуктов'))
    when p_key = 'mentor' then t || ' ' || public._pf(L, t, public._l(L, 'klient|klienti|klientů', 'client|clients', 'клієнт|клієнти|клієнтів', 'клиент|клиента|клиентов'))
    when p_key in ('mover', 'challenge_hunter') then t || ' ' || public._pf(L, t, public._l(L, 'výzva|výzvy|výzev', 'challenge|challenges', 'виклик|виклики|викликів', 'вызов|вызова|вызовов'))
    when p_key = 'goal_progress' then t::int || ' %'
    when p_key = 'strength_ratio' then
      (case when L = 'en' then trim(trailing '.' from trim(trailing '0' from t::text))
            else replace(trim(trailing '.' from trim(trailing '0' from t::text)), '.', ',') end)
      || public._l(L, '× vlastní váha', '× bodyweight', '× власної ваги', '× собственного веса')
    when p_key = 'workouts_total' then t || ' ' || public._pf(L, t, public._l(L, 'trénink|tréninky|tréninků', 'workout|workouts', 'тренування|тренування|тренувань', 'тренировка|тренировки|тренировок'))
    when p_key = 'loyal_months' then t || ' ' || public._pf(L, t, public._l(L, 'měsíc|měsíce|měsíců', 'month|months', 'місяць|місяці|місяців', 'месяц|месяца|месяцев'))
    when p_key = 'weekend_warrior' then t || ' ' || public._pf(L, t, public._l(L, 'víkend|víkendy|víkendů', 'weekend|weekends', 'вихідні|вихідні|вихідних', 'выходные|выходных|выходных'))
    when p_key = 'full_calendar' then t || ' ' || public._pf(L, t, public._l(L, 'termín|termíny|termínů', 'session|sessions', 'тренування|тренування|тренувань', 'тренировка|тренировки|тренировок'))
    else t || ' ' || public._pf(L, t, public._l(L, 'den|dny|dní', 'day|days', 'день|дні|днів', 'день|дня|дней')) end;
  return nm || ' · ' || amt;
end;
$$;

-- ---------- spouštěče: termíny ----------

create or replace function public._notify_sessions()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  actor uuid := coalesce(auth.uid(), case when tg_op = 'INSERT' then new.proposed_by end);
  other uuid;
  L text;
  title text;
begin
  begin
    if actor is null then return null; end if;
    other := case when actor = new.trainer_id then new.client_id else new.trainer_id end;
    L := public._ulang(other);
    if tg_op = 'INSERT' then
      if new.status <> 'proposed' then return null; end if;
      title := public._l(L, 'Nový návrh termínu', 'New session proposal', 'Нова пропозиція тренування', 'Новое предложение тренировки');
    elsif old.status is distinct from new.status then
      title := case new.status
        when 'confirmed' then public._l(L, 'Termín potvrzen ✓', 'Session confirmed ✓', 'Тренування підтверджено ✓', 'Тренировка подтверждена ✓')
        when 'declined'  then public._l(L, 'Termín odmítnut', 'Session declined', 'Тренування відхилено', 'Тренировка отклонена')
        when 'cancelled' then public._l(L, 'Termín zrušen', 'Session cancelled', 'Тренування скасовано', 'Тренировка отменена') end;
      if title is null then return null; end if;
    else
      return null;
    end if;
    perform public._notify(other, 'sessions', title,
      public._name_l(actor, L) || ' · ' || public._when_l(new.start_at, L) || coalesce(' · ' || nullif(trim(new.place), ''), ''),
      '/calendar');
  exception when others then
    raise warning 'Upozornění k termínu selhalo: %', sqlerrm;
  end;
  return null;
end;
$$;

-- ---------- spouštěče: žádosti o trénink ----------

create or replace function public._notify_requests()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  L text;
begin
  begin
    if tg_op = 'INSERT' and new.status = 'pending' then
      L := public._ulang(new.trainer_id);
      perform public._notify(new.trainer_id, 'requests',
        public._l(L, 'Nová žádost o trénink', 'New training request', 'Новий запит на тренування', 'Новый запрос на тренировку'),
        new.client_name || coalesce(': ' || left(nullif(trim(new.message), ''), 120), ''), '/');
    elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
      L := public._ulang(new.client_id);
      perform public._notify(new.client_id, 'requests',
        public._l(L, 'Trenér tě přijal 🎉', 'Your trainer accepted you 🎉', 'Тренер тебе прийняв 🎉', 'Тренер тебя принял 🎉'),
        public._name_l(new.trainer_id, L) || public._l(L, ' je teď tvůj trenér.', ' is now your trainer.', ' тепер твій тренер.', ' теперь твой тренер.'), '/');
    elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'declined' then
      L := public._ulang(new.client_id);
      perform public._notify(new.client_id, 'requests',
        public._l(L, 'Žádost o trénink odmítnuta', 'Training request declined', 'Запит на тренування відхилено', 'Запрос на тренировку отклонён'),
        public._name_l(new.trainer_id, L) || public._l(L, ' teď nové klienty nebere. Zkus jiného trenéra.',
          ' isn''t taking new clients right now. Try another trainer.',
          ' зараз не бере нових клієнтів. Спробуй іншого тренера.',
          ' сейчас не берёт новых клиентов. Попробуй другого тренера.'), '/trainers');
    end if;
  exception when others then
    raise warning 'Upozornění k žádosti selhalo: %', sqlerrm;
  end;
  return null;
end;
$$;

-- ---------- spouštěče: odznaky, pochvaly, cíl, výzva ----------

create or replace function public._notify_achievement()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  c public.profiles;
  by_other boolean := auth.uid() is distinct from new.client_id;
  top int;
  L text;   -- jazyk klienta
  T text;   -- jazyk trenéra
begin
  begin
    select * into c from public.profiles where id = new.client_id;
    L := coalesce(c.lang, 'cs');
    T := public._ulang(c.trainer_id);
    if new.key = 'kudos' then
      perform public._notify(new.client_id, 'badges', public._l(L, 'Pochvala od trenéra 👏', 'Praise from your trainer 👏', 'Похвала від тренера 👏', 'Похвала от тренера 👏'),
        coalesce(new.label, '') || coalesce(' – ' || new.note, ''), '/badges');
    elsif new.key = 'goal_done' then
      perform public._notify(new.client_id, 'badges', public._l(L, 'Cíl splněn 🏁', 'Goal achieved 🏁', 'Мету досягнуто 🏁', 'Цель достигнута 🏁'), new.label, '/badges');
    elsif new.key = 'challenge' then
      if by_other then
        perform public._notify(new.client_id, 'badges', public._l(L, 'Výzva splněna 🎉', 'Challenge completed 🎉', 'Виклик виконано 🎉', 'Вызов выполнен 🎉'), new.label, '/badges');
      end if;
      if auth.uid() is distinct from c.trainer_id then
        perform public._notify(c.trainer_id, 'activity',
          public._short_name(c.name) || public._l(T, ' splnil/a výzvu', ' completed a challenge', ' виконав(ла) виклик', ' выполнил(а) вызов'), new.label, '/challenges');
      end if;
    else
      if by_other then
        perform public._notify(new.client_id, 'badges', public._l(L, 'Nový odznak 🏅', 'New badge 🏅', 'Новий значок 🏅', 'Новый значок 🏅'),
          public._ach_title_l(new.key, new.tier, L), '/badges');
      end if;
      select max(tier) into top from public.achievement_tiers where key = new.key;
      if new.tier >= coalesce(top, 1) and auth.uid() is distinct from c.trainer_id then
        perform public._notify(c.trainer_id, 'activity',
          public._short_name(c.name) || public._l(T, ' · zlatý odznak', ' · gold badge', ' · золотий значок', ' · золотой значок'),
          public._ach_title_l(new.key, new.tier, T), '/client/' || new.client_id);
      end if;
    end if;
  exception when others then
    raise warning 'Upozornění k odznaku selhalo: %', sqlerrm;
  end;
  return null;
end;
$$;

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
        perform public._notify(cl, 'challenges',
          public._l(public._ulang(cl), 'Nová výzva od trenéra 🏆', 'New challenge from your trainer 🏆', 'Новий виклик від тренера 🏆', 'Новый вызов от тренера 🏆'), new.title, '/');
      end loop;
    else
      select * into ch from public.challenges where id = new.challenge_id;
      perform public._notify(new.client_id, 'challenges',
        public._l(public._ulang(new.client_id), 'Nová výzva od trenéra 🏆', 'New challenge from your trainer 🏆', 'Новий виклик від тренера 🏆', 'Новый вызов от тренера 🏆'), ch.title, '/');
    end if;
  exception when others then
    raise warning 'Upozornění k výzvě selhalo: %', sqlerrm;
  end;
  return null;
end;
$$;

-- ---------- připomínky termínů ----------

create or replace function public.send_session_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare
  s public.sessions;
  n int := 0;
  at_text text;
  place text;
  u uuid;
  L text;
  days int;
  day_word text;
begin
  -- den předem (24 h); termín založený méně než 3 h předem dostane jen hodinovou připomínku
  for s in
    select * from public.sessions
    where status = 'confirmed' and reminded_day_at is null
      and start_at > now() + interval '3 hours' and start_at <= now() + interval '24 hours'
    for update skip locked
  loop
    update public.sessions set reminded_day_at = now() where id = s.id;
    days := (s.start_at at time zone 'Europe/Prague')::date - (now() at time zone 'Europe/Prague')::date;
    at_text := to_char(s.start_at at time zone 'Europe/Prague', 'HH24:MI');
    place := coalesce(' · ' || nullif(trim(s.place), ''), '');
    foreach u in array array[s.client_id, s.trainer_id] loop
      L := public._ulang(u);
      day_word := case days
        when 0 then public._l(L, 'Dnes v ', 'Today at ', 'Сьогодні о ', 'Сегодня в ') || at_text
        when 1 then public._l(L, 'Zítra v ', 'Tomorrow at ', 'Завтра о ', 'Завтра в ') || at_text
        else public._when_l(s.start_at, L) end;
      perform public._notify(u, 'reminders',
        day_word || public._l(L, ' trénink', ' – workout', ' – тренування', ' – тренировка'),
        case when u = s.client_id
          then public._l(L, 'S trenérem ', 'With ', 'З тренером ', 'С тренером ') || public._name_l(s.trainer_id, L)
          else public._name_l(s.client_id, L) end || place,
        '/calendar');
    end loop;
    n := n + 1;
  end loop;

  -- hodinu předem
  for s in
    select * from public.sessions
    where status = 'confirmed' and reminded_hour_at is null
      and start_at > now() and start_at <= now() + interval '60 minutes'
    for update skip locked
  loop
    update public.sessions set reminded_hour_at = now() where id = s.id;
    at_text := to_char(s.start_at at time zone 'Europe/Prague', 'HH24:MI');
    place := coalesce(' · ' || nullif(trim(s.place), ''), '');
    foreach u in array array[s.client_id, s.trainer_id] loop
      L := public._ulang(u);
      perform public._notify(u, 'reminders',
        public._l(L, 'Trénink za chvíli (', 'Workout soon (', 'Тренування незабаром (', 'Тренировка скоро (') || at_text || ')',
        case when u = s.client_id
          then public._l(L, 'S trenérem ', 'With ', 'З тренером ', 'С тренером ') || public._name_l(s.trainer_id, L)
          else public._name_l(s.client_id, L) end || place,
        '/calendar');
    end loop;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------- cviky ve všech jazycích (Vlastní váha, Silák) ----------

create or replace function public._lift(p_name text)
returns text language sql immutable as $$
  select case
    when n like '%rumunsk%' or n like '%romanian%' or n like '%румунськ%' or n like '%румынск%' then null
    when n like '%mrtvý tah%' or n like '%mrtvy tah%' or n like '%deadlift%' or n like '%станова тяга%' or n like '%становая тяга%' then 'deadlift'
    when n like '%bench%' or n like '%benč%' or n like '%жим лежа%' or n like '%жим лёжа%' then 'bench'
    when n like '%dřep%' or n like '%squat%' or n like '%присід%' or n like '%присед%' then 'squat'
  end
  from (select lower(coalesce(p_name, '')) as n) x;
$$;

-- původní ukazatele (fáze 1) – beze změny kromě poznávání cviků přes _lift()
create or replace function public._achievement_metrics_base(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  g        public.nutrition_goals;
  bw       numeric;
  r        jsonb := '{}'::jsonb;
  v        numeric;
  s        record;
  n        int;
begin
  select * into g from public.nutrition_goals where client_id = p_client;
  select weight into bw from public.measurements where client_id = p_client order by date desc, created_at desc limit 1;

  select count(*) into v from public.workouts where client_id = p_client;
  r := r || jsonb_build_object('first_workout', v);

  r := r || jsonb_build_object('streak_weeks', public._week_streak(array(
    select date_trunc('week', date)::date from public.workouts where client_id = p_client
    group by 1 having count(*) >= 2)));

  with ex as (
    select w.date, w.created_at, lower(trim(e->>'name')) as name,
           coalesce((e->>'sets')::numeric, 0) as sets, coalesce((e->>'reps')::numeric, 0) as reps,
           coalesce((e->>'weight')::numeric, 0) as weight
    from public.workouts w, jsonb_array_elements(w.exercises) e
    where w.client_id = p_client and coalesce(trim(e->>'name'), '') <> ''
  )
  select coalesce(sum(sets * reps * weight), 0), count(distinct name) into v, n from ex;
  r := r || jsonb_build_object('tonnage', round(v), 'variety', n);

  with ex as (
    select w.date, w.created_at, lower(trim(e->>'name')) as name, coalesce((e->>'weight')::numeric, 0) as weight,
           row_number() over () as rn
    from public.workouts w, jsonb_array_elements(w.exercises) e
    where w.client_id = p_client and coalesce((e->>'weight')::numeric, 0) > 0
  ), x as (
    select weight, max(weight) over (partition by name order by date, created_at, rn
                                     rows between unbounded preceding and 1 preceding) as prev
    from ex
  )
  select count(*) into v from x where prev is not null and weight > prev;
  r := r || jsonb_build_object('records', v);

  -- vlastní váha: dřep ≥ TV, bench ≥ TV, mrtvý tah ≥ 1,5 × TV (názvy ve všech jazycích aplikace)
  n := 0;
  if bw is not null and bw > 0 then
    with ex as (
      select public._lift(e->>'name') as lift, coalesce((e->>'weight')::numeric, 0) as weight
      from public.workouts w, jsonb_array_elements(w.exercises) e where w.client_id = p_client
    )
    select
      (case when coalesce(max(weight) filter (where lift = 'squat'), 0) >= bw then 1 else 0 end) +
      (case when coalesce(max(weight) filter (where lift = 'bench'), 0) >= bw then 1 else 0 end) +
      (case when coalesce(max(weight) filter (where lift = 'deadlift'), 0) >= 1.5 * bw then 1 else 0 end)
    into n from ex;
  end if;
  r := r || jsonb_build_object('bodyweight', n);

  select count(*) into v from public.sessions
    where client_id = p_client and status = 'confirmed' and start_at < now();
  r := r || jsonb_build_object('sessions_done', v);

  n := 0;
  for s in
    select status, cancelled_by from public.sessions
    where client_id = p_client and start_at < now()
      and (status = 'confirmed' or (status = 'cancelled' and cancelled_by = p_client))
    order by start_at desc
  loop
    exit when s.status = 'cancelled';
    n := n + 1;
  end loop;
  r := r || jsonb_build_object('no_excuses', n);

  r := r || jsonb_build_object('food_streak', public._day_streak_joker(array(
    select distinct date from public.food_entries where client_id = p_client)));

  if g.protein is not null and g.protein > 0 then
    select count(*) into v from (
      select date from public.food_entries where client_id = p_client
      group by date having sum(coalesce(protein, 0)) >= g.protein) d;
  else v := 0; end if;
  r := r || jsonb_build_object('protein_days', v);

  if g.water_ml is not null and g.water_ml > 0 then
    r := r || jsonb_build_object('water_streak', public._day_streak_joker(array(
      select date from public.water_entries where client_id = p_client
      group by date having sum(ml) >= g.water_ml)));
  else
    r := r || jsonb_build_object('water_streak', 0);
  end if;

  if g.kcal is not null and g.kcal > 0 then
    select count(*) into v from (
      select date_trunc('week', date) wk from (
        select date from public.food_entries where client_id = p_client
        group by date having sum(kcal) between 0.9 * g.kcal and 1.1 * g.kcal) d
      group by 1 having count(*) >= 5) w;
  else v := 0; end if;
  r := r || jsonb_build_object('kcal_weeks', v);

  select count(distinct barcode) into v from public.food_entries
    where client_id = p_client and scanned and barcode is not null;
  r := r || jsonb_build_object('scanner', v);

  r := r || jsonb_build_object('measure_weeks', public._week_streak(array(
    select distinct date_trunc('week', date)::date from public.measurements where client_id = p_client)));

  return r;
end;
$$;

-- Silák: stejné poznávání cviků
create or replace function public._achievement_metrics_extra(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  p   public.profiles;
  g   public.nutrition_goals;
  bw  numeric;
  r   jsonb := '{}'::jsonb;
  v   numeric;
begin
  select * into p from public.profiles where id = p_client;
  select * into g from public.nutrition_goals where client_id = p_client;
  select weight into bw from public.measurements where client_id = p_client order by date desc, created_at desc limit 1;

  v := 0;
  if bw is not null and p.start_weight is not null and p.target_weight is not null
     and abs(p.target_weight - p.start_weight) >= 1 then
    v := greatest(0, least(100, floor((bw - p.start_weight) / (p.target_weight - p.start_weight) * 100)));
  end if;
  r := r || jsonb_build_object('goal_progress', v);

  v := 0;
  if bw is not null and bw > 0 then
    select coalesce(max(coalesce((e->>'weight')::numeric, 0)), 0) into v
    from public.workouts w, jsonb_array_elements(w.exercises) e
    where w.client_id = p_client and public._lift(e->>'name') is not null;
    v := round(floor(v / bw * 100) / 100, 2);
  end if;
  r := r || jsonb_build_object('strength_ratio', v);

  select count(*) into v from public.workouts where client_id = p_client;
  r := r || jsonb_build_object('workouts_total', v);

  v := 0;
  if p.trainer_id is not null and p.trainer_since is not null then
    v := extract(year from age(now(), p.trainer_since)) * 12 + extract(month from age(now(), p.trainer_since));
  end if;
  r := r || jsonb_build_object('loyal_months', v);

  select count(*) into v from (
    select date - lag(date) over (order by date) as gap
    from (select distinct date from public.workouts where client_id = p_client) d) x
  where gap >= 21;
  r := r || jsonb_build_object('comeback', v);

  if coalesce(g.fiber, 0) > 0 then
    select count(*) into v from (
      select date from public.food_entries where client_id = p_client
      group by date having sum(coalesce(fiber, 0)) >= g.fiber) d;
  else v := 0; end if;
  r := r || jsonb_build_object('fiber_days', v);

  if coalesce(g.sugars_max, 0) > 0 then
    select count(*) into v from (
      select date from public.food_entries where client_id = p_client
      group by date
      having sum(coalesce(sugars, 0)) <= g.sugars_max
         and sum(kcal) >= coalesce(nullif(g.kcal, 0) * 0.5, 800)) d;
  else v := 0; end if;
  r := r || jsonb_build_object('sugar_days', v);

  select count(distinct date) into v from public.food_entries where client_id = p_client and meal = 'snidane';
  r := r || jsonb_build_object('breakfast_days', v);

  select count(*) into v from public.workouts
    where client_id = p_client and extract(month from date) = 1 and extract(day from date) = 1;
  r := r || jsonb_build_object('new_year', least(v, 1));

  select count(*) into v from (
    select date_trunc('week', date) from public.workouts
    where client_id = p_client and extract(isodow from date) in (6, 7)
    group by 1 having count(distinct extract(isodow from date)) = 2) w;
  r := r || jsonb_build_object('weekend_warrior', v);

  select count(*) into v from public.challenge_participants where client_id = p_client and completed_at is not null;
  r := r || jsonb_build_object('challenge_hunter', v);

  return r;
end;
$$;

revoke execute on function public._ulang(uuid) from public, anon, authenticated;
revoke execute on function public._name_l(uuid, text) from public, anon, authenticated;
revoke execute on function public._ach_title_l(text, int, text) from public, anon, authenticated;
revoke execute on function public._notify_sessions() from public, anon, authenticated;
revoke execute on function public._notify_requests() from public, anon, authenticated;
revoke execute on function public._notify_achievement() from public, anon, authenticated;
revoke execute on function public._notify_challenge() from public, anon, authenticated;
revoke execute on function public.send_session_reminders() from public, anon, authenticated;
revoke execute on function public._achievement_metrics_base(uuid) from public, anon, authenticated;
revoke execute on function public._achievement_metrics_extra(uuid) from public, anon, authenticated;
