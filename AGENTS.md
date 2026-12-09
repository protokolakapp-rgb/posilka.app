This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Posilka – project notes

- UI text: Czech is the source language and the translation key. Every user-facing string goes through `tx('Český text', { param })` from `src/lib/i18n.ts` (plural forms: `tn(n, 'den|dny|dní')`), and needs an entry `[en, uk, ru]` in `src/lib/i18nDict.ts` – run `node scripts/i18n-check.cjs`. Call `tx()` only at render time (module-level constants use getters, see `ACHIEVEMENTS`). Dates/numbers via `src/lib/format.ts` (`fmtDate`, `fmtNum`), units via `u('kg')`. Database error messages stay Czech and are translated by `trError()` (exact match or `PATTERNS`); push texts are built per recipient language in SQL (`_l()`, `_pf()`, `profiles.lang`). Two Czech texts that are the same word with different meanings get a context suffix `@word` at the very end (`tx('Série@cvik')`); `@` anywhere else (e.g. `@{nick}`) is plain text.
- Backend is Supabase. The schema, RLS policies and RPC functions live in `supabase/migrations/` (deployed on push to main by the Supabase GitHub integration or by `.github/workflows/supabase-db.yml` (`supabase db push`) – never edit an applied migration, add a new timestamped file instead). Changing session status, joining a trainer and editing a client's plan go through RPC functions, not direct updates.
- Data access helpers are in `src/lib/data.ts`; screens load data with `useLoad()` (refetches on focus).
- `prototype/` is the old v0.1 web prototype (plain HTML/JS) kept for reference – do not mix it into the Expo app.
- Expo servers are not reachable from Claude's environment: use `EXPO_OFFLINE=1 npx expo install …`; verify bundling with `EXPO_OFFLINE=1 npx expo export --platform android`. EAS Build (`mobile-build.yml`, manual) and EAS Update (`mobile-update.yml`, on push to main) run in GitHub Actions – same setup as protokolak.app.
- Nutrition: `src/lib/nutrition.ts` talks to Open Food Facts directly from the app (search.openfoodfacts.org + world.openfoodfacts.org, custom User-Agent, debounced). These hosts are blocked in Claude's environment – browser tests mock them.
- Modules: `trainers`, `gamification`, `social` can be switched off app-wide (`app_modules` table) and per user (`profiles.modules_off`, not for trainers). In the app use `useModules().on.<module>` (`src/lib/modules.tsx`) to hide a module's UI; in SQL use `module_on(key, user)`. New features belong to a module and must disappear cleanly when it is off.
- Community (module `social`): profile, friends, blocking and reports go only through RPCs in `supabase/migrations/20261208150000_friends.sql` (`person_profile` applies per-item privacy `profiles.privacy`); app helpers in `src/lib/social.ts`. Tables `friendships`, `blocks`, `reports` are not readable from the app. Feed (posts, reactions, comments, moderation) is in `20261208190000_feed.sql` + `src/lib/feed.ts` / `src/components/Feed.tsx`: nothing is ever published automatically (the app only suggests a draft); moderators are rows in `app_admins` and resolve reports in the Admin tab; `profiles.banned_at` removes someone from the community. Photos (`src/lib/media.ts`, `src/components/Media.tsx`): picked with expo-image-picker, re-encoded with expo-image-manipulator (strips EXIF), uploaded to the private Storage bucket `media` as `<uid>/posts|avatar/<uuid>.jpg`, read via signed URLs; who may read is the `media_select` policy (`20261208210000_media.sql`). The local SQL test DB needs `storage_mock.sql`. Adding native libraries changes the runtime fingerprint: OTA updates then reach only the new APK.
- Messages (`20261209130000_messages.sql`, `src/lib/messages.tsx`, `src/components/Messages.tsx`, screens `messages.tsx`, `chat/[id].tsx`): 1:1 DMs only between friends (`_dm_block_reason`), all reads/writes via `dm_*` RPCs (`dm_messages` is not readable). Live updates: the app subscribes via Supabase Realtime to `dm_threads` rows (ids and timestamps only, RLS = participant) and refetches; fallback polling every 20 s. `MessagesProvider` holds the unread count (Komunita tab badge) and `useDmEvents()`; `src/lib/activeChat.ts` mutes the push banner for the open conversation. Push kind `messages` (module social); message text is never stored in `push_log`. Reported messages: `report_content('message', …)`, moderator sees `mod_message_context` (≤ 10 previous messages). e2e mocks the Realtime websocket (`route_web_socket`).
- Body measures and timeline (`20261209150000_body_timeline.sql`, `src/lib/body.ts`, `ProgressView` tab Míry, screen `timeline.tsx`): `body_measures` (one row per user and day, RLS like `measurements`), saved via `save_body_measures(date, jsonb)` (upsert). `my_timeline(before_day, before_at, before_key, limit)` unions workouts (`_workout_summary`), weigh-ins, measures, badges and level-ups (from `xp_events`), cursor = last row's (day, at, kind:ref). `Field` passes its `label` as `accessibilityLabel` (e2e can use `get_by_label`).
- Saved meals (`20261209170000_saved_meals.sql`, `src/lib/meals.ts`, `src/components/SavedMeals.tsx`, screen `meal/[id].tsx`): `saved_meals` (owner-only RLS, `items` jsonb with nutrients for the given grams, `servings`), added to the diary as ONE `food_entries` row scaled by portions/servings (`addSavedMeal`). Food search/scan/custom/portion UI is the shared `src/components/FoodPicker.tsx` (used by `food-add.tsx` and the meal editor). `NutritionDay` offers „Stejně jako den předtím“ for an empty meal (copies the previous day's entries) and „Uložit jako jídlo“ for a filled one. Recipe posts (`20261209190000_recipe_posts.sql`): `create_post(…, p_meal)` with kind `recipe` stores a snapshot of the saved meal in `posts.ref` (`_recipe_ref`, per-serving kcal/macros); `save_recipe(post)` copies it into the viewer's `saved_meals`; feed card `RecipeBox` in `Feed.tsx`.
- Avatar and iron (`20261209210000_avatar.sql`, `src/lib/avatar.ts`, `src/components/Avatar.tsx` (react-native-svg, viewBox 100), `AvatarStrip.tsx`, screen `avatar.tsx`): iron = floor(total XP / 10) − sum of `cosmetics_owned.price` (`_wallet`), never real money. Catalog `cosmetics` (key, slot, price, min_level) is seeded in the migration – a new item needs a row there AND a drawing + name in the app. `buy_cosmetic` (advisory lock), `set_avatar_look` (all parts free+unlocked or owned), `avatar_looks(ids)` (community, not blocked). `PersonAvatar` takes `id` and shows the look when there is no photo (batched loader `useLook`).
- Groups (`20261209230000_groups.sql`, `src/lib/groups.ts`, `src/components/Groups.tsx`, screens `group/[id].tsx`, `group-edit.tsx`): `groups` + `group_members` (owner/admin/member) + `group_requests`, all via RPCs. Public = listed and join instantly; private = not listed, `group_join_code` creates a request that an owner/admin answers (`group_request_answer`). Group posts are `posts.group_id` with visibility `group`, excluded from `feed()`/`user_posts()`, visible via `_group_visible`; `create_post(…, p_meal, p_group)`. `group_ranking` reuses `_rank_value`. Leaving owner → trigger `_group_fix_owner` hands over or deletes the empty group. Team challenges (`20261210090000_team_challenges.sql`, `src/lib/teams.ts`, `src/components/Teams.tsx`, screens `team/[id].tsx`, `team-new.tsx`): kind `goal` (sum of all members vs target) or `battle` (group A challenges B, B's admin accepts; average per member decides), metrics via `_metric_value`, `_team_score`; created only by group admins, max 3 running per group. Partner ads (`20261210110000_partners.sql`, `src/lib/partners.ts`, `src/components/Partners.tsx`, screen `partner-new.tsx`, group tab Parťák): `partner_ads` (city/district only, never an address; 30 days; max 3 open per author) + `partner_interest`; `partner_interest_toggle` pushes the author, only the author sees `partner_interested`; contact continues via friendship + DMs.
- Skill tree (`20261210130000_skill_tree.sql`, `src/lib/skills.ts` (BRANCHES, NODES mirror of `skill_nodes`), `src/components/Skills.tsx` (SkillStrip, PersonSkills), screen `skills.tsx`; module gamification): points = floor(XP / 200) − sum of node costs (`_skill_points`), nodes unlock in order via `skill_unlock` (tier 5 also needs `_skill_gate`), `skill_reset` once per 30 days strips tree items/titles from the look. Tree cosmetics have `cosmetics.skill_node` (not buyable; `set_avatar_look` checks `skills_owned`), tree titles come from `skill_nodes.reward = 'title:<key>'` in `_titles_for`.
- Admin mode (`20261209110000_admin.sql`, `src/lib/admin.tsx`, `src/components/Admin.tsx`, tab `(tabs)/admin.tsx`, `admin-season.tsx`): `app_admins.level` is `owner` or `admin`; `my_admin()` returns the level. Admins see stats, users, reports and seasons; only the owner sees e-mails, appoints admins, bans admins and toggles modules (`admin_set_module`). The Admin tab appears only when the user switches Settings → Režim to Admin (stored locally as `adminMode`). The owner is set by hand in Supabase SQL, never in a migration (the repo is public).
- Competitions (`20261208230000_competitions.sql`, `src/lib/competitions.ts`, `src/components/Competitions.tsx`): friend challenges are `group_challenges` (separate from trainer `challenges`), metric values via `_metric_value()`; XP +50 only for challenges ≥ 7 days with ≥ 2 participants (anti-farming, in `xp_events`); leaderboard `ranking()` respects `profiles.ranking` (off / friends / public).
- Seasons (`20261209090000_seasons.sql`, `src/lib/seasons.ts`, `src/components/Seasons.tsx`): `seasons` (title/description as jsonb per language) + `season_goals` + `season_members`; completing all goals inserts the special badge `season` (label = Czech season title, translated in the app) and +100 XP in `xp_events`; `ranking(…, 'season', …)` ranks only participants. New season = new rows, no app release.
- Keep `FEATURES.md` up to date (implemented + planned) with every change.
