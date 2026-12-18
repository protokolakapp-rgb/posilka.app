/**
 * Program na víc týdnů (`20261218170000_training_programs.sql`): dny v pořadí (Den A, Den B…), každý cvik jako
 * rovné série (sets × reps × kg). Po tréninku podle programu:
 *  - všechny plánované série splněné (opakování i váha) → příště +přírůstek,
 *  - dvakrát po sobě nesplněno → váha −10 % (nový rozjezd),
 *  - každý N-tý týden je lehčí (deload: váhy × deload_pct, bez změny vah).
 * Čisté funkce bez Supabase – testy `scripts/program.test.mts`.
 */
export type ProgEx = { name: string; sets: number; reps: number; weight: number };
export type ProgDay = { name: string; exercises: ProgEx[] };
export type ProgChange = { name: string; from: number; to: number };
export type ProgState = {
  /** základní (ne-deload) váha po cvicích, klíč = název malými písmeny */
  weights?: Record<string, number>;
  fails?: Record<string, number>;
  /** index dalšího dne */
  next?: number;
  /** počet odcvičených dní */
  done?: number;
  /** nejnovější první, nejvýš 60; `week` = týden programu, `vol` = objem tréninku (kg × opakování) */
  log?: ProgLog[];
};
export type ProgLog = { at: string; day: string; deload: boolean; changes: ProgChange[]; week?: number; vol?: number };
export type Program = {
  id: string; name: string; days: ProgDay[]; increment: number; deload_every: number; deload_pct: number;
  state: ProgState; active: boolean; created_at: string; updated_at: string;
  /** program poslal trenér (`coach_program_save`); `mine` = poslal ho přihlášený trenér (jen z `coach_client_programs`) */
  from_trainer?: string | null; trainer_note?: string | null; mine?: boolean;
};

export const exKey = (name: string) => name.trim().toLowerCase();
export const LOG_MAX = 60;
/** zaokrouhlení na krok kotoučů (1,25 kg; pod 10 kg na 0,5 kg) */
export const roundKg = (kg: number) => {
  const step = kg < 10 ? 0.5 : 1.25;
  return Math.max(0, Math.round(kg / step) * step);
};

export const weekOf = (p: Pick<Program, 'days' | 'state'>) => Math.floor((p.state.done ?? 0) / Math.max(1, p.days.length)) + 1;
export const isDeload = (p: Pick<Program, 'days' | 'state' | 'deload_every'>) => p.deload_every > 0 && weekOf(p) % p.deload_every === 0;
export const nextIndex = (p: Pick<Program, 'days' | 'state'>) => ((p.state.next ?? 0) % p.days.length + p.days.length) % p.days.length;
export const nextDay = (p: Pick<Program, 'days' | 'state'>) => p.days[nextIndex(p)];

/** aktuální základní váha cviku (stav, jinak váha z programu) */
export const baseWeight = (p: Pick<Program, 'state'>, ex: ProgEx) => p.state.weights?.[exKey(ex.name)] ?? ex.weight;

/** plán dalšího tréninku: cviky s dnešní váhou (v lehčím týdnu snížená) */
export function plannedSession(p: Pick<Program, 'days' | 'state' | 'deload_every' | 'deload_pct'>): { day: ProgDay; week: number; deload: boolean; plan: ProgEx[] } {
  const day = nextDay(p);
  const deload = isDeload(p);
  return {
    day, week: weekOf(p), deload,
    plan: day.exercises.map(ex => {
      const w = baseWeight(p, ex);
      return { ...ex, weight: deload && w > 0 ? roundKg((w * p.deload_pct) / 100) : w };
    }),
  };
}

/** splnil(a) plánované série? (stačí, když první `sets` sérií má aspoň plánovaná opakování a váhu) */
export function exerciseDone(plan: ProgEx, done: { reps: number; weight: number }[] | undefined) {
  if (!done || done.length < plan.sets) return false;
  return done.slice(0, plan.sets).every(s => s.reps >= plan.reps && s.weight + 0.001 >= plan.weight);
}

/**
 * Posun programu po tréninku. `done` = odcvičené série po cvicích (název → série).
 * Vrací nový stav a změny vah pro příště (v lehčím týdnu žádné).
 */
