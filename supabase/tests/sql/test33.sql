\set QUIET 1
reset role;
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('b2222222-2222-2222-2222-222222222222'), ('c3333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into profiles (id, role, name, nick, social_ok_at, avatar_look) values
  ('a1111111-1111-1111-1111-111111111111','client','Anna','anna', now(), '{"skin":"skin_2","hair":"hair_short","top":"top_tee","bg":"bg_plain"}'),
  ('b2222222-2222-2222-2222-222222222222','client','Bob','bob', now(), '{"skin":"skin_4","hair":"hair_buzz","top":"top_tee","bg":"bg_plain"}'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cyril', now(), null) on conflict do nothing;
\echo -- nový: stupeň 1, forma normál
select _avatar_body('a1111111-1111-1111-1111-111111111111') as fresh;
\echo -- 16 tréninků dávno → stupeň 2, po pauze; Bob 3 tréninky × 5 t za týden → stupeň 2 podle tun? (15 t), forma normál
insert into workouts (client_id, created_by, date, title, exercises)
  select 'a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - 30 - g, 'T', '[{"name":"Dřep","sets":3,"reps":10,"weight":20}]' from generate_series(1, 16) g;
insert into workouts (client_id, created_by, date, title, exercises)
  select 'b2222222-2222-2222-2222-222222222222','b2222222-2222-2222-2222-222222222222', current_date - g, 'T', '[{"name":"Mrtvý tah","sets":5,"reps":10,"weight":100}]' from generate_series(0, 2) g;
select _avatar_body('a1111111-1111-1111-1111-111111111111') ->> 'stage' a_stage, _avatar_body('a1111111-1111-1111-1111-111111111111') ->> 'form' a_form,
       _avatar_body('b2222222-2222-2222-2222-222222222222') ->> 'stage' b_stage, _avatar_body('b2222222-2222-2222-2222-222222222222') ->> 'form' b_form;
\echo -- 5 tréninků za 14 dní → plná forma
insert into workouts (client_id, created_by, date, title, exercises)
  select 'a1111111-1111-1111-1111-111111111111','a1111111-1111-1111-1111-111111111111', current_date - g, 'T', '[{"name":"Dřep","sets":3,"reps":5,"weight":60}]' from generate_series(0, 4) g;
select _avatar_body('a1111111-1111-1111-1111-111111111111') ->> 'form' as a_form_now;
\echo -- Bob vidí Annu se stupněm; když Anna skryje úroveň, stupeň je null
set role authenticated;
select set_config('request.jwt.claim.sub','b2222222-2222-2222-2222-222222222222',false) \g /dev/null
select id, stage, form from avatar_looks(array['a1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222','c3333333-3333-3333-3333-333333333333']::uuid[]) order by 1;
reset role;
update profiles set privacy = coalesce(privacy, '{}'::jsonb) || '{"level":"me"}' where id = 'a1111111-1111-1111-1111-111111111111';
set role authenticated;
select stage is null as hidden, form is null as hidden_form from avatar_looks(array['a1111111-1111-1111-1111-111111111111']::uuid[]);
select (my_wallet()) -> 'body' ->> 'stage' as my_stage;
select _avatar_body('a1111111-1111-1111-1111-111111111111');
reset role; set role anon;
select * from avatar_looks(array['a1111111-1111-1111-1111-111111111111']::uuid[]);
reset role;
