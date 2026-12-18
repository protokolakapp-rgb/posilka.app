// Kontrola seznamu REPEATABLE v src/lib/supabase.ts: každá funkce existuje v migracích
// a je buď jen čtecí (stable), nebo výslovně v seznamu bezpečných zápisů.
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync('src/lib/supabase.ts', 'utf8');
const set = (name: string) => {
  const block = new RegExp(`const ${name} = new Set\\(\\[([\\s\\S]*?)\\]\\);`).exec(src);
  assert.ok(block, `${name} nenalezen`);
  return [...block[1].matchAll(/'([a-z0-9_]+)'/g)].map(m => m[1]);
};
const reads = set('READS'), safeWrites = set('SAFE_WRITES'), quiet = set('QUIET');
const names = [...reads, ...safeWrites];
for (const n of safeWrites) assert.ok(!reads.includes(n), `${n} je v READS i SAFE_WRITES`);
// tichý zápis (bez nového načtení obrazovek) musí být mimo READS
for (const n of quiet) assert.ok(!reads.includes(n), `${n} je v READS i QUIET`);
const IDEMPOTENT = new Set(['dm_open', 'dm_read', 'mark_achievements_seen', 'refresh_achievements', 'register_push_token',
  'unregister_push_token', 'my_quests', 'social_join', 'update_social_profile', 'set_nutrition_goals', 'set_body_profile',
  'save_body_measures', 'set_home_gym', 'set_title', 'set_ranking', 'set_avatar_look', 'workout_comments_seen',
  // čtou a cestou dopočítají stav výzvy/sezóny (dokončení je hlídané „completed_at is null“)
  'group_challenge', 'group_challenges_list', 'seasons_list', 'team_get', 'team_list']);

const dir = 'supabase/migrations';
const sql = readdirSync(dir).filter(f => f.endsWith('.sql')).sort().map(f => readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
const bad: string[] = [];
for (const n of names) {
  const defs = [...sql.matchAll(new RegExp(`create (?:or replace )?function public\\.${n}\\([^]*?\\$\\$`, 'gi'))];
  assert.ok(defs.length, `funkce ${n} v migracích není`);
  const last = defs[defs.length - 1][0];
  if (!IDEMPOTENT.has(n) && !/\bstable\b/i.test(last)) bad.push(n);
}
assert.deepEqual(bad, [], 'tyhle funkce nejsou stable – opravdu jen čtou?');
assert.ok(!names.includes('dm_send'), 'dm_send se nesmí opakovat');
console.log(`repeatable: ${reads.length} čtení + ${safeWrites.length} bezpečných zápisů OK`);
