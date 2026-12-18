\set QUIET 1
-- Trenéři: kdo potřebuje pozornost (odpověď, dlouho necvičí, jídlo, stagnace, rekord) a komentáře k tréninkům (jen klient + jeho trenér)
reset role;
update app_modules set enabled = true where key = 'trainers';
insert into auth.users (id) values ('a1111111-1111-1111-1111-111111111111'), ('c3333333-3333-3333-3333-333333333333'),
  ('d4444444-4444-4444-4444-444444444444'), ('e5555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into profiles (id, role, name, lang) values
  ('a1111111-1111-1111-1111-111111111111','client','Trenér Adam','cs'),
  ('c3333333-3333-3333-3333-333333333333','client','Cyril','cs'),
  ('d4444444-4444-4444-4444-444444444444','client','Dana','cs'),
  ('e5555555-5555-5555-5555-555555555555','client','Cizí Eva','cs') on conflict do nothing;
update profiles set trainer_at = now() where id = 'a1111111-1111-1111-1111-111111111111';
update profiles set trainer_id = 'a1111111-1111-1111-1111-111111111111', created_at = now() - interval '60 days'
 where id in ('c3333333-3333-3333-3333-333333333333', 'd4444444-4444-4444-4444-444444444444');
insert into push_tokens (token, user_id) values ('tA', 'a1111111-1111-1111-1111-111111111111'), ('tC', 'c3333333-3333-3333-3333-333333333333');

set role authenticated;
-- Cyril: dřep 100 kg pořád dokola (stagnace), bench 60 → 65 před 2 dny (rekord), jídlo zapisoval, poslední 3 dny ne
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
insert into workouts (client_id, date, title, exercises)
select auth.uid(), _today() - n, 'Nohy', '[{"name":"Dřep","sets":5,"reps":5,"weight":100}]' from unnest(array[40, 30, 25, 20, 15, 10]) n;
insert into workouts (client_id, date, title, exercises) values
  (auth.uid(), _today() - 20, 'Hrudník', '[{"name":"Bench","sets":3,"reps":5,"weight":60}]'),
  (auth.uid(), _today() - 2, 'Hrudník', '[{"name":"bench","sets":3,"reps":5,"weight":65}]');
insert into food_entries (client_id, date, meal, name, grams, kcal) select auth.uid(), _today() - n, 'obed', 'Rýže', 200, 500 from unnest(array[10, 9, 8, 7]) n;
select id as w_cyril from workouts where client_id = auth.uid() and date = _today() - 2 \gset
-- Dana: naposledy před 10 dny
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
insert into workouts (client_id, date, title, exercises) values (auth.uid(), _today() - 10, 'Záda', '[{"name":"Přítahy","sets":3,"reps":8,"weight":50}]');

\echo -- trenér: Dana necvičí 10 dní; Cyril přestal zapisovat jídlo, stagnace dřepu, rekord v benchi
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select x -> 'client' ->> 'name' as client, (select string_agg(i ->> 'kind' || coalesce(':' || (i ->> 'days'), '') || coalesce(':' || (i ->> 'exercise') || ' ' || (i ->> 'kg'), ''), ', ')
         from jsonb_array_elements(x -> 'items') i) as items
  from jsonb_array_elements(trainer_attention()) x;

\echo -- komentář trenéra: Cyril dostane upozornění, má nepřečtený komentář
select workout_comment_add(:'w_cyril', 'Pěkně! Příště zkus 67,5.') is not null as added;
reset role;
select title, body from push_log where kind = 'coach' and user_id = 'c3333333-3333-3333-3333-333333333333';
set role authenticated;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select jsonb_array_length(my_coach_unseen()) as unseen, my_coach_unseen() -> 0 ->> 'n' as n;
select c ->> 'can' as can, c -> 'trainer' ->> 'name' as trainer, c -> 'items' -> 0 ->> 'body' as body, c -> 'items' -> 0 ->> 'mine' as mine
  from workout_comments(:'w_cyril') c;
select workout_comments_seen(:'w_cyril') \g /dev/null
select jsonb_array_length(my_coach_unseen()) as unseen_after;
\echo -- Cyril odpoví: trenér to vidí jako první řádek „reply“
select workout_comment_add(:'w_cyril', 'Díky, zkusím!') is not null as replied;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select x -> 'client' ->> 'name' as first_client, x -> 'items' -> 0 ->> 'kind' as first_kind from jsonb_array_elements(trainer_attention()) x limit 1;
select workout_comments_seen(:'w_cyril') \g /dev/null
select count(*) as replies_left from jsonb_array_elements(trainer_attention()) x, jsonb_array_elements(x -> 'items') i where i ->> 'kind' = 'reply';

\echo -- cizí člověk vlákno nevidí a nekomentuje (chyba), Dana (jiný klient) taky ne (chyba); cizí komentář smazat nejde (chyba)
select set_config('request.jwt.claim.sub','e5555555-5555-5555-5555-555555555555',false) \g /dev/null
select c ->> 'can' as can, jsonb_array_length(c -> 'items') as items from workout_comments(:'w_cyril') c;
select workout_comment_add(:'w_cyril', 'Ahoj');
select jsonb_array_length(trainer_attention()) as not_trainer;
select set_config('request.jwt.claim.sub','d4444444-4444-4444-4444-444444444444',false) \g /dev/null
select workout_comment_add(:'w_cyril', 'Ahoj');
select workout_comment_delete((select (c -> 'items' -> 0 ->> 'id')::uuid from workout_comments(:'w_cyril') c));
\echo -- trenér smaže svůj komentář
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select workout_comment_delete((select (i ->> 'id')::uuid from workout_comments(:'w_cyril') c, jsonb_array_elements(c -> 'items') i where (i ->> 'mine')::boolean));
select jsonb_array_length(c -> 'items') as left_ from workout_comments(:'w_cyril') c;
\echo -- nový trenér nevidí, co klient psal předchozímu trenérovi
reset role;
update profiles set trainer_since = now() + interval '1 second' where id = 'c3333333-3333-3333-3333-333333333333';
set role authenticated;
select set_config('request.jwt.claim.sub','a1111111-1111-1111-1111-111111111111',false) \g /dev/null
select jsonb_array_length(c -> 'items') as visible_to_new from workout_comments(:'w_cyril') c;
select set_config('request.jwt.claim.sub','c3333333-3333-3333-3333-333333333333',false) \g /dev/null
select jsonb_array_length(c -> 'items') as client_keeps from workout_comments(:'w_cyril') c;
\echo -- vypnutý modul Trenéři: nic (komentovat nejde – chyba)
reset role;
update app_modules set enabled = false where key = 'trainers';
set role authenticated;
select jsonb_array_length(trainer_attention()) as off;
select workout_comment_add(:'w_cyril', 'X');
reset role;
\echo -- anonym nic (chyba)
set role anon;
select trainer_attention();
reset role;
