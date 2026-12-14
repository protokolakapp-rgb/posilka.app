-- Audit P2-5 (14. 12. 2026): XP se počítalo z celé historie (tréninky, jídlo, rekordy, odznaky, úkoly…)
-- pokaždé, když ho něco potřebovalo – žebříčky dokonce pro každého člověka v pořadí. Teď se XP po dnech
-- drží v tabulce xp_daily a přepočítá se jen tomu, komu se změnila data (spouštěče na zdrojových tabulkách).
--
-- _xp_events_raw = původní výpočet (beze změny), xp_events = čte xp_daily. Všichni volající jen sčítají
-- (celkem, za období, po dnech), takže denní součty dávají stejná čísla.
-- Pojistky: každou hodinu dopočítat lidi, kterým právě proběhl potvrzený termín (XP závisí na čase),
-- a každou noc přepočítat všechny (kdyby nějaká změna prošla mimo spouštěče).

create table if not exists public.xp_daily (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day     date not null,
  xp      int  not null,
  primary key (user_id, day)
);
alter table public.xp_daily enable row level security;   -- žádná pravidla = z aplikace nečitelné
revoke all on public.xp_daily from public, anon, authenticated;

-- původní výpočet pod novým jménem (tělo zůstává, jen se přejmenuje)
do $$
begin
  if not exists (select 1 from pg_proc where proname = '_xp_events_raw' and pronamespace = 'public'::regnamespace) then
    alter function public.xp_events(uuid) rename to _xp_events_raw;
  end if;
end $$;
revoke execute on function public._xp_events_raw(uuid) from public, anon, authenticated;

create or replace function public.xp_events(p_client uuid)
returns table (day date, xp int)
language sql stable security definer set search_path = public as $$
  select d.day, d.xp from public.xp_daily d where d.user_id = p_client;
$$;
revoke execute on function public.xp_events(uuid) from public, anon, authenticated;

-- přepočet XP jednoho člověka (zámek, ať se dva souběžné přepočty nepoperou)
create or replace function public._xp_refresh(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('xp:' || p_user::text, 0));
  delete from public.xp_daily where user_id = p_user;
  -- účet se právě maže (kaskáda) → nic nezapisovat
  if not exists (select 1 from public.profiles where id = p_user) then return; end if;
  insert into public.xp_daily (user_id, day, xp)
    select p_user, e.day, sum(e.xp)::int from public._xp_events_raw(p_user) e
     where e.day is not null group by e.day having sum(e.xp) <> 0;
end $$;
revoke execute on function public._xp_refresh(uuid) from public, anon, authenticated;

-- spouštěč pro tabulky, ze kterých se XP počítá: TG_ARGV[0] = sloupec s uživatelem
create or replace function public._xp_touch()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  q text := case tg_op
    when 'INSERT' then format('select distinct %1$I from nt', tg_argv[0])
    when 'DELETE' then format('select distinct %1$I from ot', tg_argv[0])
    else format('select %1$I from nt union select %1$I from ot', tg_argv[0]) end;
begin
  for u in execute q loop perform public._xp_refresh(u); end loop;
  return null;
end $$;
revoke execute on function public._xp_touch() from public, anon, authenticated;

-- výzvy mezi přáteli: XP za splnění závisí i na počtu účastníků a délce výzvy → přepočítat všechny členy
create or replace function public._xp_touch_challenge()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  q text := case
    when tg_table_name = 'group_challenges' then
      'select m.user_id from public.group_challenge_members m where m.challenge_id in (select id from nt union select id from ot)'
    when tg_op = 'INSERT' then
      'select m.user_id from public.group_challenge_members m where m.challenge_id in (select challenge_id from nt) union select user_id from nt'
    when tg_op = 'DELETE' then
      'select m.user_id from public.group_challenge_members m where m.challenge_id in (select challenge_id from ot) union select user_id from ot'
    else
      'select m.user_id from public.group_challenge_members m where m.challenge_id in (select challenge_id from nt union select challenge_id from ot)
       union select user_id from ot' end;
begin
  if tg_table_name = 'group_challenges' and tg_op <> 'UPDATE' then return null; end if;
  for u in execute q loop perform public._xp_refresh(u); end loop;
  return null;
