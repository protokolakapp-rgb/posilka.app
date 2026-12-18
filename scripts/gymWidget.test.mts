// Rozvrh na webu posilovny (supabase/functions/gym-widget/widget.ts): popisky dnů, volná místa a vykreslení skriptu
import assert from 'node:assert/strict';
import { dayLabel, groupDays, pickColor, pickLang, spots, widgetJs, type WebSchedule } from '../supabase/functions/gym-widget/widget.ts';

assert.equal(pickLang('en'), 'en');
assert.equal(pickLang('de'), 'cs');
assert.equal(pickColor('00aa00'), '#00aa00');
assert.equal(pickColor('#abc'), '#abc');
assert.equal(pickColor('red;}body{display:none'), '#FF5A1F');

assert.equal(dayLabel('2026-12-17', '2026-12-17', 'cs'), 'Dnes 17. 12.');
assert.equal(dayLabel('2026-12-18', '2026-12-17', 'cs'), 'Zítra 18. 12.');
assert.equal(dayLabel('2026-12-21', '2026-12-17', 'cs'), 'Pondělí 21. 12.');
assert.equal(dayLabel('2026-12-21', '2026-12-17', 'en'), 'Monday 21/12');

const s = (day: string, time: string, extra: Partial<WebSchedule['sessions'][0]> = {}) => ({
  day, time, min: 60, title: 'BJJ', room: null, trainer: 'Bob', event: false, price: null, cancelled: false, free: 3, capacity: 12, ...extra,
});
assert.deepEqual(groupDays([s('2026-12-17', '17:00'), s('2026-12-17', '18:00'), s('2026-12-18', '9:00')]).map(g => g.items.length), [2, 1]);
assert.deepEqual(spots(s('2026-12-17', '17:00', { free: 0 }), 'cs'), { text: 'plno', kind: 'full' });
assert.deepEqual(spots(s('2026-12-17', '17:00', { cancelled: true }), 'cs'), { text: 'zrušeno', kind: 'off' });
assert.deepEqual(spots(s('2026-12-17', '17:00'), 'en'), { text: '3 free', kind: 'free' });

// skript v napodobeném DOM: vloží se před <script>, texty jen přes textContent (i „<b>“ v názvu zůstane textem)
type Node_ = { tag: string; className?: string; textContent?: string; children: Node_[]; appendChild(n: Node_): Node_; attachShadow?: () => Node_ };
const mk = (tag: string): Node_ => {
  const n: Node_ = { tag, children: [], appendChild(c) { n.children.push(c); return c; }, attachShadow: () => n };
  return n;
};
const text = (n: Node_): string => [n.textContent ?? '', ...n.children.map(text)].join('|');
function run(js: string) {
  const parent = mk('body');
  const script = mk('script');
  const p = Object.assign(parent, { insertBefore(n: Node_) { parent.children.push(n); return n; } });
  const document = { currentScript: { parentNode: p }, createElement: mk, getElementById: () => null, body: parent };
  new Function('document', js)(document);
  void script;
  return text(parent);
}
const data: WebSchedule = {
  gym: { name: 'Dojo <b>Vinohrady</b>', city: 'Praha' }, today: '2026-12-17', days: 7,
  sessions: [s('2026-12-17', '18:00', { room: 'Sál A' }), s('2026-12-19', '10:00', { title: 'Seminář', event: true, price: '300 Kč', free: 0 })],
};
const out = run(widgetJs(data, 'cs', '#FF5A1F'));
for (const t of ['Rozvrh · Dojo <b>Vinohrady</b>', 'Dnes 17. 12.', 'Bob · Sál A · 60 min', 'volno 3', 'Sobota 19. 12.', 'akce', '300 Kč', 'plno',
  'Přihlásit se můžeš v aplikaci Posilka.']) {
  assert.ok(out.includes(t), `${t} v ${out}`);
}
assert.ok(run(widgetJs(null, 'en', '#FF5A1F')).includes('The schedule is not available right now.'));
assert.ok(run(widgetJs({ ...data, sessions: [] }, 'cs', '#FF5A1F')).includes('Na příštích 7 dní nic v rozvrhu.'));
console.log('gymWidget: OK');
