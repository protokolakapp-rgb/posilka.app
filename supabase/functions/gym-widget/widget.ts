// Rozvrh na webu posilovny: z dat `gym_web_schedule` udělá JavaScript, který rozvrh vykreslí na stránce posilovny
// (hned za svou značkou <script>, ve vlastním Shadow DOM, takže mu styly webu nic nerozbijí a on nerozbije web).
// Čisté funkce bez Deno API – testuje je `npm test` (scripts/gymWidget.test.mts).

export type WebSession = {
  day: string; time: string; min: number; title: string; room: string | null; trainer: string | null;
  event: boolean; price: string | null; cancelled: boolean; free: number; capacity: number;
};
export type WebSchedule = { gym: { name: string; city: string | null }; today: string; days: number; sessions: WebSession[] };
export type Lang = 'cs' | 'en' | 'uk' | 'ru';

const T: Record<Lang, Record<string, string>> = {
  cs: { title: 'Rozvrh', today: 'Dnes', tomorrow: 'Zítra', free: 'volno {n}', full: 'plno', cancelled: 'zrušeno', event: 'akce',
    none: 'Na příštích {n} dní nic v rozvrhu.', off: 'Rozvrh teď není dostupný.', book: 'Přihlásit se můžeš v aplikaci Posilka.', min: 'min' },
  en: { title: 'Schedule', today: 'Today', tomorrow: 'Tomorrow', free: '{n} free', full: 'full', cancelled: 'cancelled', event: 'event',
    none: 'Nothing scheduled in the next {n} days.', off: 'The schedule is not available right now.', book: 'Book in the Posilka app.', min: 'min' },
  uk: { title: 'Розклад', today: 'Сьогодні', tomorrow: 'Завтра', free: 'вільно {n}', full: 'повно', cancelled: 'скасовано', event: 'подія',
    none: 'Найближчі {n} днів нічого немає.', off: 'Розклад зараз недоступний.', book: 'Записатися можна в застосунку Posilka.', min: 'хв' },
  ru: { title: 'Расписание', today: 'Сегодня', tomorrow: 'Завтра', free: 'свободно {n}', full: 'мест нет', cancelled: 'отменено', event: 'мероприятие',
    none: 'В ближайшие {n} дней ничего нет.', off: 'Расписание сейчас недоступно.', book: 'Записаться можно в приложении Posilka.', min: 'мин' },
};
const DAYS: Record<Lang, string[]> = {
  cs: ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  uk: ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'],
  ru: ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'],
};

export const pickLang = (v: string | null | undefined): Lang => (v === 'en' || v === 'uk' || v === 'ru' ? v : 'cs');
/** barva zvýraznění z parametru (#rgb / #rrggbb), jinak oranžová Posilky */
export const pickColor = (v: string | null | undefined) => (v && /^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v) ? (v.startsWith('#') ? v : `#${v}`) : '#FF5A1F');

/** „pondělí 21. 12.“ / „Dnes“ / „Zítra“ */
export function dayLabel(day: string, today: string, lang: Lang) {
  const d = new Date(`${day}T12:00:00Z`), t = new Date(`${today}T12:00:00Z`);
  const diff = Math.round((d.getTime() - t.getTime()) / 86400e3);
  const date = lang === 'en' ? `${d.getUTCDate()}/${d.getUTCMonth() + 1}` : `${d.getUTCDate()}. ${d.getUTCMonth() + 1}.`;
  const name = diff === 0 ? T[lang].today : diff === 1 ? T[lang].tomorrow : DAYS[lang][d.getUTCDay()];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${date}`;
}

/** Sezení seskupená po dnech (pořadí podle času) */
export function groupDays(s: WebSession[]) {
  const out: { day: string; items: WebSession[] }[] = [];
  for (const x of s) {
    const last = out[out.length - 1];
    if (last && last.day === x.day) last.items.push(x); else out.push({ day: x.day, items: [x] });
  }
  return out;
}

/** Stav vpravo: zrušeno / plno / volno N */
export function spots(x: WebSession, lang: Lang) {
  if (x.cancelled) return { text: T[lang].cancelled, kind: 'off' as const };
  if (x.free <= 0) return { text: T[lang].full, kind: 'full' as const };
  return { text: T[lang].free.replace('{n}', String(x.free)), kind: 'free' as const };
}

/** Celý skript pro <script src>: data a texty jako JSON, vykreslení přes DOM (žádné innerHTML s daty) */
export function widgetJs(data: WebSchedule | null, lang: Lang, color: string, days = 7) {
  const L = T[lang];
  const model = data ? {
    gym: data.gym.name,
    days: groupDays(data.sessions).map(g => ({
      label: dayLabel(g.day, data.today, lang),
      items: g.items.map(x => ({
        time: x.time, title: x.title, event: x.event,
        meta: [x.trainer, x.room, `${x.min} ${L.min}`, x.event && x.price ? x.price : null].filter(Boolean).join(' · '),
        spots: spots(x, lang),
      })),
    })),
  } : null;
  const texts = { title: L.title, event: L.event, none: L.none.replace('{n}', String(data?.days ?? days)), off: L.off, book: L.book };
  const css = `:host{all:initial;display:block}
.w{font:15px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#1a1a1a;max-width:640px}
.h{font-weight:700;font-size:18px;margin:0 0 8px}
.d{font-weight:700;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:#666;margin:14px 0 4px}
.r{display:flex;gap:12px;align-items:flex-start;padding:10px 12px;border:1px solid #e4e4df;border-radius:12px;background:#fff;margin-bottom:6px}
.t{font-weight:700;min-width:46px;color:${color}}
.b{flex:1;min-width:0}.n{font-weight:600}.m{font-size:13px;color:#666}
.e{display:inline-block;font-size:11px;font-weight:700;text-transform:uppercase;color:#fff;background:${color};border-radius:6px;padding:1px 6px;margin-left:6px;vertical-align:2px}
.s{font-size:13px;font-weight:600;white-space:nowrap}.s.free{color:#1a7f37}.s.full{color:#b42318}.s.off{color:#999;text-decoration:line-through}
.x{opacity:.55}.f{font-size:12px;color:#888;margin-top:10px}`;
  return `(function(){
var M=${JSON.stringify(model)},T=${JSON.stringify(texts)},C=${JSON.stringify(css)};
var s=document.currentScript;var host=document.createElement('div');host.className='posilka-rozvrh';
if(s&&s.parentNode){s.parentNode.insertBefore(host,s);}else{(document.getElementById('posilka-rozvrh')||document.body).appendChild(host);}
var root=host.attachShadow?host.attachShadow({mode:'open'}):host;
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;}
var st=document.createElement('style');st.textContent=C;root.appendChild(st);
var w=el('div','w');root.appendChild(w);
if(!M){w.appendChild(el('div','m',T.off));return;}
w.appendChild(el('div','h',T.title+' · '+M.gym));
if(!M.days.length){w.appendChild(el('div','m',T.none));}
M.days.forEach(function(g){w.appendChild(el('div','d',g.label));g.items.forEach(function(x){
var r=el('div','r'+(x.spots.kind==='off'?' x':''));r.appendChild(el('div','t',x.time));
var b=el('div','b');var n=el('div','n',x.title);if(x.event){n.appendChild(el('span','e',T.event));}b.appendChild(n);
if(x.meta)b.appendChild(el('div','m',x.meta));r.appendChild(b);r.appendChild(el('div','s '+x.spots.kind,x.spots.text));w.appendChild(r);});});
w.appendChild(el('div','f',T.book));
})();`;
}
