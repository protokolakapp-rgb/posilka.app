/** Objem tréninku (kg × opakování) po týdnech – čisté funkce, testy `scripts/program.test.mts`. */
import type { Workout } from './types';

// bez importu z planLogic (testy běží v Node bez bundleru)
const weekStart = (day: string) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export const workoutTonnage = (w: Pick<Workout, 'exercises'>) =>
  w.exercises.reduce((a, e) => a + (e.sets || 0) * (e.reps || 0) * (e.weight || 0), 0);

/** posledních `weeks` týdnů (pondělí, objem v kg) včetně prázdných, nejstarší první; poslední = tento týden */
export function weeklyTonnage(workouts: Pick<Workout, 'date' | 'exercises'>[], today: string, weeks = 12): { week: string; kg: number }[] {
  const last = weekStart(today);
  const out = Array.from({ length: weeks }, (_, i) => ({ week: addDays(last, -7 * (weeks - 1 - i)), kg: 0 }));
  const idx = new Map(out.map((o, i) => [o.week, i]));
  for (const w of workouts) {
    const i = idx.get(weekStart(w.date));
    if (i !== undefined) out[i].kg += workoutTonnage(w);
  }
  return out.map(o => ({ ...o, kg: Math.round(o.kg) }));
}
