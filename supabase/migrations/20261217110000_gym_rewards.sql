-- Věrnostní odměny posilovny (17. 12. 2026, `docs/ucty-posiloven.md`, fáze 16).
-- Majitel nebo správce vyhlásí odměnu „každých N návštěv“ (např. 10. vstup zdarma, protein shake). Návštěva = den
-- se zapsaným vstupem (dva vstupy za den se počítají jednou), počítá se od vyhlášení odměny. Po N návštěvách vznikne
-- poukaz, člen dostane upozornění a ukáže ho na recepci; tým ho uplatní (u vstupu nebo v detailu člena).
-- Platby ani skutečné peníze v aplikaci nejsou – co odměna znamená, zařídí posilovna.

create table if not exists public.gym_rewards (
  id          uuid primary key default gen_random_uuid(),
  gym_id      uuid not null references public.gyms (id) on delete cascade,
  title       text not null check (char_length(title) between 2 and 60),
  every       int not null check (every between 3 and 100),
  active      boolean not null default true,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  ended_at    timestamptz
);
create index if not exists gym_rewards_gym_idx on public.gym_rewards (gym_id) where active;
create index if not exists gym_rewards_created_by_fk_idx on public.gym_rewards (created_by);

create table if not exists public.gym_reward_vouchers (
  id          uuid primary key default gen_random_uuid(),
  reward_id   uuid not null references public.gym_rewards (id) on delete cascade,
  gym_id      uuid not null references public.gyms (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  milestone   int not null,
  earned_at   timestamptz not null default now(),
  used_at     timestamptz,
  used_by     uuid references public.profiles (id) on delete set null,
  unique (reward_id, user_id, milestone)
);
create index if not exists gym_reward_vouchers_user_idx on public.gym_reward_vouchers (user_id, gym_id) where used_at is null;
create index if not exists gym_reward_vouchers_gym_idx on public.gym_reward_vouchers (gym_id);
create index if not exists gym_reward_vouchers_used_by_fk_idx on public.gym_reward_vouchers (used_by);

alter table public.gym_rewards enable row level security;
alter table public.gym_reward_vouchers enable row level security;
revoke all on public.gym_rewards, public.gym_reward_vouchers from anon, authenticated;

-- Návštěvy (dny se vstupem) člověka v posilovně od daného okamžiku
create or replace function public._reward_visits(p_gym uuid, p_user uuid, p_since timestamptz)
returns int language sql stable security definer set search_path = public as $$
  select count(distinct (c.at at time zone 'Europe/Prague')::date)::int
    from public.gym_checkins c where c.gym_id = p_gym and c.user_id = p_user and c.at >= p_since;
$$;

-- Po vstupu: dorovnat poukazy za každou odměnu, kde člověk dosáhl dalšího násobku
create or replace function public._reward_check()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int;
  L text;
  gname text;
begin
  for r in select * from public.gym_rewards where gym_id = new.gym_id and active loop
    n := public._reward_visits(new.gym_id, new.user_id, r.created_at) / r.every;
    if n > 0 and not exists (select 1 from public.gym_reward_vouchers v where v.reward_id = r.id and v.user_id = new.user_id and v.milestone = n) then
      insert into public.gym_reward_vouchers (reward_id, gym_id, user_id, milestone) values (r.id, new.gym_id, new.user_id, n)
      on conflict do nothing;
      select coalesce(lang, 'cs') into L from public.profiles where id = new.user_id;
      select name into gname from public.gyms where id = new.gym_id;
      perform public._notify(new.user_id, 'gym_rewards',
        public._l(L, 'Odměna za věrnost 🎁', 'Loyalty reward 🎁', 'Нагорода за вірність 🎁', 'Награда за верность 🎁'),
        gname || ': ' || r.title, '/membership/' || new.gym_id);
    end if;
  end loop;
  return null;
end $$;
revoke execute on function public._reward_visits(uuid, uuid, timestamptz), public._reward_check() from public, anon, authenticated;
drop trigger if exists gym_checkins_rewards on public.gym_checkins;
create trigger gym_checkins_rewards after insert on public.gym_checkins for each row execute function public._reward_check();

-- Odměny a postup jednoho člověka (pro člena i tým)
create or replace function public._rewards_for(p_gym uuid, p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'programs', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'every', r.every,
                     'have', public._reward_visits(p_gym, p_user, r.created_at) % r.every) order by r.every, r.created_at)
                   from public.gym_rewards r where r.gym_id = p_gym and r.active), '[]'::jsonb),
    'vouchers', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'title', r.title, 'earned_at', v.earned_at) order by v.earned_at)
                   from public.gym_reward_vouchers v join public.gym_rewards r on r.id = v.reward_id
                  where v.gym_id = p_gym and v.user_id = p_user and v.used_at is null), '[]'::jsonb),
    'used', (select count(*) from public.gym_reward_vouchers v where v.gym_id = p_gym and v.user_id = p_user and v.used_at is not null));
$$;
revoke execute on function public._rewards_for(uuid, uuid) from public, anon, authenticated;

