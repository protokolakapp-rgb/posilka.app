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
