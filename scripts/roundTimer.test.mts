// Testy kolového časovače (src/lib/roundTimer.ts): node --experimental-strip-types scripts/roundTimer.test.mts
import assert from 'node:assert/strict';
import { mmss, phases, phaseStart, roundsDone, stateAt, totalSec, trainedMinutes } from '../src/lib/roundTimer.ts';

const box = { rounds: 3, roundSec: 180, restSec: 60, prepSec: 10 };
// příprava, 3 kola, 2 pauzy (po posledním kole žádná)
assert.deepEqual(phases(box).map(p => `${p.kind}${p.round}`), ['prep0', 'round1', 'rest1', 'round2', 'rest2', 'round3']);
assert.equal(totalSec(box), 10 + 3 * 180 + 2 * 60);
assert.deepEqual(stateAt(box, 0), { kind: 'prep', round: 0, left: 10, phaseIndex: 0, phaseSec: 10, elapsedTotal: 0 });
assert.equal(stateAt(box, 9.5).left, 1);
const r1 = stateAt(box, 10);
assert.equal(r1.kind, 'round'); assert.equal(r1.round, 1); assert.equal(r1.left, 180);
assert.equal(stateAt(box, 10 + 180).kind, 'rest');
assert.equal(stateAt(box, 10 + 180 + 59).left, 1);
const r2 = stateAt(box, 10 + 240);
assert.equal(r2.kind, 'round'); assert.equal(r2.round, 2);
assert.equal(stateAt(box, totalSec(box)).kind, 'done');
assert.equal(stateAt(box, 99999).kind, 'done');
// přeskočit = skok na začátek další fáze
assert.equal(phaseStart(box, 2), 190);
assert.equal(stateAt(box, phaseStart(box, 3)).round, 2);
// kola a minuty do zápisu
assert.equal(roundsDone(box, 10 + 100), 0);
assert.equal(roundsDone(box, 10 + 200), 1);
assert.equal(roundsDone(box, totalSec(box)), 3);
assert.equal(trainedMinutes(box, totalSec(box)), 11);   // 660 s bez přípravy
assert.equal(trainedMinutes(box, 5), 1);
// bez přípravy a bez pauz (tabata má pauzu 10 s)
assert.deepEqual(phases({ rounds: 2, roundSec: 20, restSec: 0, prepSec: 0 }).map(p => p.kind), ['round', 'round']);
assert.equal(mmss(185), '3:05'); assert.equal(mmss(9), '0:09');
console.log('roundTimer: OK');
