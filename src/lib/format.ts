const DAYS = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];

const pad = (n: number) => String(n).padStart(2, '0');

export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const dayOffset = (n = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return isoDate(d);
};

export const parseDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const dayName = (iso: string) => DAYS[parseDate(iso).getDay()];

export const fmtDate = (iso: string) => {
  const d = parseDate(iso);
  return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`;
};

export const fmtShort = (iso: string) => {
  const d = parseDate(iso);
  return `${d.getDate()}. ${d.getMonth() + 1}.`;
};

export const fmtTime = (ts: string) => {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** "po 7. 12. 2026, 17:00" z timestamptz */
export const fmtDateTime = (ts: string) => {
  const d = new Date(ts);
  const iso = isoDate(d);
  return `${dayName(iso)} ${fmtDate(iso)}, ${fmtTime(ts)}`;
};

/** lokální den (YYYY-MM-DD) z timestamptz */
export const localDay = (ts: string) => isoDate(new Date(ts));

export const dayLabel = (iso: string) => {
  if (iso === dayOffset(0)) return 'Dnes';
  if (iso === dayOffset(1)) return 'Zítra';
  return `${dayName(iso)} ${fmtDate(iso)}`;
};

/** číslo s desetinnou čárkou */
export const fmtNum = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');

/** "72,5" → 72.5; nesmysl → 0 */
export const parseNum = (v: string) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

export const initials = (name: string) =>
  name.split(/\s+/).map(w => w[0] ?? '').join('').slice(0, 2).toUpperCase();

/** české tvary: 1 záznam, 2 záznamy, 5 záznamů */
export const plural = (n: number, one: string, few: string, many: string) =>
  n === 1 ? one : n >= 2 && n <= 4 ? few : many;

export const isValidDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseDate(s).getTime());
export const isValidTime = (s: string) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(s);

/** lokální datum + čas → ISO timestamp (s časovou zónou zařízení) */
export const toTimestamp = (date: string, time: string) => {
  const [h, m] = time.split(':').map(Number);
  const d = parseDate(date);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
