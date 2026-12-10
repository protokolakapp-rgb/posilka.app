-- Výkon při větším počtu lidí (doporučení Supabase Performance Advisor), chování se nemění:
-- 1) v pravidlech přístupu (RLS) se přihlášený uživatel zjišťuje jednou na dotaz, ne znovu u každého řádku:
--    auth.uid() → (select auth.uid()); u obchodu i module_on jednou na dotaz
-- 2) indexy na cizí klíče, které žádný index neměly (rychlejší mazání účtu a dotazy podle autora / uživatele)
-- Nová pravidla pište rovnou s (select auth.uid()).

alter policy "activity: own delete" on public.activity_days
  using ((client_id = (select auth.uid())));
alter policy "activity: own insert" on public.activity_days
  with check ((client_id = (select auth.uid())));
alter policy "activity: own update" on public.activity_days
  using ((client_id = (select auth.uid())))
  with check ((client_id = (select auth.uid())));
alter policy "body_measures: create" on public.body_measures
  with check (((created_by = (select auth.uid())) AND can_access_client(client_id)));
alter policy "challenge_clients: read" on public.challenge_clients
  using (((client_id = (select auth.uid())) OR (EXISTS ( SELECT 1
   FROM challenges c
  WHERE ((c.id = challenge_clients.challenge_id) AND (c.trainer_id = (select auth.uid())))))));
alter policy "challenge_participants: read" on public.challenge_participants
  using (((client_id = (select auth.uid())) OR (EXISTS ( SELECT 1
   FROM challenges c
  WHERE ((c.id = challenge_participants.challenge_id) AND (c.trainer_id = (select auth.uid())))))));
alter policy "dm_threads_select" on public.dm_threads
  using ((((select auth.uid()) = user_a) OR ((select auth.uid()) = user_b)));
alter policy "food: create" on public.food_entries
  with check (((created_by = (select auth.uid())) AND can_access_client(client_id)));
alter policy "foods: own" on public.foods
  using ((owner_id = (select auth.uid())))
  with check ((owner_id = (select auth.uid())));
alter policy "measurements: create" on public.measurements
  with check (((created_by = (select auth.uid())) AND can_access_client(client_id)));
alter policy "profiles: create own" on public.profiles
  with check (((id = (select auth.uid())) AND (trainer_id IS NULL)));
alter policy "profiles: read" on public.profiles
  using (((id = (select auth.uid())) OR (trainer_id = (select auth.uid())) OR (id = my_trainer_id())));
alter policy "profiles: update own" on public.profiles
  using ((id = (select auth.uid())))
  with check ((id = (select auth.uid())));
alter policy "quests: read" on public.quests
  using (((client_id = (select auth.uid())) OR is_my_client(client_id)));
alter policy "saved_meals: own" on public.saved_meals
  using ((owner_id = (select auth.uid())))
  with check ((owner_id = (select auth.uid())));
alter policy "sessions: propose" on public.sessions
  with check (((proposed_by = (select auth.uid())) AND (status = 'proposed'::text) AND (((trainer_id = (select auth.uid())) AND is_my_client(client_id)) OR ((client_id = (select auth.uid())) AND (trainer_id = my_trainer_id())))));
alter policy "sessions: read" on public.sessions
  using ((((select auth.uid()) = trainer_id) OR ((select auth.uid()) = client_id)));
alter policy "shop_products: read" on public.shop_products
  using ((active AND (select public.module_on('shop'::text, (select auth.uid())))));
alter policy "requests: read" on public.trainer_requests
  using ((((select auth.uid()) = client_id) OR ((select auth.uid()) = trainer_id)));
alter policy "water: create" on public.water_entries
  with check (((created_by = (select auth.uid())) AND can_access_client(client_id)));
alter policy "workout_templates: own" on public.workout_templates
  using ((owner_id = (select auth.uid())))
  with check ((owner_id = (select auth.uid())));
alter policy "workouts: create" on public.workouts
  with check (((created_by = (select auth.uid())) AND can_access_client(client_id)));

-- ---------- indexy na cizí klíče ----------
create index if not exists achievements_earned_created_by_fk_idx on public.achievements_earned (created_by);
create index if not exists blocks_blocked_id_fk_idx on public.blocks (blocked_id);
create index if not exists body_measures_created_by_fk_idx on public.body_measures (created_by);
create index if not exists challenge_clients_client_id_fk_idx on public.challenge_clients (client_id);
create index if not exists challenge_participants_client_id_fk_idx on public.challenge_participants (client_id);
create index if not exists cosmetics_skill_node_fk_idx on public.cosmetics (skill_node);
create index if not exists cosmetics_owned_key_fk_idx on public.cosmetics_owned (key);
create index if not exists food_entries_created_by_fk_idx on public.food_entries (created_by);
create index if not exists friendships_requester_fk_idx on public.friendships (requester);
create index if not exists group_challenge_members_invited_by_fk_idx on public.group_challenge_members (invited_by);
create index if not exists group_requests_user_id_fk_idx on public.group_requests (user_id);
create index if not exists groups_owner_id_fk_idx on public.groups (owner_id);
create index if not exists measurements_created_by_fk_idx on public.measurements (created_by);
create index if not exists nutrition_goals_updated_by_fk_idx on public.nutrition_goals (updated_by);
create index if not exists partner_ads_author_id_fk_idx on public.partner_ads (author_id);
create index if not exists partner_interest_user_id_fk_idx on public.partner_interest (user_id);
create index if not exists post_comments_author_id_fk_idx on public.post_comments (author_id);
create index if not exists post_reactions_user_id_fk_idx on public.post_reactions (user_id);
create index if not exists profiles_trainer_id_fk_idx on public.profiles (trainer_id);
create index if not exists reports_reporter_id_fk_idx on public.reports (reporter_id);
create index if not exists reports_target_user_fk_idx on public.reports (target_user);
create index if not exists season_members_user_id_fk_idx on public.season_members (user_id);
create index if not exists sessions_cancelled_by_fk_idx on public.sessions (cancelled_by);
create index if not exists sessions_proposed_by_fk_idx on public.sessions (proposed_by);
create index if not exists skills_owned_node_fk_idx on public.skills_owned (node);
create index if not exists team_challenges_created_by_fk_idx on public.team_challenges (created_by);
create index if not exists team_rewards_user_id_fk_idx on public.team_rewards (user_id);
create index if not exists water_entries_created_by_fk_idx on public.water_entries (created_by);
create index if not exists workouts_created_by_fk_idx on public.workouts (created_by);
