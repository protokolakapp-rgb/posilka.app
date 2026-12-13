-- Audit P2-2 (13. 12. 2026): komunita je od 15 let. Kromě zaškrtnutí „Je mi aspoň 15 let“ teď
-- databáze odmítne vstup do komunity, když rok narození v profilu (Tělo a cíl) říká, že je člověku letos méně než 15.

create or replace function public.social_join(p_nick text, p_confirm boolean)
returns text language plpgsql security definer set search_path = public as $$
declare
  n text := public._clean_nick(p_nick);
  born int;
begin
  if auth.uid() is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('social', auth.uid()) then raise exception 'Komunita je vypnutá.'; end if;
  if p_confirm is not true then raise exception 'Potvrď, že ti je aspoň 15 let a souhlasíš s pravidly.'; end if;
  select birth_year into born from public.profiles where id = auth.uid();
  if born is not null and extract(year from public._today())::int - born < 15 then
    raise exception 'Komunita je od 15 let.';
  end if;
  perform public._check_nick(n, auth.uid());
  update public.profiles
     set nick = n, social_ok_at = coalesce(social_ok_at, now()),
         friend_code = coalesce(friend_code, public._new_friend_code())
   where id = auth.uid();
  return n;
end $$;
