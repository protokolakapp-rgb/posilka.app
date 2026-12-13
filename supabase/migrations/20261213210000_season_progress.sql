-- Audit UI U12 (13. 12. 2026): průběh cílů sezóny i před přihlášením.
-- Cíle se počítají od začátku sezóny bez ohledu na to, kdy se člověk přidal (_metric_value od starts_on),
-- takže karta může už v pozvánce ukázat „12 / 30 tréninků“ – přidat se pak dává větší smysl.

create or replace function public.seasons_list()
returns setof jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  L text;
  s public.seasons;
  member public.season_members;
begin
  if me is null then raise exception 'Nejsi přihlášený/á.'; end if;
  if not public.module_on('gamification', me) then return; end if;
  select coalesce(lang, 'cs') into L from public.profiles where id = me;
  for s in select * from public.seasons
            where ends_on >= public._today() - 7 and starts_on <= public._today() + 14
            order by starts_on
  loop
    perform public._refresh_season(me, s.id);
    select * into member from public.season_members where season_id = s.id and user_id = me;
    return next jsonb_build_object(
      'id', s.id, 'key', s.key, 'title', public._loc(s.title, L), 'description', public._loc(s.description, L),
      'icon', s.icon, 'starts_on', s.starts_on, 'ends_on', s.ends_on,
      'joined', member.user_id is not null, 'completed_at', member.completed_at,
      'members', (select count(*) from public.season_members m where m.season_id = s.id),
      'finished', (select count(*) from public.season_members m where m.season_id = s.id and m.completed_at is not null),
      'goals', (select coalesce(jsonb_agg(jsonb_build_object(
                   'metric', g.metric, 'target', g.target,
                   'value', case when s.starts_on <= public._today()
                                 then public._metric_value(me, g.metric, s.starts_on, s.ends_on) end) order by g.pos), '[]'::jsonb)
                  from public.season_goals g where g.season_id = s.id));
  end loop;
end $$;
