/**
 * Kolový časovač (modul Sporty) – čistá logika bez UI (testy: scripts/roundTimer.test.mts).
 * Fáze: příprava → kolo 1 → pauza → kolo 2 → … → poslední kolo (po něm už pauza není).
 * Čas se počítá z hodin (startedAt + uplynulo), ne z počtu tiknutí – na pozadí ani při zaseknutí neujede.
 */
export type TimerCfg = { rounds: number; roundSec: number; restSec: number; prepSec: number };
export type PhaseKind = 'prep' | 'round' | 'rest' | 'done';
export type Phase = { kind: Exclude<PhaseKind, 'done'>; round: number; sec: number };
export type TimerState = { kind: PhaseKind; round: number; left: number; phaseIndex: number; phaseSec: number; elapsedTotal: number };

export const PRESETS: { key: string; sport: string; cfg: Omit<TimerCfg, 'prepSec'> }[] = [
  { key: 'box', sport: 'box', cfg: { rounds: 5, roundSec: 180, restSec: 60 } },
  { key: 'muay_thai', sport: 'muay_thai', cfg: { rounds: 5, roundSec: 180, restSec: 120 } },
  { key: 'mma', sport: 'mma', cfg: { rounds: 3, roundSec: 300, restSec: 60 } },
  { key: 'bjj', sport: 'bjj', cfg: { rounds: 6, roundSec: 360, restSec: 60 } },
  { key: 'wrestling', sport: 'wrestling', cfg: { rounds: 3, roundSec: 120, restSec: 30 } },
  { key: 'tabata', sport: 'functional', cfg: { rounds: 8, roundSec: 20, restSec: 10 } },
];

export function phases(c: TimerCfg): Phase[] {
  const out: Phase[] = [];
  if (c.prepSec > 0) out.push({ kind: 'prep', round: 0, sec: c.prepSec });
  for (let r = 1; r <= c.rounds; r++) {
    out.push({ kind: 'round', round: r, sec: c.roundSec });
    if (r < c.rounds && c.restSec > 0) out.push({ kind: 'rest', round: r, sec: c.restSec });
  }
  return out;
}

export const totalSec = (c: TimerCfg) => phases(c).reduce((a, p) => a + p.sec, 0);

/** Stav po `elapsed` sekundách od startu (bez pauz). `left` = zbývá ve fázi (zaokrouhleno nahoru). */
export function stateAt(c: TimerCfg, elapsed: number): TimerState {
  const ps = phases(c);
  let t = Math.max(0, elapsed);
  for (let i = 0; i < ps.length; i++) {
    if (t < ps[i].sec) return { kind: ps[i].kind, round: ps[i].round, left: Math.ceil(ps[i].sec - t), phaseIndex: i, phaseSec: ps[i].sec, elapsedTotal: elapsed };
    t -= ps[i].sec;
  }
  return { kind: 'done', round: c.rounds, left: 0, phaseIndex: ps.length, phaseSec: 0, elapsedTotal: elapsed };
}

/** Kolik sekund od startu začíná fáze `i` (pro „přeskočit“) */
export function phaseStart(c: TimerCfg, i: number): number {
  return phases(c).slice(0, i).reduce((a, p) => a + p.sec, 0);
}

/** Odcvičené minuty (jen kola a pauzy mezi nimi, bez přípravy) – do zápisu tréninku, zaokrouhleno nahoru */
export function trainedMinutes(c: TimerCfg, elapsed: number): number {
  const s = Math.max(0, Math.min(elapsed, totalSec(c)) - c.prepSec);
  return Math.max(1, Math.ceil(s / 60));
}

/** Dokončená kola po `elapsed` sekundách */
export function roundsDone(c: TimerCfg, elapsed: number): number {
  const st = stateAt(c, elapsed);
  if (st.kind === 'done') return c.rounds;
  return st.kind === 'rest' ? st.round : Math.max(0, st.round - 1);
}

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
