-- =========================================================
-- Posilka – hlášení chyb z aplikace (proč aplikace v telefonu nenaběhla)
-- Aplikace pošle chybu přes log_client_error (i nepřihlášená). Číst jde jen v Supabase
-- (Table editor → client_errors), aplikace ani uživatelé je nevidí. Starší než 30 dní se mažou.
-- Jde spustit opakovaně.
-- =========================================================

create table if not exists public.client_errors (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id    uuid,
  fatal      boolean not null default false,
  place      text,
  version    text,
  message    text not null,
  stack      text
);
create index if not exists client_errors_created_idx on public.client_errors (created_at);
alter table public.client_errors enable row level security;
revoke all on public.client_errors from authenticated, anon;

create or replace function public.log_client_error(p_message text, p_stack text, p_fatal boolean, p_where text, p_version text)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- pojistka proti zahlcení: nejvýš 300 hlášení za hodinu
  if (select count(*) from public.client_errors where created_at > now() - interval '1 hour') >= 300 then return; end if;
  insert into public.client_errors (user_id, fatal, place, version, message, stack)
  values (auth.uid(), coalesce(p_fatal, false), left(p_where, 40), left(p_version, 120),
          left(coalesce(p_message, '?'), 1000), left(p_stack, 4000));
  delete from public.client_errors where created_at < now() - interval '30 days';
end;
$$;

revoke execute on function public.log_client_error(text, text, boolean, text, text) from public;
grant execute on function public.log_client_error(text, text, boolean, text, text) to anon, authenticated;
