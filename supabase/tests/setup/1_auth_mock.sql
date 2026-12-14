create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
insert into auth.users values
 ('11111111-1111-1111-1111-111111111111'), -- trenér T
 ('22222222-2222-2222-2222-222222222222'), -- klient A (u T)
 ('33333333-3333-3333-3333-333333333333'), -- klient B (bez trenéra)
 ('44444444-4444-4444-4444-444444444444'); -- trenér U (cizí)