-- Člen: moje odměny v posilovně (jen aktivní člen)
create or replace function public.my_gym_rewards(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if not exists (select 1 from public.gym_members where gym_id = p_gym and user_id = me and status = 'active') then
    return jsonb_build_object('programs', '[]'::jsonb, 'vouchers', '[]'::jsonb, 'used', 0);
  end if;
  return public._rewards_for(p_gym, me);
end $$;

-- Přehled: nevyužité poukazy ze všech posiloven
create or replace function public.my_vouchers()
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.module_on('clubs', me) then return; end if;
  return query
    select jsonb_build_object('id', v.id, 'title', r.title, 'earned_at', v.earned_at, 'gym', jsonb_build_object('id', g.id, 'name', g.name))
      from public.gym_reward_vouchers v join public.gym_rewards r on r.id = v.reward_id join public.gyms g on g.id = v.gym_id
      join public.gym_members m on m.gym_id = v.gym_id and m.user_id = me and m.status = 'active'
     where v.user_id = me and v.used_at is null
     order by v.earned_at limit 5;
end $$;

-- Tým: odměny a postup člena (recepce, detail člena)
create or replace function public.gym_member_rewards(p_gym uuid, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_staff(p_gym);
begin
  if not exists (select 1 from public.gym_members where gym_id = p_gym and user_id = p_user and status = 'active') then
    raise exception 'Člen nenalezen.';
  end if;
  return public._rewards_for(p_gym, p_user);
end $$;

-- Tým uplatní poukaz (kdokoli z týmu, i trenér na recepci)
create or replace function public.gym_voucher_use(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  v public.gym_reward_vouchers;
begin
  select * into v from public.gym_reward_vouchers where id = p_id for update;
  if not found or public._gym_role(v.gym_id, me) is null then raise exception 'Poukaz nenalezen.'; end if;
  if v.used_at is not null then raise exception 'Poukaz už je uplatněný.'; end if;
  update public.gym_reward_vouchers set used_at = now(), used_by = me where id = p_id;
end $$;

-- Správa: odměny posilovny se statistikou (vidí celý tým, mění majitel a správce)
create or replace function public.gym_rewards_list(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_staff(p_gym);
begin
  return jsonb_build_object(
    'can_edit', public._gym_manager(p_gym, me),
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'every', r.every, 'created_at', r.created_at,
               'earned', (select count(*) from public.gym_reward_vouchers v where v.reward_id = r.id),
               'used', (select count(*) from public.gym_reward_vouchers v where v.reward_id = r.id and v.used_at is not null)) order by r.created_at)
             from public.gym_rewards r where r.gym_id = p_gym and r.active), '[]'::jsonb));
end $$;

create or replace function public.gym_reward_save(p_gym uuid, p_title text, p_every int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  id_ uuid;
begin
  if not public._gym_manager(p_gym, me) then raise exception 'Odměny vyhlašuje majitel nebo správce posilovny.'; end if;
  if not public._gym_verified(p_gym) then raise exception 'Odměny může mít jen ověřená posilovna.'; end if;
  if (select count(*) from public.gym_rewards where gym_id = p_gym and active) >= 5 then
    raise exception 'Posilovna může mít najednou nejvýš 5 odměn.';
  end if;
  begin
    insert into public.gym_rewards (gym_id, title, every, created_by) values (p_gym, public._clean_opt(p_title, 60), p_every, me)
    returning id into id_;
  exception when check_violation or not_null_violation then
    raise exception 'Napiš odměnu (2–60 znaků) a počet návštěv 3–100.';
  end;
  return id_;
end $$;

-- Ukončit odměnu: nové poukazy nevzniknou, nevyužité zůstanou platné
create or replace function public.gym_reward_end(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_clubs();
  g uuid;
begin
  select gym_id into g from public.gym_rewards where id = p_id and active;
  if g is null or not public._gym_manager(g, me) then raise exception 'Odměna nenalezena.'; end if;
  update public.gym_rewards set active = false, ended_at = now() where id = p_id;
end $$;

-- Testovací režim: konec smaže i odměny
create or replace function public.admin_gym_test_end(p_gym uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._require_clubs();
begin
  if public._admin_level(me) is distinct from 'owner' then raise exception 'Testovací režim má jen hlavní admin.'; end if;
  if not public._gym_test(p_gym) then raise exception 'Tahle posilovna není v testovacím režimu.'; end if;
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

revoke execute on function public.my_gym_rewards(uuid), public.my_vouchers(), public.gym_member_rewards(uuid, uuid), public.gym_voucher_use(uuid),
  public.gym_rewards_list(uuid), public.gym_reward_save(uuid, text, int), public.gym_reward_end(uuid) from public, anon;
grant execute on function public.my_gym_rewards(uuid), public.my_vouchers(), public.gym_member_rewards(uuid, uuid), public.gym_voucher_use(uuid),
  public.gym_rewards_list(uuid), public.gym_reward_save(uuid, text, int), public.gym_reward_end(uuid) to authenticated;
