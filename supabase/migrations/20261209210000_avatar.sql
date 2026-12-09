-- Fáze 6: avatar (plochá kreslená postava) a kosmetika za železo.
-- Železo = 1 za každých 10 XP (počítá se z xp_events) minus utracené. Nikdy za peníze.
-- Vzhled předmětů kreslí aplikace (SVG); databáze zná jen klíč, část postavy, cenu a minimální úroveň.

alter table public.profiles add column if not exists avatar_look jsonb;

create table if not exists public.cosmetics (
  key       text primary key,
  slot      text not null check (slot in ('skin', 'hair', 'hair_color', 'beard', 'top', 'bg', 'acc')),
  price     int  not null default 0 check (price >= 0),
  min_level int  not null default 1 check (min_level between 1 and 7),
  sort      int  not null default 0
);
alter table public.cosmetics enable row level security;
revoke all on public.cosmetics from anon;
grant select on public.cosmetics to authenticated;
drop policy if exists "cosmetics: read" on public.cosmetics;
create policy "cosmetics: read" on public.cosmetics for select to authenticated using (true);

insert into public.cosmetics (key, slot, price, min_level, sort) values
  -- pleť (vše zdarma)
  ('skin_1', 'skin', 0, 1, 1), ('skin_2', 'skin', 0, 1, 2), ('skin_3', 'skin', 0, 1, 3),
  ('skin_4', 'skin', 0, 1, 4), ('skin_5', 'skin', 0, 1, 5), ('skin_6', 'skin', 0, 1, 6),
  -- účes
  ('hair_none', 'hair', 0, 1, 1), ('hair_buzz', 'hair', 0, 1, 2), ('hair_short', 'hair', 0, 1, 3), ('hair_long', 'hair', 0, 1, 4),
  ('hair_ponytail', 'hair', 0, 1, 5), ('hair_bun', 'hair', 40, 1, 6), ('hair_afro', 'hair', 60, 1, 7), ('hair_mohawk', 'hair', 120, 2, 8),
  -- barva vlasů
  ('hc_black', 'hair_color', 0, 1, 1), ('hc_brown', 'hair_color', 0, 1, 2), ('hc_auburn', 'hair_color', 0, 1, 3),
  ('hc_blond', 'hair_color', 0, 1, 4), ('hc_red', 'hair_color', 0, 1, 5), ('hc_grey', 'hair_color', 0, 1, 6),
  ('hc_blue', 'hair_color', 50, 1, 7), ('hc_pink', 'hair_color', 50, 1, 8), ('hc_green', 'hair_color', 50, 1, 9), ('hc_orange', 'hair_color', 80, 2, 10),
  -- vousy
  ('beard_none', 'beard', 0, 1, 1), ('beard_stubble', 'beard', 0, 1, 2), ('beard_mustache', 'beard', 30, 1, 3), ('beard_full', 'beard', 60, 1, 4),
  -- oblečení
  ('top_tee', 'top', 0, 1, 1), ('top_white', 'top', 0, 1, 2), ('top_tank', 'top', 0, 1, 3), ('top_hoodie', 'top', 60, 1, 4),
  ('top_jacket', 'top', 90, 1, 5), ('top_jersey', 'top', 120, 2, 6), ('top_kimono', 'top', 150, 2, 7),
  ('top_posilka', 'top', 200, 3, 8), ('top_gold', 'top', 500, 7, 9),
  -- pozadí
  ('bg_plain', 'bg', 0, 1, 1), ('bg_white', 'bg', 0, 1, 2), ('bg_orange', 'bg', 30, 1, 3), ('bg_stripes', 'bg', 60, 1, 4),
  ('bg_gym', 'bg', 100, 2, 5), ('bg_sunset', 'bg', 100, 2, 6), ('bg_night', 'bg', 150, 3, 7), ('bg_fire', 'bg', 250, 4, 8), ('bg_gold', 'bg', 400, 6, 9),
  -- doplněk
  ('acc_none', 'acc', 0, 1, 1), ('acc_headband', 'acc', 40, 1, 2), ('acc_glasses', 'acc', 40, 1, 3), ('acc_cap', 'acc', 60, 1, 4),
  ('acc_sunglasses', 'acc', 80, 2, 5), ('acc_headphones', 'acc', 120, 2, 6), ('acc_medal', 'acc', 150, 3, 7),
  ('acc_chain', 'acc', 200, 4, 8), ('acc_crown', 'acc', 600, 7, 9)
