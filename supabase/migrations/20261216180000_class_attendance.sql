-- Docházka na lekcích a pravidlo proti absencím (16. 12. 2026, `docs/ucty-posiloven.md`).
--  * `class_bookings.attended`: null = nezapsáno, true = přišel/přišla, false = neomluvená absence.
--    Vstup přes kartu od hodiny před začátkem do konce lekce zapíše „přišel“ sám; zbytek odškrtne trenér nebo vedení.
--  * Pravidlo (`gym_profiles.noshow_limit`, `noshow_days`): kdo má za 30 dní tolik absencí, nemůže se N dní od poslední
--    přihlašovat na lekce té posilovny. Výchozí vypnuto. Člen dostane upozornění u každé zapsané absence.

alter table public.class_bookings
  add column if not exists attended boolean,
  add column if not exists attended_at timestamptz,
  add column if not exists marked_by uuid references public.profiles (id) on delete set null;
create index if not exists class_bookings_marked_by_fk_idx on public.class_bookings (marked_by);

alter table public.gym_profiles
  add column if not exists noshow_limit int check (noshow_limit is null or noshow_limit between 2 and 10),
  add column if not exists noshow_days int not null default 7 check (noshow_days between 1 and 30);

-- ---------- pomocné ----------
create or replace function public._class_noshows(p_gym uuid, p_user uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.class_bookings b join public.class_sessions s on s.id = b.session_id
   where s.gym_id = p_gym and b.user_id = p_user and b.attended = false and s.starts_at > now() - interval '30 days';
$$;

-- do kdy se člověk nemůže přihlašovat (null = může)
create or replace function public._class_blocked_until(p_gym uuid, p_user uuid)
returns date language sql stable security definer set search_path = public as $$
  with r as (select noshow_limit as lim, noshow_days as days from public.gym_profiles where gym_id = p_gym),
  ns as (select s.starts_at from public.class_bookings b join public.class_sessions s on s.id = b.session_id
          where s.gym_id = p_gym and b.user_id = p_user and b.attended = false and s.starts_at > now() - interval '30 days')
  select x.until from (
    select ((select max(starts_at) from ns) at time zone 'Europe/Prague')::date + r.days as until
      from r where r.lim is not null and (select count(*) from ns) >= r.lim) x
   where x.until > public._today();
$$;
revoke execute on function public._class_noshows(uuid, uuid), public._class_blocked_until(uuid, uuid) from public, anon, authenticated;

-- ---------- přihlášení: navíc kontrola absencí ----------
create or replace function public.class_book(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  s public.class_sessions;
  c public.gym_classes;
  st text;
  blocked date;
begin
  select * into s from public.class_sessions where id = p_id for update;
  if not found then raise exception 'Lekce nenalezena.'; end if;
  select * into c from public.gym_classes where id = s.class_id;
  if s.cancelled_at is not null then raise exception 'Lekce je zrušená.'; end if;
  if s.starts_at <= now() then raise exception 'Lekce už začala.'; end if;
  if s.starts_at - make_interval(days => c.book_days) > now() then
    raise exception 'Přihlašování ještě nezačalo.';
  end if;
  if exists (select 1 from public.class_bookings where session_id = p_id and user_id = me and status <> 'cancelled') then
    return (select status from public.class_bookings where session_id = p_id and user_id = me);
  end if;
  blocked := public._class_blocked_until(s.gym_id, me);
  if blocked is not null then
    raise exception 'Kvůli neomluveným absencím se můžeš znovu přihlašovat od %.', to_char(blocked, 'FMDD. FMMM');
  end if;
  if (select count(*) from public.class_bookings b join public.class_sessions x on x.id = b.session_id
       where b.user_id = me and b.status <> 'cancelled' and x.starts_at > now()) >= 20 then
    raise exception 'Přihlášený/á můžeš být nejvýš na 20 lekcí dopředu.';
  end if;
  st := case when (select count(*) from public.class_bookings where session_id = p_id and status = 'booked') < s.capacity
             then 'booked' else 'waitlist' end;
  insert into public.class_bookings (session_id, user_id, status) values (p_id, me, st)
    on conflict (session_id, user_id) do update set status = excluded.status, created_at = now(), updated_at = now(),
      attended = null, attended_at = null, marked_by = null;
  return st;
end $$;

-- ---------- docházka sama ze vstupu ----------
create or replace function public._class_attend_from_checkin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.class_bookings b set attended = true, attended_at = now(), marked_by = null, updated_at = now()
    from public.class_sessions s
   where s.id = b.session_id and s.gym_id = new.gym_id and b.user_id = new.user_id and b.status = 'booked'
     and b.attended is distinct from true and s.cancelled_at is null
     and new.at between s.starts_at - interval '60 minutes' and s.starts_at + make_interval(mins => s.duration_min);
  return null;
end $$;
revoke execute on function public._class_attend_from_checkin() from public, anon, authenticated;
drop trigger if exists gym_checkins_attend on public.gym_checkins;
create trigger gym_checkins_attend after insert on public.gym_checkins
  for each row execute function public._class_attend_from_checkin();

-- ---------- docházka od trenéra / vedení ----------
-- upozornění členovi na zapsanou absenci
create or replace function public._class_noshow_notify(p_session uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.class_sessions;
  L text;
  n int;
  lim int;
  blocked date;
begin
  select * into s from public.class_sessions where id = p_session;
  select coalesce(lang, 'cs') into L from public.profiles where id = p_user;
  n := public._class_noshows(s.gym_id, p_user);
  select noshow_limit into lim from public.gym_profiles where gym_id = s.gym_id;
  blocked := public._class_blocked_until(s.gym_id, p_user);
  perform public._notify(p_user, 'classes',
    s.title || ': ' || public._l(L, 'zapsaná absence', 'marked absent', 'записано відсутність', 'записано отсутствие'),
    case
      when blocked is not null then
        public._l(L, 'Na lekce se můžeš znovu přihlásit od ', 'You can book classes again from ', 'Записатися на заняття знову можна з ', 'Записаться на занятия снова можно с ')
        || to_char(blocked, 'FMDD. FMMM') || '.'
      when lim is not null then
        n || public._l(L, ' z ', ' of ', ' з ', ' из ') || lim || public._l(L, ' absencí za 30 dní. Když nemůžeš přijít, odhlas se předem.',
          ' no-shows in 30 days. If you can''t come, cancel in advance.', ' пропусків за 30 днів. Якщо не можеш прийти, скасуй заздалегідь.',
          ' пропусков за 30 дней. Если не можешь прийти, отмени заранее.')
      else public._l(L, 'Když nemůžeš přijít, odhlas se předem.', 'If you can''t come, cancel in advance.',
                     'Якщо не можеш прийти, скасуй заздалегідь.', 'Если не можешь прийти, отмени заранее.') end,
    '/class/' || p_session);
end $$;
revoke execute on function public._class_noshow_notify(uuid, uuid) from public, anon, authenticated;

create or replace function public._class_attendance_check(p_session uuid, p_me uuid)
returns public.class_sessions language plpgsql stable security definer set search_path = public as $$
declare s public.class_sessions;
begin
  select * into s from public.class_sessions where id = p_session;
  if not found then raise exception 'Lekce nenalezena.'; end if;
  if not public._class_can_manage(s.gym_id, s.trainer_id, p_me) then raise exception 'Docházku zapisuje trenér lekce nebo vedení posilovny.'; end if;
  if s.cancelled_at is not null then raise exception 'Lekce je zrušená.'; end if;
  if s.starts_at > now() + interval '15 minutes' then raise exception 'Docházka jde zapsat až od začátku lekce.'; end if;
  if s.starts_at < now() - interval '14 days' then raise exception 'Docházka jde zapsat nejvýš 14 dní zpětně.'; end if;
  return s;
end $$;
revoke execute on function public._class_attendance_check(uuid, uuid) from public, anon, authenticated;

create or replace function public.class_attendance_set(p_session uuid, p_user uuid, p_attended boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  old_ boolean;
begin
  perform public._class_attendance_check(p_session, me);
  select attended into old_ from public.class_bookings where session_id = p_session and user_id = p_user and status = 'booked' for update;
  if not found then raise exception 'Tenhle člověk na lekci není přihlášený.'; end if;
  update public.class_bookings set attended = p_attended, attended_at = case when p_attended is null then null else now() end,
         marked_by = me, updated_at = now()
   where session_id = p_session and user_id = p_user;
  if p_attended = false and old_ is distinct from false then perform public._class_noshow_notify(p_session, p_user); end if;
end $$;
revoke execute on function public.class_attendance_set(uuid, uuid, boolean) from public, anon;
grant execute on function public.class_attendance_set(uuid, uuid, boolean) to authenticated;

-- „Ostatní nepřišli“: všem přihlášeným bez záznamu absence
create or replace function public.class_attendance_rest_absent(p_session uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  s public.class_sessions;
  r record;
  n int := 0;
begin
  s := public._class_attendance_check(p_session, me);
  if s.starts_at + make_interval(mins => s.duration_min) > now() then raise exception 'Nepřišlé jde zapsat až po konci lekce.'; end if;
  for r in update public.class_bookings set attended = false, attended_at = now(), marked_by = me, updated_at = now()
            where session_id = p_session and status = 'booked' and attended is null returning user_id
  loop
    perform public._class_noshow_notify(p_session, r.user_id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.class_attendance_rest_absent(uuid) from public, anon;
grant execute on function public.class_attendance_rest_absent(uuid) to authenticated;

-- ---------- čtení ----------
-- detail lekce: přihlášení s docházkou a počtem absencí; já: moje docházka
create or replace function public.class_session_get(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_gyms();
  s public.class_sessions;
begin
  select * into s from public.class_sessions where id = p_id;
  if not found or not public.module_on('clubs', me) then raise exception 'Lekce nenalezena.'; end if;
  return public._session_row(me, s)
    || jsonb_build_object(
         'gym', (select jsonb_build_object('id', g.id, 'name', g.name) from public.gyms g where g.id = s.gym_id),
         'description', (select c.description from public.gym_classes c where c.id = s.class_id),
         'my_attended', (select b.attended from public.class_bookings b where b.session_id = s.id and b.user_id = me and b.status = 'booked'),
         'attendance_open', s.cancelled_at is null and s.starts_at <= now() + interval '15 minutes' and s.starts_at >= now() - interval '14 days',
         'ended', s.starts_at + make_interval(mins => s.duration_min) <= now(),
         -- seznam přihlášených jen pro toho, kdo lekci spravuje
         'attendees', case when public._class_can_manage(s.gym_id, s.trainer_id, me) then coalesce((
            select jsonb_agg(public._person_mini(p) || jsonb_build_object('status', b.status, 'attended', b.attended,
                     'noshows', public._class_noshows(s.gym_id, b.user_id)) order by b.status, b.created_at)
              from public.class_bookings b join public.profiles p on p.id = b.user_id
             where b.session_id = s.id and b.status <> 'cancelled'), '[]'::jsonb) end);
end $$;

-- můj stav v posilovně (pro rozvrh v detailu posilovny)
create or replace function public.my_class_standing(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) then return null; end if;
  return (select jsonb_build_object('noshows', public._class_noshows(p_gym, me), 'limit', gp.noshow_limit, 'days', gp.noshow_days,
                                    'blocked_until', public._class_blocked_until(p_gym, me))
            from public.gym_profiles gp where gp.gym_id = p_gym);
end $$;
revoke execute on function public.my_class_standing(uuid) from public, anon;
grant execute on function public.my_class_standing(uuid) to authenticated;

-- pravidlo posilovny
create or replace function public.gym_class_rules(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._gym_role(p_gym, me) is null then raise exception 'Tohle vidí jen tým posilovny.'; end if;
  return (select jsonb_build_object('noshow_limit', noshow_limit, 'noshow_days', noshow_days,
                                    'can_edit', public._gym_manager(p_gym, me),
                                    'blocked', (select count(distinct b.user_id) from public.class_bookings b
                                                  join public.class_sessions s on s.id = b.session_id
                                                 where s.gym_id = p_gym and b.attended = false
                                                   and public._class_blocked_until(p_gym, b.user_id) is not null))
            from public.gym_profiles where gym_id = p_gym);
end $$;
revoke execute on function public.gym_class_rules(uuid) from public, anon;
grant execute on function public.gym_class_rules(uuid) to authenticated;

create or replace function public.gym_class_rules_save(p_gym uuid, p_limit int, p_days int)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Tohle nastavuje majitel nebo správce posilovny.'; end if;
  if p_limit is not null and p_limit not between 2 and 10 then raise exception 'Počet absencí musí být 2 až 10.'; end if;
  update public.gym_profiles set noshow_limit = p_limit, noshow_days = coalesce(p_days, 7) where gym_id = p_gym;
  if not found then raise exception 'Posilovna nemá účet.'; end if;
end $$;
revoke execute on function public.gym_class_rules_save(uuid, int, int) from public, anon;
grant execute on function public.gym_class_rules_save(uuid, int, int) to authenticated;
