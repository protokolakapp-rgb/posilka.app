// Testy „Podle mých maker“ (src/lib/foodFit.ts): node --experimental-strip-types scripts/foodFit.test.mts
import assert from 'node:assert/strict';
import { fitFood, rankFoods, remaining } from '../src/lib/foodFit.ts';

const goals = { kcal: 2200, protein: 150, carbs: 250, fat: 70, fiber: 30, sugars_max: 50 };
const eaten = { kcal: 1800, protein: 80, carbs: 200, sugars: 30, fat: 65, fiber: 10 };
const n = (kcal: number, protein: number | null, carbs: number | null, fat: number | null, sugars: number | null = null, fiber: number | null = null) =>
  ({ kcal, protein, carbs, fat, sugars, fiber });

// bez cílů nic neradí
assert.equal(remaining(null, eaten), null);
assert.equal(remaining({ kcal: null as any, protein: null, carbs: null, fat: null, fiber: null, sugars_max: null }, eaten), null);

const rem = remaining(goals, eaten)!;
assert.equal(rem.left.kcal, 400);
assert.equal(rem.left.protein, 70);
assert.equal(rem.left.fat, 5);
assert.ok(Math.abs(rem.room.kcal! - 620) < 1e-9); // 2200 * 1,1 − 1800
assert.ok(Math.abs(rem.room.fat! - 12) < 1e-9);   // 70 * 1,1 − 65

// tvaroh: hodně bílkovin, málo tuku → vejde se a doplní bílkoviny
const tvaroh = fitFood(n(70, 12, 4, 0.5), 250, rem);
assert.equal(tvaroh.fits, true);
assert.equal(tvaroh.hidden, false);
assert.equal(tvaroh.fills[0].key, 'protein');
assert.equal(tvaroh.fills[0].g, 30);

// arašídové máslo 100 g: 50 g tuku → přes tuky i kalorie; do tuků se vejde jen 24 g < 30 g → schované
const peanut = fitFood(n(600, 25, 15, 50), null, rem);
assert.equal(peanut.fits, false);
assert.deepEqual(peanut.over.sort(), ['fat']);
assert.equal(peanut.hidden, true);

// čokoláda 100 g: cukry 50 g, limit zbývá 20 g → vejde se jen 40 g (není schovaná, ale jde níž)
const choco = fitFood(n(530, 7, 55, 10, 50), null, rem);
assert.equal(choco.fits, false);
assert.ok(choco.over.includes('sugars'));
assert.equal(choco.hidden, false);
assert.equal(choco.maxGrams, 40);

// chybějící hodnoty: neví se tuky → nepočítá se jako překročení
const unknown = fitFood(n(100, null, null, null), 100, rem);
assert.equal(unknown.fits, true);
assert.equal(unknown.fills.length, 0);

// řazení: tvaroh nahoře, máslo schované, čokoláda až za tím, co se vejde
const items = [
  { name: 'čokoláda', per100: n(530, 7, 55, 10, 50), serving_g: null },
  { name: 'máslo', per100: n(600, 25, 15, 50), serving_g: null },
  { name: 'rohlík', per100: n(280, 9, 55, 2, 3, 2), serving_g: 43 },
  { name: 'tvaroh', per100: n(70, 12, 4, 0.5), serving_g: 250 },
];
const r = rankFoods(items, rem)!;
assert.deepEqual(r.shown.map(x => x.item.name), ['tvaroh', 'rohlík', 'čokoláda']);
assert.deepEqual(r.hidden.map(x => x.item.name), ['máslo']);
assert.equal(rankFoods(items, null), null);

// kalorie už překročené: všechno s kaloriemi je přes, voda (0 kcal) projde
const full = remaining(goals, { ...eaten, kcal: 2500 })!;
assert.equal(fitFood(n(70, 12, 4, 0.5), 250, full).hidden, true);
assert.equal(fitFood(n(0, 0, 0, 0), 250, full).fits, true);

console.log('foodFit: OK');

// ---------- barvy ----------
import { foodColor, neededColor } from '../src/lib/foodFit.ts';
assert.equal(foodColor(n(130, 18, 4, 4.5)), 'protein');      // tvaroh: 72 / (72+16+40,5) = 56 %
assert.equal(foodColor(n(370, 13, 60, 7)), 'carbs');         // vločky
assert.equal(foodColor(n(600, 25, 15, 50)), 'fat');          // arašídové máslo
assert.equal(foodColor(n(350, 25, 1, 28)), 'fat');           // sýr: víc kalorií z tuku
assert.equal(foodColor(n(250, 10, 30, 10)), 'mixed');        // nic přes polovinu
assert.equal(foodColor(n(15, 0.7, 3, 0.1)), 'light');        // okurka
assert.equal(foodColor(n(143, null, null, null)), null);     // bez maker
// nejvíc chybí bílkoviny (127 ze 150), sacharidy 50 z 250 = 20 %
assert.deepEqual(neededColor(rem), { color: 'protein', g: 70 });
assert.equal(neededColor(remaining({ ...goals, protein: 80, carbs: 200 }, eaten)), null); // nic nechybí aspoň z 20 %
assert.equal(neededColor(null), null);
console.log('foodColor: OK');
