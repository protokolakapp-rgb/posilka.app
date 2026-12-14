\set QUIET 1
\pset tuples_only on
with cache as (select user_id, day, xp from public.xp_daily),
raw as (select p.id as user_id, e.day, sum(e.xp)::int as xp from public.profiles p cross join lateral public._xp_events_raw(p.id) e
        where e.day is not null group by 1, 2 having sum(e.xp) <> 0)
select 'XPDIFF ' || count(*) from ((select * from cache except select * from raw) union all (select * from raw except select * from cache)) d;
