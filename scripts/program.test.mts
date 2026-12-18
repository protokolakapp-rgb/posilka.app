// Program na víc týdnů (src/lib/program.ts): pořadí dnů, přidávání váhy, neúspěch, lehký týden
import assert from 'node:assert/strict';
import { advance, dayFromGroups, initialState, isDeload, plannedSession, roundKg, weekOf, type Program } from '../src/lib/program.ts';

assert.equal(roundKg(101.3), 101.25);
assert.equal(roundKg(7.3), 7.5);
assert.equal(roundKg(-3), 0);

const days = [
  dayFromGroups('Den A', [{ name: 'Dřep', sets: [{ reps: 5, weight: 100 }, { reps: 5, weight: 100 }, { reps: 5, weight: 100 }] }, { name: 'Shyby', sets: [{ reps: 8, weight: 0 }] }]),
  dayFromGroups('Den B', [{ name: 'Mrtvý tah', sets: [{ reps: 5, weight: 120 }] }]),
];
assert.deepEqual(days[0].exercises[0], { name: 'Dřep', sets: 3, reps: 5, weight: 100 });
let p: Program = { id: 'p', name: 'Síla', days, increment: 2.5, deload_every: 3, deload_pct: 90, state: initialState(days), active: true, created_at: '', updated_at: '' };

// Den A splněný → dřep +2,5, shyby (vlastní váha) beze změny, další je Den B
let s = plannedSession(p);
assert.equal(s.day.name, 'Den A'); assert.equal(s.week, 1); assert.equal(s.deload, false);
let r = advance(p, s.plan, s.deload, { 'dřep': [{ reps: 5, weight: 100 }, { reps: 5, weight: 100 }, { reps: 6, weight: 100 }], shyby: [{ reps: 8, weight: 0 }] }, 't1');
assert.deepEqual(r.changes, [{ name: 'Dřep', from: 100, to: 102.5 }]);
p = { ...p, state: r.state };
assert.equal(plannedSession(p).day.name, 'Den B');

// Den B nesplněný jednou → váha drží; podruhé → −10 %
s = plannedSession(p);
r = advance(p, s.plan, s.deload, { 'mrtvý tah': [{ reps: 3, weight: 120 }] }, 't2');
assert.deepEqual(r.changes, []); p = { ...p, state: r.state };
assert.equal(weekOf(p), 2);
p = { ...p, state: advance(p, plannedSession(p).plan, false, { 'dřep': [{ reps: 5, weight: 102.5 }, { reps: 5, weight: 102.5 }, { reps: 5, weight: 102.5 }] }, 't3').state };
s = plannedSession(p);
assert.equal(s.day.name, 'Den B');
r = advance(p, s.plan, s.deload, { 'mrtvý tah': [{ reps: 4, weight: 120 }] }, 't4');
assert.deepEqual(r.changes, [{ name: 'Mrtvý tah', from: 120, to: 107.5 }]);
p = { ...p, state: r.state };

// 3. týden = lehký (deload_every 3): 90 % a bez změn
assert.equal(weekOf(p), 3); assert.equal(isDeload(p), true);
s = plannedSession(p);
assert.equal(s.deload, true);
assert.equal(s.plan[0].weight, roundKg(105 * 0.9));
r = advance(p, s.plan, s.deload, { 'dřep': [{ reps: 5, weight: 95 }, { reps: 5, weight: 95 }, { reps: 5, weight: 95 }] }, 't5');
assert.deepEqual(r.changes, []);
assert.equal(r.state.weights!['dřep'], 105);
assert.equal(r.state.log![0].deload, true);
assert.equal(r.state.log!.length, 5);
console.log('program: OK');

// graf programu: vývoj váhy a objem po týdnech
import { programVolume, weightHistory, weightedExercises } from '../src/lib/program.ts';
import { weeklyTonnage } from '../src/lib/volume.ts';
const hp = { ...p, created_at: '2026-12-01T10:00:00Z' };
assert.deepEqual(weightedExercises(hp), ['Dřep', 'Mrtvý tah']);
const h = weightHistory(hp, 'Dřep');
assert.equal(h[0].x, '2026-12-01'); assert.equal(h[0].y, 100);
assert.equal(h[h.length - 1].y, 105);
assert.deepEqual(h.map(x => x.y), [100, 102.5, 102.5, 105, 105]);
assert.deepEqual(weightHistory(hp, 'Mrtvý tah').map(x => x.y), [120, 120, 120, 120, 107.5]);
assert.deepEqual(programVolume({ state: r.state }).map(v => v.week), [1, 2, 3]);
assert.equal(programVolume({ state: r.state })[2].vol, 3 * 5 * 95);
const wt = weeklyTonnage([
  { date: '2026-12-14', exercises: [{ name: 'Dřep', sets: 3, reps: 5, weight: 100 }] },
  { date: '2026-12-17', exercises: [{ name: 'Bench', sets: 1, reps: 10, weight: 50 }] },
  { date: '2026-12-02', exercises: [{ name: 'Dřep', sets: 1, reps: 1, weight: 100 }] },
  { date: '2025-01-01', exercises: [{ name: 'Dřep', sets: 1, reps: 1, weight: 100 }] },
], '2026-12-18', 4);
assert.deepEqual(wt, [{ week: '2026-11-23', kg: 0 }, { week: '2026-11-30', kg: 100 }, { week: '2026-12-07', kg: 0 }, { week: '2026-12-14', kg: 2000 }]);
console.log('program graf: OK');
