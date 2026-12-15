-- Režim Posilovna (15. 12. 2026, `docs/ucty-posiloven.md`, krok 7): vlastní Přehled pro tým ověřené posilovny.
-- Jedním dotazem: dnešní vstupy, členové, žádosti o členství, dnešní lekce, končící permanentky, běžící výzvy,
-- poslední novinka a čekající pozvánky do týmu. Trenér posilovny vidí vstupy, lekce a výzvy; žádosti, permanentky
-- a tým jen majitel a správce (stejně jako v Moje posilovna). Nic nového se neukládá.

create or replace function public.gym_dashboard(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public._require_staff(p_gym);
  mgr boolean := public._gym_manager(p_gym, me);
  d date := public._today();
begin
  if not public._gym_verified(p_gym) then raise exception 'Režim Posilovna má jen ověřená posilovna.'; end if;
  return jsonb_build_object(
    'gym', (select jsonb_build_object('id', g.id, 'name', g.name, 'city', coalesce(g.city, g.area)) from public.gyms g where g.id = p_gym),
    'role', public._gym_role(p_gym, me),
    'members', (select count(*) from public.gym_members where gym_id = p_gym and status = 'active'),
    'visits_today', (select count(*) from public.gym_checkins where gym_id = p_gym and (at at time zone 'Europe/Prague')::date = d),
    'visits_week', (select count(*) from public.gym_checkins where gym_id = p_gym and at > now() - interval '7 days'),
    'last_visits', coalesce((select jsonb_agg(x order by x ->> 'at' desc) from (
        select public._person_mini(p) || jsonb_build_object('at', c.at, 'pass', ps.title) as x
          from public.gym_checkins c join public.profiles p on p.id = c.user_id left join public.gym_passes ps on ps.id = c.pass_id
         where c.gym_id = p_gym and (c.at at time zone 'Europe/Prague')::date = d
         order by c.at desc limit 3) t), '[]'::jsonb),
    'pending', case when mgr then coalesce((select jsonb_agg(public._person_mini(p) order by m.created_at)
                                              from public.gym_members m join public.profiles p on p.id = m.user_id
                                             where m.gym_id = p_gym and m.status = 'pending'), '[]'::jsonb) end,
    'sessions_today', coalesce((select jsonb_agg(public._session_row(me, s) order by s.starts_at)
                                  from public.class_sessions s
                                 where s.gym_id = p_gym and (s.starts_at at time zone 'Europe/Prague')::date = d), '[]'::jsonb),
    -- permanentky, které brzy skončí: časová do 7 dní, vstupová s posledním vstupem (jen aktivní členové)
    'expiring', case when mgr then coalesce((select jsonb_agg(x order by x ->> 'sort') from (
        select public._person_mini(p) || jsonb_build_object('title', ps.title, 'kind', ps.kind, 'valid_until', ps.valid_until,
               'entries_left', ps.entries_left, 'sort', coalesce(ps.valid_until::text, '0')) as x
          from public.gym_passes ps join public.gym_members m on m.gym_id = ps.gym_id and m.user_id = ps.user_id and m.status = 'active'
          join public.profiles p on p.id = ps.user_id
         where ps.gym_id = p_gym and ps.cancelled_at is null
           and ((ps.kind = 'time' and ps.valid_until between d and d + 7) or (ps.kind = 'entries' and ps.entries_left = 1))
         limit 20) t), '[]'::jsonb) end,
    'challenges', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'kind', c.kind, 'ends_on', c.ends_on,
                                                                'participants', (select count(*) from public.gym_challenge_members gm where gm.challenge_id = c.id))
                                             order by c.ends_on)
                              from public.gym_challenges c
                             where c.gym_id = p_gym and c.cancelled_at is null and c.starts_on <= d and c.ends_on >= d), '[]'::jsonb),
    'last_news', (select max(created_at) from public.gym_news where gym_id = p_gym and hidden_at is null),
    'invites', case when mgr then (select count(*) from public.gym_staff_invites where gym_id = p_gym) end,
    'join_code', case when mgr then (select join_code from public.gym_profiles where gym_id = p_gym) end
  );
end $$;

revoke execute on function public.gym_dashboard(uuid) from public, anon;
grant execute on function public.gym_dashboard(uuid) to authenticated;
