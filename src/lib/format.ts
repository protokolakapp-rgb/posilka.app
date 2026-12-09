import { fmtNumL, getLang, tx } from './i18n';

const DAYS: Record<string, string[]> = {
  cs: ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  uk: ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
  ru: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
};
const MONTHS_SHORT: Record<string, string[]> = {
  cs: ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  uk: ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'],
  ru: ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
};
const MONTHS: Record<string, string[]> = {
  cs: ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  uk: ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'],
  ru: ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
};

/** Zkratka dne v týdnu podle čísla 1 = pondělí … 7 = neděle */
export const weekdayShort = (d: number) => DAYS[getLang()][d % 7];

/** Zkratka měsíce (osa grafu) a celý název (žebříček) v aktuálním jazyce */
export const monthShort = (m: number) => MONTHS_SHORT[getLang()][m];
export const monthName = (m: number) => MONTHS[getLang()][m];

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

export const dayName = (iso: string) => DAYS[getLang()][parseDate(iso).getDay()];

/** „5. 12. 2026“ (cs), „5 Dec 2026“ (en), „05.12.2026“ (uk, ru) */
export const fmtDate = (iso: string) => {
  const d = parseDate(iso);
  const l = getLang();
  if (l === 'en') return `${d.getDate()} ${MONTHS_SHORT.en[d.getMonth()]} ${d.getFullYear()}`;
  if (l === 'uk' || l === 'ru') return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`;
};

/** „5. 12.“ (cs), „5 Dec“ (en), „05.12“ (uk, ru) */
export const fmtShort = (iso: string) => {
  const d = parseDate(iso);
  const l = getLang();
  if (l === 'en') return `${d.getDate()} ${MONTHS_SHORT.en[d.getMonth()]}`;
  if (l === 'uk' || l === 'ru') return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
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
  if (iso === dayOffset(0)) return tx('Dnes');
  if (iso === dayOffset(1)) return tx('Zítra');
  return `${dayName(iso)} ${fmtDate(iso)}`;
};

/** číslo na 1 desetinné místo (čárka, anglicky tečka) */
export const fmtNum = (v: number) => fmtNumL(v);

/** "72,5" → 72.5; nesmysl → 0 */
export const parseNum = (v: string) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

export const initials = (name: string) =>
  name.split(/\s+/).map(w => w[0] ?? '').join('').slice(0, 2).toUpperCase();


export const isValidDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseDate(s).getTime());
export const isValidTime = (s: string) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(s);

/** lokální datum + čas → ISO timestamp (s časovou zónou zařízení) */
export const toTimestamp = (date: string, time: string) => {
  const [h, m] = time.split(':').map(Number);
  const d = parseDate(date);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