end $$;
revoke execute on function public._xp_touch_challenge() from public, anon, authenticated;

-- spouštěče: pro každou tabulku zvlášť vložení, úprava a smazání (přechodové tabulky nt / ot)
do $$
declare
  t record;
begin
  for t in select * from (values
    ('workouts', 'client_id'), ('food_entries', 'client_id'), ('water_entries', 'client_id'), ('measurements', 'client_id'),
    ('achievements_earned', 'client_id'), ('sessions', 'client_id'), ('quests', 'client_id'), ('nutrition_goals', 'client_id'),
    ('season_members', 'user_id'), ('team_rewards', 'user_id')) v(tbl, col)
  loop
    execute format('drop trigger if exists %1$s_xp_ins on public.%1$I', t.tbl);
    execute format('drop trigger if exists %1$s_xp_upd on public.%1$I', t.tbl);
    execute format('drop trigger if exists %1$s_xp_del on public.%1$I', t.tbl);
    execute format('create trigger %1$s_xp_ins after insert on public.%1$I referencing new table as nt for each statement execute function public._xp_touch(%2$L)', t.tbl, t.col);
    execute format('create trigger %1$s_xp_upd after update on public.%1$I referencing old table as ot new table as nt for each statement execute function public._xp_touch(%2$L)', t.tbl, t.col);
    execute format('create trigger %1$s_xp_del after delete on public.%1$I referencing old table as ot for each statement execute function public._xp_touch(%2$L)', t.tbl, t.col);
  end loop;
end $$;

drop trigger if exists group_challenge_members_xp_ins on public.group_challenge_members;
drop trigger if exists group_challenge_members_xp_upd on public.group_challenge_members;
drop trigger if exists group_challenge_members_xp_del on public.group_challenge_members;
drop trigger if exists group_challenges_xp_upd on public.group_challenges;
create trigger group_challenge_members_xp_ins after insert on public.group_challenge_members
  referencing new table as nt for each statement execute function public._xp_touch_challenge();
create trigger group_challenge_members_xp_upd after update on public.group_challenge_members
  referencing old table as ot new table as nt for each statement execute function public._xp_touch_challenge();
create trigger group_challenge_members_xp_del after delete on public.group_challenge_members
  referencing old table as ot for each statement execute function public._xp_touch_challenge();
create trigger group_challenges_xp_upd after update on public.group_challenges
  referencing old table as ot new table as nt for each statement execute function public._xp_touch_challenge();

-- změna stupňů odznaků (nejvyšší úroveň = 100 XP) mění XP všem, kdo odznak mají
create or replace function public._xp_touch_tiers()
returns trigger language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  for u in select distinct client_id from public.achievements_earned loop perform public._xp_refresh(u); end loop;
  return null;
end $$;
revoke execute on function public._xp_touch_tiers() from public, anon, authenticated;
drop trigger if exists achievement_tiers_xp on public.achievement_tiers;
create trigger achievement_tiers_xp after insert or update or delete on public.achievement_tiers
  for each statement execute function public._xp_touch_tiers();

-- pojistky z pg_cron
create or replace function public.xp_refresh_sessions()
returns int language plpgsql security definer set search_path = public as $$
declare u uuid; n int := 0;
begin
  for u in select distinct client_id from public.sessions
            where status = 'confirmed' and start_at between now() - interval '70 minutes' and now() loop
    perform public._xp_refresh(u); n := n + 1;
  end loop;
  return n;
end $$;
create or replace function public.xp_refresh_all()
returns int language plpgsql security definer set search_path = public as $$
declare u uuid; n int := 0;
begin
  for u in select id from public.profiles loop perform public._xp_refresh(u); n := n + 1; end loop;
  return n;
end $$;
revoke execute on function public.xp_refresh_sessions() from public, anon, authenticated;
revoke execute on function public.xp_refresh_all() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('posilka-xp-sessions', '7 * * * *', 'select public.xp_refresh_sessions()');
  perform cron.schedule('posilka-xp-nightly', '41 3 * * *', 'select public.xp_refresh_all()');
exception when others then
  raise notice 'pg_cron není k dispozici – XP se přepočítá jen spouštěči (%).', sqlerrm;
end $$;

-- naplnit pro všechny
select public.xp_refresh_all();
