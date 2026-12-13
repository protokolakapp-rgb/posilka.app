-- Audit P1-2: zpráva odejde jen jednou, i když se odeslání po výpadku signálu zkusí znovu.
-- Aplikace ke každé zprávě vymyslí client_id (uuid). Stejné client_id od stejného odesílatele
-- = ta samá zpráva → dm_send vrátí id už uložené zprávy a nic nového neuloží ani nepošle.

alter table public.dm_messages add column if not exists client_id uuid;
create unique index if not exists dm_messages_client_id on public.dm_messages (sender_id, client_id) where client_id is not null;

drop function if exists public.dm_send(uuid, text);

create or replace function public.dm_send(p_thread uuid, p_body text, p_client_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public._require_social();
  t public.dm_threads;
  o uuid;
  why text;
  b text := nullif(trim(coalesce(p_body, '')), '');
  other_read timestamptz;
  mid uuid;
  ts timestamptz := clock_timestamp();
  who text;
begin
  -- opakovaný pokus o tu samou zprávu: už je uložená
  if p_client_id is not null then
    select id into mid from public.dm_messages where sender_id = me and client_id = p_client_id;
    if mid is not null then return mid; end if;
  end if;

  t := public._dm_thread_for(p_thread, me);
  o := public._dm_other(t, me);
  why := public._dm_block_reason(me, o);
  other_read := case when t.user_a = me then t.b_read_at else t.a_read_at end;

  if why = 'blocked' then raise exception 'Konverzace nenalezena.'; end if;
  if why is not null then raise exception '%', public._dm_reason_text(why); end if;
  if b is null then raise exception 'Napiš zprávu.'; end if;
  if length(b) > 2000 then raise exception 'Zpráva je moc dlouhá (nejvýš 2000 znaků).'; end if;
  if (select count(*) from public.dm_messages where sender_id = me and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Moc zpráv najednou – chvilku počkej.';
  end if;
  if (select count(*) from public.dm_messages where sender_id = me and created_at > now() - interval '1 day') >= 1000 then
    raise exception 'Moc zpráv za den – zkus to zítra.';
  end if;

  insert into public.dm_messages (thread_id, sender_id, body, created_at, client_id)
  values (p_thread, me, b, ts, p_client_id)
  on conflict (sender_id, client_id) where client_id is not null do nothing
  returning id into mid;
  if mid is null then   -- dva pokusy naráz: vyhrál ten druhý
    select id into mid from public.dm_messages where sender_id = me and client_id = p_client_id;
    return mid;
  end if;

  -- push jen když druhý od mě nemá jinou nepřečtenou zprávu z posledních 3 minut (ať telefon nedrnčí u každé věty)
  if not exists (select 1 from public.dm_messages
                  where thread_id = p_thread and sender_id = me and deleted_at is null and id <> mid
                    and created_at > greatest(coalesce(other_read, '-infinity'), now() - interval '3 minutes')) then
    select name into who from public.profiles where id = me;
    perform public._notify(o, 'messages', who, left(b, 120), '/chat/' || p_thread);
  end if;

  update public.dm_threads
     set last_at = ts,
         a_read_at = case when user_a = me then ts else a_read_at end,
         b_read_at = case when user_b = me then ts else b_read_at end
   where id = p_thread;
  return mid;
end $$;

revoke execute on function public.dm_send(uuid, text, uuid) from public, anon;
grant execute on function public.dm_send(uuid, text, uuid) to authenticated;
