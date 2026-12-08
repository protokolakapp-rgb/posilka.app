-- Fáze 2b: aktivita přátel na Přehledu + smazání účtu (povinné před feedem; Google Play to vyžaduje).

-- ---------- aktivita přátel ----------
-- Tréninky (s novými rekordy) a odznaky přátel za posledních 14 dní – jen co dovolí jejich soukromí.
create or replace function public.friends_activity(p_limit int default 15)
returns table (user_id uuid, nick text, name text, kind text, at timestamptz, data jsonb)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._require_social();
begin
  return query
  with fr as (
    select p.id, p.nick, p.name
      from public.friendships f
      join public.profiles p on p.id = case when f.requester = me then f.addressee else f.requester end
     where (f.requester = me or f.addressee = me) and f.status = 'accepted'
       and public._social_ready(p.id) and not public._blocked(me, p.id)
  ),
  w as (
    select fr.id, fr.nick, fr.name, 'workout'::text as kind, wk.created_at as at,
           jsonb_build_object(
             'date', wk.date, 'title', wk.title, 'exercises', jsonb_array_length(wk.exercises),
             'tonnage', (select coalesce(sum(coalesce((e ->> 'sets')::numeric, 0) * coalesce((e ->> 'reps')::numeric, 0)
                                             * coalesce((e ->> 'weight')::numeric, 0)), 0)
                           from jsonb_array_elements(wk.exercises) e),
             -- cviky, ve kterých padl osobní rekord (víc než kdykoli dřív)
             'records', (select coalesce(jsonb_agg(jsonb_build_object('name', e ->> 'name', 'weight', (e ->> 'weight')::numeric)), '[]'::jsonb)
                           from jsonb_array_elements(wk.exercises) e
                          where coalesce((e ->> 'weight')::numeric, 0) > 0
                            and exists (select 1 from public.workouts o, jsonb_array_elements(o.exercises) oe
                                         where o.client_id = wk.client_id and o.created_at < wk.created_at
                                           and lower(oe ->> 'name') = lower(e ->> 'name'))
                            and (e ->> 'weight')::numeric > (
                                select max(coalesce((oe ->> 'weight')::numeric, 0))
                                  from public.workouts o, jsonb_array_elements(o.exercises) oe
                                 where o.client_id = wk.client_id and o.created_at < wk.created_at
                                   and lower(oe ->> 'name') = lower(e ->> 'name')))
           ) as data
      from fr join public.workouts wk on wk.client_id = fr.id
     where wk.created_at > now() - interval '14 days'
       and public._can_see(me, fr.id, 'workouts')
  ),
  b as (
    select fr.id, fr.nick, fr.name, 'badge'::text, a.earned_at,
           jsonb_build_object('key', a.key, 'tier', a.tier,
                              'tiers', (select count(*) from public.achievement_tiers t where t.key = a.key))
      from fr join public.achievements_earned a on a.client_id = fr.id
     where a.earned_at > now() - interval '14 days'
       and a.key not in ('kudos', 'goal_done', 'challenge')
       and public.module_on('gamification', fr.id)
       and public._can_see(me, fr.id, 'badges')
  )
  select * from (select * from w union all select * from b) x
   order by x.at desc
   limit least(greatest(coalesce(p_limit, 15), 1), 50);
end $$;

revoke execute on function public.friends_activity(int) from public, anon;
grant execute on function public.friends_activity(int) to authenticated;

-- ---------- smazání účtu ----------
-- Smaže přihlášený účet se vším obsahem. Data, která člověk zapsal za někoho jiného
-- (trenér klientovi), zůstanou tomu druhému.
create or replace function public.delete_my_account(p_confirm text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if p_confirm is distinct from 'smazat' then raise exception 'Smazání účtu není potvrzené.'; end if;

  update public.workouts      set created_by = client_id where created_by = me and client_id <> me;
  update public.measurements  set created_by = client_id where created_by = me and client_id <> me;
  update public.food_entries  set created_by = client_id where created_by = me and client_id <> me;
  update public.water_entries set created_by = client_id where created_by = me and client_id <> me;

  delete from public.push_log where user_id = me;
  delete from public.client_errors where user_id = me;

  -- profil a vše navázané (tréninky, jídlo, odznaky, přátelé, …) se smaže kaskádou
  delete from auth.users where id = me;
end $$;

revoke execute on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