export function advance(p: Program, plan: ProgEx[], deload: boolean, done: Record<string, { reps: number; weight: number }[]>, at: string) {
  const weights = { ...(p.state.weights ?? {}) };
  const fails = { ...(p.state.fails ?? {}) };
  const changes: ProgChange[] = [];
  for (const ex of plan) {
    const k = exKey(ex.name);
    const base = weights[k] ?? baseWeight(p, ex);
    if (deload || base <= 0) { weights[k] = base; continue; }      // lehký týden / vlastní váha: váha se nemění
    if (exerciseDone(ex, done[k])) {
      weights[k] = roundKg(base + p.increment); fails[k] = 0;
    } else {
      fails[k] = (fails[k] ?? 0) + 1;
      if (fails[k] >= 2) { weights[k] = roundKg(base * 0.9); fails[k] = 0; } else weights[k] = base;
    }
    if (weights[k] !== base) changes.push({ name: ex.name, from: base, to: weights[k] });
  }
  const day = nextDay(p);
  const vol = Math.round(Object.values(done).flat().reduce((a, x) => a + x.reps * x.weight, 0));
  const state: ProgState = {
    weights, fails,
    next: (nextIndex(p) + 1) % p.days.length,
    done: (p.state.done ?? 0) + 1,
    log: [{ at, day: day.name, deload, changes, week: weekOf(p), vol }, ...(p.state.log ?? [])].slice(0, LOG_MAX),
  };
  return { state, changes };
}

/** skupiny cviků šablony → den programu (rovné série: počet sérií, opakování první série, nejvyšší váha) */
export function dayFromGroups(name: string, groups: { name: string; sets: { reps: number; weight: number }[] }[]): ProgDay {
  return {
    name: name.slice(0, 30),
    exercises: groups.filter(g => g.sets.length).slice(0, 20).map(g => ({
      name: g.name, sets: Math.min(50, g.sets.length), reps: Math.max(0, Math.round(g.sets[0].reps)),
      weight: Math.max(0, ...g.sets.map(s => s.weight)),
    })),
  };
}

/**
 * Stav po úpravě dnů (editor sportovce i trenéra): nové cviky dostanou váhu z programu,
 * u cviků, které zůstaly, se drží dosažená váha; další den se vejde do nového počtu dnů.
 */
export function mergedState(prev: ProgState, days: ProgDay[]): ProgState {
  const keys = new Set(days.flatMap(d => d.exercises.map(e => exKey(e.name))));
  const kept = Object.fromEntries(Object.entries(prev.weights ?? {}).filter(([k]) => keys.has(k)));
  return { ...prev, weights: { ...initialState(days).weights, ...kept }, next: (prev.next ?? 0) % days.length };
}

/** výchozí stav: váhy z programu */
export const initialState = (days: ProgDay[]): ProgState => ({
  weights: Object.fromEntries(days.flatMap(d => d.exercises).map(ex => [exKey(ex.name), ex.weight])), fails: {}, next: 0, done: 0, log: [],
});

/** cviky programu s váhou (pro graf), v pořadí dnů, bez opakování */
export const weightedExercises = (p: Pick<Program, 'days' | 'state'>) =>
  [...new Map(p.days.flatMap(d => d.exercises).filter(e => baseWeight(p, e) > 0).map(e => [exKey(e.name), e.name])).values()];

/**
 * Vývoj váhy cviku v programu: od aktuální váhy zpět přes historii (každý trénink = bod s vahou pro příště).
 * První bod = začátek programu, když historie není useknutá (víc tréninků než LOG_MAX).
 */
export function weightHistory(p: Pick<Program, 'days' | 'state' | 'created_at'>, name: string): { x: string; y: number }[] {
  const k = exKey(name);
  const ex = p.days.flatMap(d => d.exercises).find(e => exKey(e.name) === k);
  if (!ex) return [];
  let w = baseWeight(p, ex);
  const log = p.state.log ?? [];
  const out: { x: string; y: number }[] = [];
  for (const l of log) {
    out.push({ x: l.at.slice(0, 10), y: w });
    const c = l.changes.find(ch => exKey(ch.name) === k);
    if (c) w = c.from;
  }
  if ((p.state.done ?? 0) <= log.length) out.push({ x: p.created_at.slice(0, 10), y: w });
  return out.reverse();
}

/** objem programu po týdnech (jen tréninky s uloženým objemem), posledních 12 týdnů */
export function programVolume(p: Pick<Program, 'state'>): { week: number; vol: number }[] {
  const by = new Map<number, number>();
  for (const l of p.state.log ?? []) if (l.week && l.vol != null) by.set(l.week, (by.get(l.week) ?? 0) + l.vol);
  return [...by.entries()].sort((a, b) => a[0] - b[0]).slice(-12).map(([week, vol]) => ({ week, vol }));
}