on conflict (key) do update set slot = excluded.slot, price = excluded.price, min_level = excluded.min_level, sort = excluded.sort;

create table if not exists public.cosmetics_owned (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  key         text not null references public.cosmetics (key) on delete cascade,
  price       int  not null,                                  -- kolik železa stál (zůstatek = vydělané − součet)
  acquired_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.cosmetics_owned enable row level security;
revoke all on public.cosmetics_owned from anon, authenticated;

-- ---------- peněženka ----------
create or replace function public._wallet(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with x as (select coalesce(sum(xp), 0)::int as xp from public.xp_events(p_user)),
       s as (select coalesce(sum(price), 0)::int as spent from public.cosmetics_owned where user_id = p_user)
  select jsonb_build_object(
    'xp', x.xp, 'earned', x.xp / 10, 'spent', s.spent, 'iron', x.xp / 10 - s.spent, 'level', public._level_of(x.xp),
    'owned', coalesce((select jsonb_agg(key) from public.cosmetics_owned where user_id = p_user), '[]'::jsonb),
    'look', (select avatar_look from public.profiles where id = p_user))
  from x, s;
$$;

create or replace function public.my_wallet()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  return public._wallet(me);
end $$;

-- Koupit předmět za železo
create or replace function public.buy_cosmetic(p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c public.cosmetics;
  w jsonb;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('gamification', me) then raise exception 'Gamifikace je vypnutá.'; end if;
  perform pg_advisory_xact_lock(hashtext('cosmetics:' || me::text));      -- dva nákupy naráz neprojdou se stejným železem
  select * into c from public.cosmetics where key = p_key;
  if not found then raise exception 'Předmět nenalezen.'; end if;
  if c.price = 0 or exists (select 1 from public.cosmetics_owned where user_id = me and key = p_key) then
    return public._wallet(me);
  end if;
  w := public._wallet(me);
  if (w ->> 'level')::int < c.min_level then raise exception 'Tohle se odemkne na úrovni %.', c.min_level; end if;
  if (w ->> 'iron')::int < c.price then raise exception 'Nemáš dost železa.'; end if;
  insert into public.cosmetics_owned (user_id, key, price) values (me, p_key, c.price);
  return public._wallet(me);
end $$;

-- Uložit vzhled postavy (každá část musí být zdarma a odemčená, nebo koupená); null = smazat postavu
create or replace function public.set_avatar_look(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  lvl int;
  k text;
  v text;
  c public.cosmetics;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if p is null or p = 'null'::jsonb then
    update public.profiles set avatar_look = null where id = me;
    return public._wallet(me);
  end if;
  lvl := (public._wallet(me) ->> 'level')::int;
  for k, v in select key, value #>> '{}' from jsonb_each(p) loop
    select * into c from public.cosmetics where key = v;
    if not found or c.slot <> k then raise exception 'Neplatný vzhled postavy.'; end if;
    if not ((c.price = 0 and c.min_level <= lvl)
            or exists (select 1 from public.cosmetics_owned where user_id = me and key = v)) then
      raise exception 'Tohle ještě nemáš odemčené.';
    end if;
  end loop;
  if not (p ? 'skin' and p ? 'hair' and p ? 'top' and p ? 'bg') then raise exception 'Neplatný vzhled postavy.'; end if;
  update public.profiles set avatar_look = p where id = me;
  return public._wallet(me);
end $$;

-- Vzhled postav pro seznam lidí (já vždy; ostatní jen v komunitě a nezablokovaní)
create or replace function public.avatar_looks(p_ids uuid[])
returns table (id uuid, look jsonb)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  return query
    select p.id, p.avatar_look from public.profiles p
     where p.id = any (p_ids[1:200]) and p.avatar_look is not null
       and (p.id = me or (public._social_ready(p.id) and not public._blocked(me, p.id)));
end $$;

revoke execute on function public._wallet(uuid) from public, anon, authenticated;
revoke execute on function public.my_wallet(), public.buy_cosmetic(text), public.set_avatar_look(jsonb), public.avatar_looks(uuid[]) from public, anon;
grant execute on function public.my_wallet(), public.buy_cosmetic(text), public.set_avatar_look(jsonb), public.avatar_looks(uuid[]) to authenticated;
