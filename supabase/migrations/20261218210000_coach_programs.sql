-- Program od trenéra (18. 12. 2026): trenér sestaví klientovi program na víc týdnů (`training_programs`, v0.76)
-- ze svých šablon. Program patří klientovi (cvičí a posouvá ho sám, může ho upravit i smazat); trenér vidí postup
-- všech programů klienta a upraví ty, které poslal (stav s dosaženými vahami počítá aplikace, `src/lib/program.ts`).

alter table public.training_programs add column if not exists from_trainer uuid references public.profiles (id) on delete set null;
alter table public.training_programs add column if not exists trainer_note text check (char_length(trainer_note) <= 300);
create index if not exists training_programs_trainer_fk_idx on public.training_programs (from_trainer);

create or replace function public._training_programs_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  coach boolean := coalesce(current_setting('posilka.prog_for', true), '') = coalesce(new.owner_id::text, '-');
begin
  if tg_op = 'INSERT' then
    -- program je vždy tvůj; výjimka jen pro coach_program_save (nastavení posilka.prog_for, z aplikace nedostupné)
    if not coach then
      new.owner_id := coalesce(auth.uid(), new.owner_id);
      new.from_trainer := null; new.trainer_note := null;
    end if;
    if (select count(*) from public.training_programs where owner_id = new.owner_id) >= 10 then
      raise exception 'Programů můžeš mít nejvýš 10 – nějaký smaž.';
    end if;
  else
    new.owner_id := old.owner_id; new.created_at := old.created_at;
    if not coach then new.from_trainer := old.from_trainer; new.trainer_note := old.trainer_note; end if;
  end if;
  -- dny jako u plánů posiloven: 1–7 dní × 1–20 cviků (kontrola tady, `_valid_plan_days` není pro aplikaci spustitelná)
  if not public._valid_plan_days(new.days) then raise exception 'Program potřebuje 1–7 dní a v každém 1–20 cviků.'; end if;
  new.updated_at := now();
  if new.active and (select count(*) from public.training_programs where owner_id = new.owner_id and active and id <> new.id) >= 3 then
    raise exception 'Běžet můžou nejvýš 3 programy najednou.';
  end if;
  if pg_column_size(new.state) > 20000 then raise exception 'Stav programu je moc velký.'; end if;
  return new;
end $$;

create or replace function public._coach_program_row(p public.training_programs, p_me uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'days', p.days, 'increment', p.increment, 'deload_every', p.deload_every,
    'deload_pct', p.deload_pct, 'state', p.state, 'active', p.active, 'created_at', p.created_at, 'updated_at', p.updated_at,
    'from_trainer', p.from_trainer, 'trainer_note', p.trainer_note, 'mine', coalesce(p.from_trainer = p_me, false));
$$;

-- trenér: všechny programy klienta (postup, váhy, historie)
create or replace function public.coach_client_programs(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_coach_of(p_client);
begin
  return coalesce((select jsonb_agg(public._coach_program_row(p, me) order by p.active desc, p.updated_at desc)
    from public.training_programs p where p.owner_id = p_client), '[]'::jsonb);
end $$;

-- trenér pošle nový program (p_id null) nebo upraví program, který poslal; p_state = stav spočítaný aplikací
create or replace function public.coach_program_save(p_client uuid, p_id uuid, p_name text, p_days jsonb, p_increment numeric,
  p_deload_every int, p_state jsonb, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_coach_of(p_client);
  id_ uuid := p_id;
  L text;
  nm text := trim(coalesce(p_name, ''));
begin
  if jsonb_typeof(p_state) is distinct from 'object' then raise exception 'Chybí stav programu.'; end if;
  perform set_config('posilka.prog_for', p_client::text, true);
  if p_id is null then
    if (select count(*) from public.training_programs where from_trainer = me and created_at > now() - interval '1 day') >= 20 then
      raise exception 'Programů je dnes moc, zkus to zítra.';
    end if;
    insert into public.training_programs (owner_id, name, days, increment, deload_every, state, from_trainer, trainer_note)
    values (p_client, nm, p_days, p_increment, p_deload_every, p_state, me, nullif(left(trim(coalesce(p_note, '')), 300), ''))
    returning id into id_;
  else
    update public.training_programs
       set name = nm, days = p_days, increment = p_increment, deload_every = p_deload_every, state = p_state,
           trainer_note = nullif(left(trim(coalesce(p_note, '')), 300), '')
     where id = p_id and owner_id = p_client and from_trainer = me;
    if not found then raise exception 'Upravit můžeš jen program, který jsi klientovi poslal/a.'; end if;
  end if;
  perform set_config('posilka.prog_for', '', true);
  select coalesce(lang, 'cs') into L from public.profiles where id = p_client;
  perform public._notify(p_client, 'coach',
    case when p_id is null then public._l(L, 'Trenér ti poslal program', 'Your trainer sent you a program', 'Тренер надіслав тобі програму', 'Тренер прислал тебе программу')
         else public._l(L, 'Trenér upravil tvůj program', 'Your trainer updated your program', 'Тренер змінив твою програму', 'Тренер изменил твою программу') end,
    nm, '/program/' || id_);
  return id_;
end $$;

-- trenér smaže program, který poslal, jen dokud podle něj klient necvičil
create or replace function public.coach_program_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p public.training_programs;
begin
  select * into p from public.training_programs where id = p_id;
  if not found or p.from_trainer is distinct from public._require_coach_of(p.owner_id) then raise exception 'Program nenalezen.'; end if;
  if coalesce((p.state ->> 'done')::int, 0) > 0 then raise exception 'Klient už podle programu cvičil – smazat ho může jen on.'; end if;
  delete from public.training_programs where id = p_id;
end $$;

revoke execute on function public._coach_program_row(public.training_programs, uuid) from public, anon, authenticated;
revoke execute on function public.coach_client_programs(uuid), public.coach_program_save(uuid, uuid, text, jsonb, numeric, int, jsonb, text),
  public.coach_program_delete(uuid) from public, anon;
grant execute on function public.coach_client_programs(uuid), public.coach_program_save(uuid, uuid, text, jsonb, numeric, int, jsonb, text),
  public.coach_program_delete(uuid) to authenticated;
