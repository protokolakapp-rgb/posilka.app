-- Audit P2-6 (14. 12. 2026): úklid fotek na serveru. Dosud je mazala jen aplikace (removeAllMyMedia při smazání
-- účtu, smazání příspěvku) – když se to nepovedlo (spadlá aplikace, výpadek, účet smazaný jinak), soubory zůstaly.
-- media_orphans vrátí soubory v bucketu media, které už nikam nepatří; maže je Edge Function media-cleanup
-- (Storage API), kterou každou noc zavolá pg_cron. Jen soubory starší než den (fotka nahraná těsně před
-- vytvořením příspěvku nebo změnou profilové fotky se nesmaže).

create or replace function public.media_orphans(p_limit int default 500)
returns setof text language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
   where o.bucket_id = 'media' and o.created_at < now() - interval '1 day'
     and (
       -- účet už neexistuje
       not exists (select 1 from public.profiles p where p.id::text = split_part(o.name, '/', 1))
       -- fotka příspěvku, který už není
       or (split_part(o.name, '/', 2) = 'posts' and not exists (select 1 from public.posts x where o.name = any (x.photos)))
       -- stará profilová fotka
       or (split_part(o.name, '/', 2) = 'avatar' and not exists (select 1 from public.profiles p where p.avatar_path = o.name))
     )
   order by o.created_at
   limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;
revoke execute on function public.media_orphans(int) from public, anon, authenticated;
grant execute on function public.media_orphans(int) to service_role;

do $$
begin
  perform cron.schedule('posilka-media-cleanup', '23 4 * * *',
    $c$select net.http_post(url := 'https://gxqyrspclugpvdabqsyj.supabase.co/functions/v1/media-cleanup',
                            body := '{}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb)$c$);
exception when others then
  raise notice 'pg_cron není k dispozici – fotky se uklidí jen z aplikace (%).', sqlerrm;
end $$;
