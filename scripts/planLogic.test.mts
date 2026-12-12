// Testy jídelníčku (src/lib/planLogic.ts): node --experimental-strip-types scripts/planLogic.test.mts
import assert from 'node:assert/strict';
import { remaining } from '../src/lib/foodFit.ts';
import { addDays, aggregateShopping, mealForHour, mealSized, portionOptions, suggestFill, weekStart, worthFilling } from '../src/lib/planLogic.ts';

const n = (kcal: number, protein: number, carbs: number, fat: number) => ({ kcal, protein, carbs, fat, sugars: 0, fiber: 0 });
const goals = { kcal: 2200, protein: 150, carbs: 250, fat: 70, fiber: null, sugars_max: null };

// porce
assert.deepEqual(portionOptions(250), [125, 250, 375]);
assert.deepEqual(portionOptions(null), [50, 100, 150, 200, 250]);
assert.deepEqual(portionOptions(300), [150, 300]); // 450 g už ne

const cands = [
  { key: 'tvaroh', name: 'Tvaroh', per100: n(130, 18, 4, 4.5), options: portionOptions(250), src: 1 },
  { key: 'ryze', name: 'Rýže', per100: n(350, 7, 78, 1), options: portionOptions(null), src: 2 },
  { key: 'maslo', name: 'Arašídové máslo', per100: n(600, 25, 15, 50), options: portionOptions(30), src: 3 },
  { key: 'cokolada', name: 'Čokoláda', per100: n(530, 7, 55, 30), options: portionOptions(null), src: 4 },
];

// zbývá 700 kcal, chybí 60 g bílkovin a 90 g sacharidů, tuků skoro nic → tvaroh + rýže, žádné máslo ani čokoláda
const rem = remaining(goals, { kcal: 1500, protein: 90, carbs: 160, sugars: 0, fat: 65, fiber: 0 })!;
assert.ok(worthFilling(rem));
const s = suggestFill(cands, rem);
assert.ok(s.length >= 1);
const first = s[0].picks.map(p => p.cand.key).sort();
assert.deepEqual(first, ['ryze', 'tvaroh'], JSON.stringify(s[0].picks.map(p => [p.cand.key, p.grams])));
assert.ok(s[0].total.kcal <= 700 * 1.25, String(s[0].total.kcal));
assert.ok(s[0].total.protein >= 40, String(s[0].total.protein));
assert.ok(!s.some(x => x.picks.some(p => p.cand.key === 'maslo' && p.grams > 30)), 'máslo by přešvihlo tuky');
// návrhy jsou různé
assert.equal(new Set(s.map(x => x.picks.map(p => p.cand.key).sort().join())).size, s.length);

// prázdný den: návrh jen na jeden chod (≈ 40 % kalorií), ne 1800 kcal naráz a ne 2× tolik bílkovin
const empty = remaining(goals, { kcal: 0, protein: 0, carbs: 0, sugars: 0, fat: 0, fiber: 0 })!;
assert.ok(mealSized(empty) && !mealSized(rem));
const e = suggestFill(cands, empty);
assert.ok(e.length >= 1);
for (const x of e) assert.ok(x.total.kcal <= 2200 * 0.4 * 1.3 && x.total.protein <= 150 * 0.6, JSON.stringify([x.total, x.picks.map(p => [p.cand.key, p.grams])]));

// den skoro splněný → nic nenavrhuje
const full = remaining(goals, { kcal: 2150, protein: 145, carbs: 245, sugars: 0, fat: 68, fiber: 0 })!;
assert.equal(worthFilling(full), false);
assert.deepEqual(suggestFill(cands, full), []);
assert.deepEqual(suggestFill(cands, null), []);

// chod podle hodiny
assert.equal(mealForHour(7), 'snidane'); assert.equal(mealForHour(12), 'obed');
assert.equal(mealForHour(15), 'svacina'); assert.equal(mealForHour(20), 'vecere');

// nákupní seznam: sečíst podle názvu (velikost písmen, mezery), uses = počet položek plánu
const shop = aggregateShopping([
  { id: 'a', ingredients: [{ name: 'Rýže', grams: 100 }, { name: 'Kuřecí prsa', grams: 150 }] },
  { id: 'b', ingredients: [{ name: ' rýže ', grams: 80 }, { name: 'Rýže', grams: 20 }] },
  { id: 'c', ingredients: [{ name: 'Brokolice', grams: 200 }, { name: '', grams: 10 }, { name: 'Sůl', grams: 0 }] },
]);
assert.deepEqual(shop, [
  { key: 'brokolice', name: 'Brokolice', grams: 200, uses: 1 },
  { key: 'kuřecí prsa', name: 'Kuřecí prsa', grams: 150, uses: 1 },
  { key: 'rýže', name: 'Rýže', grams: 200, uses: 2 },
]);

// týden
assert.equal(weekStart('2026-12-12'), '2026-12-07'); // sobota → pondělí
assert.equal(weekStart('2026-12-07'), '2026-12-07');
assert.equal(weekStart('2026-12-13'), '2026-12-07'); // neděle
assert.equal(addDays('2026-12-28', 7), '2027-01-04');
console.log('planLogic: OK');
