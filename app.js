'use strict';

/* =========================================================
   Posilka – prototyp aplikace pro trenéry a jejich klienty
   Vše běží v prohlížeči, data se ukládají do localStorage.
   ========================================================= */

const STORE_KEY = 'posilka.v1';

// ---------- utility ----------
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayOffset = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDate(d); };
const nowLocal = () => { const d = new Date(); return `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const DAYS = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
const parseDate = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const dayName = iso => DAYS[parseDate(iso).getDay()];
const fmtDate = iso => { const [y, m, d] = iso.split('-'); return `${+d}. ${+m}. ${y}`; };
const fmtShort = iso => { const [, m, d] = iso.split('-'); return `${+d}. ${+m}.`; };
const fmtDT = dt => { const [d, t] = dt.split('T'); return `${dayName(d)} ${fmtDate(d)}, ${t}`; };
const initials = name => name.split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const addMinutes = (dt, min) => {
  const [d, t] = dt.split('T'); const [h, m] = t.split(':').map(Number);
  const x = parseDate(d); x.setHours(h, m + min);
  return `${isoDate(x)}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
};

// ---------- úložiště ----------
const storage = {
  load() { try { const raw = localStorage.getItem(STORE_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; } },
  save(s) { try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* náhled bez úložiště */ } }
};

// ---------- ukázková data ----------
function seed() {
  const t = 't1';
  const users = [
    { id: t, name: 'Petr Silný', role: 'trainer', contact: 'petr@posilka.app' },
    { id: 'c1', name: 'Jana Nováková', role: 'client', trainerId: t, goal: 'Zhubnout 5 kg a zlepšit kondici', contact: '+420 777 111 222' },
    { id: 'c2', name: 'Tomáš Svoboda', role: 'client', trainerId: t, goal: 'Dřep 120 kg do léta', contact: '+420 777 333 444' },
    { id: 'c3', name: 'Eva Dvořáková', role: 'client', trainerId: t, goal: 'Zpevnit záda, lepší držení těla', contact: 'eva@example.cz' },
  ];

  const workouts = [];
  // Tomáš – silový progres po 6 týdnů
  [0, 1, 2, 3, 4, 5].forEach((w, i) => {
    workouts.push({
      id: uid(), clientId: 'c2', date: dayOffset(-42 + w * 7), title: 'Nohy + tlaky', createdBy: i % 2 ? 'c2' : t,
      note: i === 5 ? 'Dřep šel lehce, příště +2,5 kg.' : '',
      exercises: [
        { name: 'Dřep', sets: 5, reps: 5, weight: 90 + i * 4 },
        { name: 'Bench press', sets: 4, reps: 6, weight: 70 + i * 2.5 },
        { name: 'Rumunský mrtvý tah', sets: 3, reps: 8, weight: 80 + i * 2.5 },
      ]
    });
  });
  // Jana – kondice
  [0, 1, 2, 3].forEach((w, i) => {
    workouts.push({
      id: uid(), clientId: 'c1', date: dayOffset(-28 + w * 7), title: 'Celé tělo', createdBy: t, note: '',
      exercises: [
        { name: 'Goblet dřep', sets: 3, reps: 12, weight: 12 + i * 2 },
        { name: 'Veslování s jednoručkou', sets: 3, reps: 10, weight: 8 + i },
        { name: 'Kliky', sets: 3, reps: 8 + i * 2, weight: 0 },
      ]
    });
  });
  // Eva – jeden trénink
  workouts.push({
    id: uid(), clientId: 'c3', date: dayOffset(-5), title: 'Záda a core', createdBy: t, note: 'Hlídat neutrální páteř.',
    exercises: [
      { name: 'Přítahy kladky', sets: 3, reps: 12, weight: 30 },
      { name: 'Plank (s)', sets: 3, reps: 40, weight: 0 },
    ]
  });

  const measurements = [72.4, 71.8, 71.1, 70.6, 69.9].map((w, i) => ({
    id: uid(), clientId: 'c1', date: dayOffset(-28 + i * 7), weight: w, note: ''
  }));
  measurements.push({ id: uid(), clientId: 'c2', date: dayOffset(-42), weight: 84, note: '' });
  measurements.push({ id: uid(), clientId: 'c2', date: dayOffset(-7), weight: 85.5, note: '' });

  const sessions = [
    { id: uid(), trainerId: t, clientId: 'c2', start: `${dayOffset(-7)}T17:00`, duration: 60, place: 'Gym Centrum', status: 'confirmed', proposedBy: t, note: '' },
    { id: uid(), trainerId: t, clientId: 'c2', start: `${dayOffset(1)}T17:00`, duration: 60, place: 'Gym Centrum', status: 'confirmed', proposedBy: t, note: '' },
    { id: uid(), trainerId: t, clientId: 'c1', start: `${dayOffset(2)}T07:30`, duration: 60, place: 'Gym Centrum', status: 'proposed', proposedBy: 'c1', note: 'Můžu jen ráno před prací.' },
    { id: uid(), trainerId: t, clientId: 'c3', start: `${dayOffset(3)}T18:00`, duration: 45, place: 'Venku – park', status: 'proposed', proposedBy: t, note: '' },
  ];

  const plans = {
    c1: 'Tréninky 3× týdně celé tělo. Mezi tréninky 8 000+ kroků denně. Jídelníček: bílkoviny ke každému jídlu.',
    c2: 'Lineární progrese dřepu: +2,5 kg každý týden, deload v 8. týdnu. Mobilita kyčlí před každým tréninkem.',
    c3: 'Posilování zad a středu těla, 2× týdně. Doma denně 10 min protahování hrudníku.',
  };

  return { users, workouts, measurements, sessions, plans, currentUserId: null };
}

let state = storage.load() || seed();
const save = () => storage.save(state);
const ui = { flash: null, flashKind: '', exercise: {} };

function flash(msg, kind = '') { ui.flash = msg; ui.flashKind = kind; }

// ---------- dotazy nad daty ----------
const userById = id => state.users.find(u => u.id === id);
const me = () => userById(state.currentUserId);
const clientsOf = trainerId => state.users.filter(u => u.role === 'client' && u.trainerId === trainerId)
  .sort((a, b) => a.name.localeCompare(b.name, 'cs'));
const workoutsOf = clientId => state.workouts.filter(w => w.clientId === clientId)
  .sort((a, b) => b.date.localeCompare(a.date));
const measurementsOf = clientId => state.measurements.filter(m => m.clientId === clientId)
  .sort((a, b) => a.date.localeCompare(b.date));
const sessionsFor = user => state.sessions
  .filter(s => user.role === 'trainer' ? s.trainerId === user.id : s.clientId === user.id)
  .sort((a, b) => a.start.localeCompare(b.start));
const isPast = s => s.start < nowLocal();

function canSeeClient(user, clientId) {
  const c = userById(clientId);
  if (!c || c.role !== 'client') return false;
  return user.role === 'trainer' ? c.trainerId === user.id : user.id === clientId;
}

function pendingForMe(user) {
  return sessionsFor(user).filter(s => s.status === 'proposed' && s.proposedBy !== user.id && !isPast(s));
}

function conflicts(session) {
  const end = addMinutes(session.start, session.duration);
  return state.sessions.filter(o =>
    o.id !== session.id && o.trainerId === session.trainerId && o.status === 'confirmed' &&
    o.start < end && session.start < addMinutes(o.start, o.duration)
  );
}

function sessionStatus(s) {
  if (s.status === 'confirmed' && isPast(s)) return { key: 'done', label: 'Proběhlo' };
  return {
    proposed: { key: 'proposed', label: 'Čeká na potvrzení' },
    confirmed: { key: 'confirmed', label: 'Potvrzeno' },
    declined: { key: 'declined', label: 'Odmítnuto' },
    cancelled: { key: 'cancelled', label: 'Zrušeno' },
  }[s.status];
}

// osobní rekordy: nejvyšší váha na cvik
function personalRecords(clientId) {
  const best = {};
  workoutsOf(clientId).slice().reverse().forEach(w => w.exercises.forEach(e => {
    if (!e.name) return;
    const cur = best[e.name];
    if (!cur || e.weight > cur.weight || (e.weight === cur.weight && e.reps > cur.reps)) {
      best[e.name] = { weight: e.weight, reps: e.reps, date: w.date };
    }
  }));
  return best;
}

function exerciseSeries(clientId, name) {
  const byDate = {};
  workoutsOf(clientId).forEach(w => w.exercises.forEach(e => {
    if (e.name === name) byDate[w.date] = Math.max(byDate[w.date] ?? 0, e.weight);
  }));
  return Object.entries(byDate).sort(([a], [b]) => a.localeCompare(b)).map(([x, y]) => ({ x, y }));
}

function knownExercises() {
  const set = new Set(['Dřep', 'Bench press', 'Mrtvý tah', 'Tlaky nad hlavu', 'Shyby', 'Kliky', 'Výpady', 'Veslování s činkou']);
  state.workouts.forEach(w => w.exercises.forEach(e => e.name && set.add(e.name)));
  return [...set].sort((a, b) => a.localeCompare(b, 'cs'));
}

// ---------- graf ----------
function lineChart(points, unit = 'kg') {
  if (points.length < 2) {
    return `<p class="muted small">Pro graf jsou potřeba aspoň 2 záznamy.</p>`;
  }
  const W = 340, H = 170, L = 36, R = 14, T = 18, B = 26;
  const ys = points.map(p => p.y);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const padY = (max - min) * 0.15; min -= padY; max += padY;
  const sx = i => L + (i * (W - L - R)) / (points.length - 1);
  const sy = v => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  const first = points[0], last = points[points.length - 1];
  const diff = last.y - first.y;
  const fmt = v => (Math.round(v * 10) / 10).toLocaleString('cs-CZ');
  return `
  <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vývoj od ${fmt(first.y)} do ${fmt(last.y)} ${unit}">
    <line class="axis" x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}"/>
    <text x="${L - 6}" y="${sy(max - padY) + 4}" text-anchor="end">${fmt(max - padY)}</text>
    <text x="${L - 6}" y="${sy(min + padY) + 4}" text-anchor="end">${fmt(min + padY)}</text>
    <path class="line" d="${path}"/>
    ${points.map((p, i) => `<circle class="dot" cx="${sx(i).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="3.5"><title>${fmtDate(p.x)}: ${fmt(p.y)} ${unit}</title></circle>`).join('')}
    <text class="val" x="${sx(points.length - 1)}" y="${sy(last.y) - 9}" text-anchor="end">${fmt(last.y)} ${unit}</text>
    <text x="${L}" y="${H - 8}">${fmtShort(first.x)}</text>
    <text x="${W - R}" y="${H - 8}" text-anchor="end">${fmtShort(last.x)}</text>
  </svg>
  <p class="small" style="margin-top:6px">
    Změna: <strong>${diff > 0 ? '+' : ''}${fmt(diff)} ${unit}</strong> za ${points.length} ${points.length < 5 ? 'záznamy' : 'záznamů'}
  </p>`;
}

// ---------- směrování ----------
function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(query));
  return { parts, params };
}
const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };

// ---------- komponenty ----------
function header(user) {
  return `<header class="top">
    <a class="brand" href="#/">POSIL<span>KA</span></a>
    <a class="who" href="#/settings">${esc(user.name)}<br>${user.role === 'trainer' ? 'trenér' : 'klient'} · přepnout</a>
  </header>`;
}

function nav(user, page) {
  const pending = pendingForMe(user).length;
  const items = user.role === 'trainer'
    ? [['', '🏠', 'Přehled'], ['clients', '👥', 'Klienti'], ['calendar', '📅', 'Termíny'], ['settings', '⚙️', 'Nastavení']]
    : [['', '🏠', 'Přehled'], ['workouts', '🏋️', 'Tréninky'], ['progress', '📈', 'Pokrok'], ['calendar', '📅', 'Termíny']];
  return `<nav class="bottom">${items.map(([p, ic, lbl]) => {
    const on = (page || '') === p || (p === 'clients' && page === 'client');
    const badge = p === 'calendar' && pending ? `<span class="dotc">${pending}</span>` : '';
    return `<a href="#/${p}" class="${on ? 'on' : ''}"><span class="ic">${ic}</span><span>${lbl}${badge}</span></a>`;
  }).join('')}</nav>`;
}

function flashBox() {
  if (!ui.flash) return '';
  const html = `<div class="flash ${ui.flashKind}">${esc(ui.flash)}</div>`;
  ui.flash = null;
  return html;
}

function sessionCard(s, user, showWho = true) {
  const st = sessionStatus(s);
  const other = userById(user.role === 'trainer' ? s.clientId : s.trainerId);
  const actions = [];
  if (!isPast(s)) {
    if (s.status === 'proposed' && s.proposedBy !== user.id) {
      actions.push(`<button class="btn ok small" data-action="session-confirm" data-id="${s.id}">Potvrdit</button>`);
      actions.push(`<button class="btn bad small" data-action="session-decline" data-id="${s.id}">Odmítnout</button>`);
    } else if (s.status === 'proposed') {
      actions.push(`<button class="btn small" data-action="session-cancel" data-id="${s.id}">Stáhnout návrh</button>`);
    } else if (s.status === 'confirmed') {
      actions.push(`<button class="btn bad small" data-action="session-cancel" data-id="${s.id}">Zrušit termín</button>`);
    }
  }
  const clash = s.status !== 'cancelled' && s.status !== 'declined' && user.role === 'trainer' && !isPast(s)
    ? conflicts(s) : [];
  const proposer = s.status === 'proposed'
    ? `<p class="small muted">${s.proposedBy === user.id ? 'Navrhl/a jsi ty' : `Navrhuje ${esc(userById(s.proposedBy)?.name)}`}</p>` : '';
  return `<div class="card">
    <div class="row"><h3>${esc(fmtDT(s.start))}</h3><span class="badge ${st.key}">${st.label}</span></div>
    ${showWho ? `<p>${esc(other?.name)}</p>` : ''}
    <p class="small muted">${s.duration} min · ${esc(s.place || 'místo neuvedeno')}</p>
    ${s.note ? `<p class="small">„${esc(s.note)}“</p>` : ''}
    ${proposer}
    ${clash.length ? `<p class="small" style="color:var(--warn)">⚠ Kolize s: ${clash.map(c => esc(userById(c.clientId)?.name) + ' ' + c.start.split('T')[1]).join(', ')}</p>` : ''}
    ${actions.length ? `<div class="btns">${actions.join('')}</div>` : ''}
  </div>`;
}

function workoutCard(w, showClient = false) {
  const author = userById(w.createdBy);
  return `<div class="card">
    <div class="row"><h3>${esc(w.title || 'Trénink')}</h3><span class="small muted">${esc(fmtDate(w.date))}</span></div>
    ${showClient ? `<p class="small">${esc(userById(w.clientId)?.name)}</p>` : ''}
    <ul class="ex-list">${w.exercises.map(e => `<li><span>${esc(e.name)}</span><span class="muted">${e.sets}×${e.reps}${e.weight ? ` · ${String(e.weight).replace('.', ',')} kg` : ''}</span></li>`).join('')}</ul>
    ${w.note ? `<p class="small" style="margin-top:8px">📝 ${esc(w.note)}</p>` : ''}
    <div class="row" style="margin-top:8px">
      <span class="small muted">Zapsal/a: ${esc(author?.name || '–')}</span>
      <button class="btn small bad" data-action="workout-delete" data-id="${w.id}">Smazat</button>
    </div>
  </div>`;
}

// ---------- obrazovky ----------
function viewLogin() {
  const trainers = state.users.filter(u => u.role === 'trainer');
  const clients = state.users.filter(u => u.role === 'client');
  const person = u => `<a class="card link person" href="#/" data-action="login" data-id="${u.id}">
      <div class="avatar">${esc(initials(u.name))}</div>
      <div><strong>${esc(u.name)}</strong><br><span class="small muted">${u.role === 'trainer' ? 'Trenér' : esc(u.goal || 'Klient')}</span></div>
    </a>`;
  return `<div class="login">
    <div class="logo">POSIL<span>KA</span></div>
    <p class="muted">Tréninky, pokrok a termíny na jednom místě – pro trenéry i jejich klienty.</p>
    <p class="small muted" style="margin-top:16px">Prototyp: vyber, za koho se chceš přihlásit.</p>
    <h2>Trenér</h2>${trainers.map(person).join('')}
    <h2>Klienti</h2>${clients.map(person).join('')}
  </div>`;
}

function trainerHome(user) {
  const clients = clientsOf(user.id);
  const sessions = sessionsFor(user);
  const upcoming = sessions.filter(s => s.status === 'confirmed' && !isPast(s));
  const pending = pendingForMe(user);
  const weekAgo = dayOffset(-7);
  const recent = state.workouts.filter(w => clients.some(c => c.id === w.clientId) && w.date >= weekAgo)
    .sort((a, b) => b.date.localeCompare(a.date));
  return `${flashBox()}
    <h1>Ahoj, ${esc(user.name.split(' ')[0])} 👋</h1>
    <div class="grid2">
      <div class="stat"><div class="num">${clients.length}</div><div class="lbl">klientů</div></div>
      <div class="stat"><div class="num">${upcoming.length}</div><div class="lbl">potvrzených termínů</div></div>
    </div>
    ${pending.length ? `<h2>Čeká na tebe (${pending.length})</h2>${pending.map(s => sessionCard(s, user)).join('')}` : ''}
    <h2>Nejbližší tréninky</h2>
    ${upcoming.slice(0, 3).map(s => sessionCard(s, user)).join('') || '<div class="empty">Žádné potvrzené termíny.</div>'}
    <div class="btns"><a class="btn primary" href="#/session/new">+ Navrhnout termín</a></div>
    <h2>Za posledních 7 dní</h2>
    ${recent.map(w => workoutCard(w, true)).join('') || '<div class="empty">Tento týden zatím žádné zapsané tréninky.</div>'}`;
}

function clientHome(user) {
  const sessions = sessionsFor(user);
  const next = sessions.find(s => s.status === 'confirmed' && !isPast(s));
  const pending = pendingForMe(user);
  const trainer = userById(user.trainerId);
  const workouts = workoutsOf(user.id);
  const prs = personalRecords(user.id);
  const plan = state.plans[user.id];
  return `${flashBox()}
    <h1>Ahoj, ${esc(user.name.split(' ')[0])} 💪</h1>
    ${user.goal ? `<div class="card"><p class="small muted">Tvůj cíl</p><strong>${esc(user.goal)}</strong></div>` : ''}
    ${pending.length ? `<h2>Návrhy termínů</h2>${pending.map(s => sessionCard(s, user)).join('')}` : ''}
    <h2>Příští trénink</h2>
    ${next ? sessionCard(next, user) : '<div class="empty">Zatím nemáš potvrzený termín.</div>'}
    <div class="btns">
      <a class="btn primary" href="#/session/new">+ Požádat o termín</a>
      <a class="btn" href="#/workout/new">+ Zapsat trénink</a>
    </div>
    ${plan ? `<h2>Plán od trenéra</h2><div class="card"><p>${esc(plan).replace(/\n/g, '<br>')}</p><p class="small muted">${esc(trainer?.name || '')}</p></div>` : ''}
    <h2>Rychlý přehled</h2>
    <div class="grid2">
      <div class="stat"><div class="num">${workouts.length}</div><div class="lbl">zapsaných tréninků</div></div>
      <div class="stat"><div class="num">${Object.keys(prs).length}</div><div class="lbl">cviků s rekordem</div></div>
    </div>
    ${workouts[0] ? `<h2>Poslední trénink</h2>${workoutCard(workouts[0])}` : ''}`;
}

function clientsList(user) {
  const clients = clientsOf(user.id);
  return `${flashBox()}
    <div class="row"><h1>Klienti</h1><a class="btn primary small" href="#/client-new">+ Přidat</a></div>
    ${clients.map(c => {
      const last = workoutsOf(c.id)[0];
      const next = sessionsFor(c).find(s => s.status === 'confirmed' && !isPast(s));
      return `<a class="card link" href="#/client/${c.id}">
        <div class="person">
          <div class="avatar">${esc(initials(c.name))}</div>
          <div style="flex:1">
            <strong>${esc(c.name)}</strong>
            <p class="small muted">${esc(c.goal || '')}</p>
            <p class="small">${last ? `Poslední trénink: ${fmtShort(last.date)}` : 'Zatím bez tréninku'}${next ? ` · Další: ${esc(fmtDT(next.start))}` : ''}</p>
          </div>
        </div>
      </a>`;
    }).join('') || '<div class="empty">Zatím nemáš žádné klienty.</div>'}`;
}

function clientNew() {
  return `<h1>Nový klient</h1>
  <form data-form="client-new">
    <div class="field"><label>Jméno a příjmení</label><input name="name" required placeholder="např. Karel Novák"></div>
    <div class="field"><label>Cíl</label><input name="goal" placeholder="např. Shodit 8 kg, uběhnout 10 km"></div>
    <div class="field"><label>Kontakt (telefon / e-mail)</label><input name="contact"></div>
    <button class="btn primary block">Uložit klienta</button>
  </form>`;
}

function clientDetail(user, clientId, tab) {
  if (!canSeeClient(user, clientId)) return '<div class="empty">Klient nenalezen.</div>';
  const c = userById(clientId);
  const tabs = [['overview', 'Přehled'], ['workouts', 'Tréninky'], ['progress', 'Pokrok'], ['sessions', 'Termíny'], ['plan', 'Plán']];
  let body = '';
  if (tab === 'workouts') {
    body = `<div class="btns" style="margin:0 0 12px"><a class="btn primary" href="#/workout/new?client=${c.id}">+ Zapsat trénink</a></div>
      ${workoutsOf(c.id).map(w => workoutCard(w)).join('') || '<div class="empty">Zatím žádné tréninky.</div>'}`;
  } else if (tab === 'progress') {
    body = progressBlock(c.id);
  } else if (tab === 'sessions') {
    const ss = sessionsFor(c).filter(s => s.trainerId === user.id).reverse();
    body = `<div class="btns" style="margin:0 0 12px"><a class="btn primary" href="#/session/new?client=${c.id}">+ Navrhnout termín</a></div>
      ${ss.map(s => sessionCard(s, user, false)).join('') || '<div class="empty">Žádné termíny.</div>'}`;
  } else if (tab === 'plan') {
    body = `<form data-form="plan" data-client="${c.id}">
      <div class="field"><label>Tréninkový plán a poznámky (klient je uvidí na svém přehledu)</label>
      <textarea name="plan" rows="8">${esc(state.plans[c.id] || '')}</textarea></div>
      <div class="field"><label>Cíl klienta</label><input name="goal" value="${esc(c.goal || '')}"></div>
      <button class="btn primary block">Uložit plán</button>
    </form>`;
  } else {
    const ws = workoutsOf(c.id);
    const m = measurementsOf(c.id);
    const next = sessionsFor(c).find(s => s.status === 'confirmed' && !isPast(s));
    body = `
      <div class="card"><p class="small muted">Cíl</p><strong>${esc(c.goal || '–')}</strong>
        <p class="small muted" style="margin-top:8px">Kontakt: ${esc(c.contact || '–')}</p></div>
      <div class="grid2">
        <div class="stat"><div class="num">${ws.length}</div><div class="lbl">tréninků</div></div>
        <div class="stat"><div class="num">${m.length ? String(m[m.length - 1].weight).replace('.', ',') : '–'}</div><div class="lbl">poslední váha (kg)</div></div>
      </div>
      <h2>Další termín</h2>
      ${next ? sessionCard(next, user, false) : '<div class="empty">Nic naplánováno.</div>'}
      ${ws[0] ? `<h2>Poslední trénink</h2>${workoutCard(ws[0])}` : ''}`;
  }
  return `${flashBox()}
    <p class="small"><a href="#/clients" class="muted">← Klienti</a></p>
    <div class="person" style="margin-bottom:14px"><div class="avatar">${esc(initials(c.name))}</div><h1 style="margin:0">${esc(c.name)}</h1></div>
    <div class="tabs">${tabs.map(([k, l]) => `<a href="#/client/${c.id}/${k}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</div>
    ${body}`;
}

function progressBlock(clientId) {
  const prs = personalRecords(clientId);
  const names = Object.keys(prs).filter(n => prs[n].weight > 0).sort((a, b) => a.localeCompare(b, 'cs'));
  const sel = ui.exercise[clientId] && names.includes(ui.exercise[clientId]) ? ui.exercise[clientId] : names[0];
  const m = measurementsOf(clientId);
  return `
    <h2 style="margin-top:0">Vývoj vah ve cviku</h2>
    ${names.length ? `<div class="card">
      <select data-change="pick-exercise" data-client="${clientId}">
        ${names.map(n => `<option ${n === sel ? 'selected' : ''}>${esc(n)}</option>`).join('')}
      </select>
      <div style="margin-top:10px">${lineChart(exerciseSeries(clientId, sel))}</div>
    </div>` : '<div class="empty">Zatím žádné cviky se zátěží.</div>'}
    <h2>Osobní rekordy</h2>
    <div class="card"><ul class="ex-list">
      ${Object.entries(prs).sort(([a], [b]) => a.localeCompare(b, 'cs')).map(([n, p]) =>
        `<li><span>${esc(n)}</span><span><span class="badge pr">${p.weight ? String(p.weight).replace('.', ',') + ' kg × ' + p.reps : p.reps + ' opak.'}</span> <span class="muted small">${fmtShort(p.date)}</span></span></li>`
      ).join('') || '<li class="muted">Zatím nic.</li>'}
    </ul></div>
    <h2>Tělesná váha</h2>
    <div class="card">${lineChart(m.map(x => ({ x: x.date, y: x.weight })))}</div>
    <form data-form="measurement" data-client="${clientId}" class="card">
      <h3>Přidat měření</h3>
      <div class="grid2">
        <div class="field"><label>Datum</label><input type="date" name="date" value="${dayOffset(0)}" required></div>
        <div class="field"><label>Váha (kg)</label><input name="weight" inputmode="decimal" required placeholder="např. 72,5"></div>
      </div>
      <button class="btn block">Uložit měření</button>
    </form>`;
}

function workoutsView(user) {
  return `${flashBox()}
    <div class="row"><h1>Moje tréninky</h1><a class="btn primary small" href="#/workout/new">+ Zapsat</a></div>
    ${workoutsOf(user.id).map(w => workoutCard(w)).join('') || '<div class="empty">Zatím žádné tréninky.</div>'}`;
}

function exRow(e = {}) {
  return `<div class="ex-row">
    <input name="ex_name" list="ex-names" placeholder="Cvik" value="${esc(e.name || '')}">
    <input name="ex_sets" inputmode="numeric" placeholder="3" value="${e.sets ?? ''}">
    <input name="ex_reps" inputmode="numeric" placeholder="10" value="${e.reps ?? ''}">
    <input name="ex_weight" inputmode="decimal" placeholder="0" value="${e.weight ?? ''}">
    <button type="button" class="btn del" data-action="ex-remove" aria-label="Odebrat cvik">✕</button>
  </div>`;
}

function workoutForm(user, params) {
  const clientId = user.role === 'client' ? user.id : params.client;
  const clients = user.role === 'trainer' ? clientsOf(user.id) : [];
  return `<h1>Zapsat trénink</h1>
  <form data-form="workout">
    ${user.role === 'trainer' ? `<div class="field"><label>Klient</label><select name="clientId" required>
      ${clients.map(c => `<option value="${c.id}" ${c.id === clientId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
    </select></div>` : `<input type="hidden" name="clientId" value="${user.id}">`}
    <div class="grid2">
      <div class="field"><label>Datum</label><input type="date" name="date" value="${dayOffset(0)}" required></div>
      <div class="field"><label>Název</label><input name="title" placeholder="např. Nohy"></div>
    </div>
    <div class="ex-head"><span>Cvik</span><span>Série</span><span>Opak.</span><span>kg</span><span></span></div>
    <div id="ex-rows">${exRow()}${exRow()}${exRow()}</div>
    <datalist id="ex-names">${knownExercises().map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <button type="button" class="btn small" data-action="ex-add">+ Další cvik</button>
    <div class="field" style="margin-top:12px"><label>Poznámka</label><textarea name="note" rows="3" placeholder="Jak se trénink cítil, co příště změnit…"></textarea></div>
    <button class="btn primary block">Uložit trénink</button>
  </form>`;
}

function calendarView(user) {
  const all = sessionsFor(user);
  const upcoming = all.filter(s => !isPast(s) && s.status !== 'cancelled' && s.status !== 'declined');
  const past = all.filter(s => isPast(s) || s.status === 'cancelled' || s.status === 'declined').reverse().slice(0, 10);
  const groups = {};
  upcoming.forEach(s => { (groups[s.start.split('T')[0]] ||= []).push(s); });
  const todayIso = dayOffset(0), tomorrow = dayOffset(1);
  const dayLabel = d => d === todayIso ? 'Dnes' : d === tomorrow ? 'Zítra' : `${dayName(d)} ${fmtDate(d)}`;
  return `${flashBox()}
    <div class="row"><h1>Termíny</h1><a class="btn primary small" href="#/session/new">${user.role === 'trainer' ? '+ Navrhnout' : '+ Požádat'}</a></div>
    ${Object.keys(groups).sort().map(d => `<div class="day-head">${dayLabel(d)}</div>${groups[d].map(s => sessionCard(s, user)).join('')}`).join('')
      || '<div class="empty">Žádné nadcházející termíny.</div>'}
    ${past.length ? `<h2>Historie</h2>${past.map(s => sessionCard(s, user)).join('')}` : ''}`;
}

function sessionForm(user, params) {
  const clients = user.role === 'trainer' ? clientsOf(user.id) : [];
  const defaultStart = `${dayOffset(1)}T17:00`;
  return `<h1>${user.role === 'trainer' ? 'Navrhnout termín' : 'Požádat o termín'}</h1>
  <p class="muted small">${user.role === 'trainer' ? 'Klient termín potvrdí nebo odmítne.' : `Trenér ${esc(userById(user.trainerId)?.name || '')} termín potvrdí nebo odmítne.`}</p>
  <form data-form="session">
    ${user.role === 'trainer' ? `<div class="field"><label>Klient</label><select name="clientId" required>
      ${clients.map(c => `<option value="${c.id}" ${c.id === params.client ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
    </select></div>` : ''}
    <div class="field"><label>Začátek</label><input type="datetime-local" name="start" value="${defaultStart}" required></div>
    <div class="grid2">
      <div class="field"><label>Délka</label><select name="duration">
        ${[30, 45, 60, 90, 120].map(m => `<option value="${m}" ${m === 60 ? 'selected' : ''}>${m} min</option>`).join('')}
      </select></div>
      <div class="field"><label>Místo</label><input name="place" value="Gym Centrum"></div>
    </div>
    <div class="field"><label>Zpráva</label><textarea name="note" rows="3" placeholder="např. Zaměříme se na techniku dřepu"></textarea></div>
    <button class="btn primary block">Odeslat návrh</button>
  </form>`;
}

function settingsView(user) {
  return `${flashBox()}
    <h1>Nastavení</h1>
    <div class="card"><p class="small muted">Přihlášen/a jako</p><strong>${esc(user.name)}</strong> · ${user.role === 'trainer' ? 'trenér' : 'klient'}
      <div class="btns"><button class="btn" data-action="logout">Přepnout uživatele</button></div></div>
    <h2>Data</h2>
    <div class="card stack">
      <p class="small muted">Data jsou zatím uložená jen v tomto prohlížeči. Zálohu si můžeš stáhnout a později nahrát zpět.</p>
      <div class="btns">
        <button class="btn" data-action="export">Stáhnout zálohu (JSON)</button>
        <label class="btn" style="margin:0;color:var(--text);font-size:16px">Nahrát zálohu<input type="file" accept="application/json" data-change="import" hidden></label>
      </div>
      <div class="btns"><button class="btn bad" data-action="reset">Obnovit ukázková data</button></div>
    </div>
    <p class="small muted" style="margin-top:16px">Posilka · prototyp v0.1</p>`;
}

// ---------- vykreslení ----------
function render() {
  const user = me();
  const app = document.getElementById('app');
  if (!user) { app.innerHTML = viewLogin(); window.scrollTo(0, 0); return; }
  const { parts, params } = parseRoute();
  const [page = '', a, b] = parts;
  const trainer = user.role === 'trainer';
  let body;
  switch (page) {
    case '': body = trainer ? trainerHome(user) : clientHome(user); break;
    case 'clients': body = trainer ? clientsList(user) : clientHome(user); break;
    case 'client-new': body = trainer ? clientNew() : clientHome(user); break;
    case 'client': body = clientDetail(user, a, b || 'overview'); break;
    case 'workouts': body = workoutsView(user); break;
    case 'workout': body = workoutForm(user, params); break;
    case 'progress': body = `${flashBox()}<h1>Můj pokrok</h1>${progressBlock(user.id)}`; break;
    case 'calendar': body = calendarView(user); break;
    case 'session': body = sessionForm(user, params); break;
    case 'settings': body = settingsView(user); break;
    default: body = '<div class="empty">Stránka nenalezena.</div>';
  }
  app.innerHTML = header(user) + `<main>${body}</main>` + nav(user, page);
}

// ---------- akce ----------
function setSessionStatus(id, status, msg) {
  const s = state.sessions.find(x => x.id === id);
  if (!s) return;
  s.status = status;
  save();
  const clash = status === 'confirmed' ? conflicts(s) : [];
  flash(clash.length ? `${msg} Pozor: termín se kryje s jiným potvrzeným tréninkem.` : msg, clash.length ? '' : 'ok');
  render();
}

const actions = {
  login: d => { state.currentUserId = d.id; save(); go('#/'); },
  logout: () => { state.currentUserId = null; save(); go('#/'); },
  'session-confirm': d => setSessionStatus(d.id, 'confirmed', 'Termín potvrzen.'),
  'session-decline': d => setSessionStatus(d.id, 'declined', 'Termín odmítnut.'),
  'session-cancel': d => setSessionStatus(d.id, 'cancelled', 'Termín zrušen.'),
  'workout-delete': (d, el) => {
    if (el.dataset.armed !== '1') { el.dataset.armed = '1'; el.textContent = 'Opravdu smazat?'; return; }
    state.workouts = state.workouts.filter(w => w.id !== d.id); save(); flash('Trénink smazán.', 'ok'); render();
  },
  'ex-add': () => document.getElementById('ex-rows').insertAdjacentHTML('beforeend', exRow()),
  'ex-remove': (d, el) => {
    const rows = document.querySelectorAll('#ex-rows .ex-row');
    if (rows.length > 1) el.closest('.ex-row').remove();
    else el.closest('.ex-row').querySelectorAll('input').forEach(i => { i.value = ''; });
  },
  export: () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `posilka-zaloha-${dayOffset(0)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  reset: (d, el) => {
    if (el.dataset.armed !== '1') { el.dataset.armed = '1'; el.textContent = 'Klikni znovu – data se přepíšou'; return; }
    const current = state.currentUserId;
    state = seed();
    state.currentUserId = userById(current) ? current : null;
    save(); flash('Ukázková data obnovena.', 'ok'); go('#/');
  },
};

const changes = {
  'pick-exercise': el => { ui.exercise[el.dataset.client] = el.value; render(); },
  import: el => {
    const file = el.files[0];
    if (!file) return;
    file.text().then(txt => {
      const data = JSON.parse(txt);
      if (!Array.isArray(data.users) || !Array.isArray(data.workouts) || !Array.isArray(data.sessions)) throw new Error('bad');
      data.measurements ||= []; data.plans ||= {};
      state = data; save(); flash('Záloha nahrána.', 'ok'); go('#/');
    }).catch(() => { flash('Soubor se nepodařilo načíst – není to záloha z Posilky.'); render(); });
  },
};

const forms = {
  'client-new': fd => {
    const user = me();
    const id = uid();
    state.users.push({
      id, role: 'client', trainerId: user.id,
      name: fd.get('name').trim(), goal: fd.get('goal').trim(), contact: fd.get('contact').trim()
    });
    save(); flash('Klient přidán.', 'ok'); go(`#/client/${id}`);
  },
  plan: (fd, f) => {
    const c = userById(f.dataset.client);
    if (!c || !canSeeClient(me(), c.id)) return;
    state.plans[c.id] = fd.get('plan').trim();
    c.goal = fd.get('goal').trim();
    save(); flash('Plán uložen.', 'ok'); render();
  },
  measurement: (fd, f) => {
    const clientId = f.dataset.client;
    if (!canSeeClient(me(), clientId)) return;
    const weight = num(fd.get('weight'));
    if (!weight) { flash('Zadej váhu v kg.'); render(); return; }
    state.measurements.push({ id: uid(), clientId, date: fd.get('date'), weight, note: '' });
    save(); flash('Měření uloženo.', 'ok'); render();
  },
  workout: fd => {
    const user = me();
    const clientId = fd.get('clientId');
    if (!canSeeClient(user, clientId)) return;
    const names = fd.getAll('ex_name'), sets = fd.getAll('ex_sets'), reps = fd.getAll('ex_reps'), weights = fd.getAll('ex_weight');
    const exercises = names.map((n, i) => ({
      name: n.trim(), sets: Math.round(num(sets[i])) || 1, reps: Math.round(num(reps[i])) || 1, weight: num(weights[i])
    })).filter(e => e.name);
    if (!exercises.length) { flash('Přidej aspoň jeden cvik.'); render(); return; }
    const before = personalRecords(clientId);
    state.workouts.push({
      id: uid(), clientId, date: fd.get('date'), title: fd.get('title').trim() || 'Trénink',
      note: fd.get('note').trim(), exercises, createdBy: user.id
    });
    save();
    const newPRs = exercises.filter(e => e.weight > 0 && (!before[e.name] || e.weight > before[e.name].weight)).map(e => e.name);
    flash(newPRs.length ? `Trénink uložen. 🏆 Nový rekord: ${newPRs.join(', ')}!` : 'Trénink uložen.', 'ok');
    go(user.role === 'trainer' ? `#/client/${clientId}/workouts` : '#/workouts');
  },
  session: fd => {
    const user = me();
    const clientId = user.role === 'trainer' ? fd.get('clientId') : user.id;
    const trainerId = user.role === 'trainer' ? user.id : user.trainerId;
    if (!clientId || !trainerId) return;
    const start = fd.get('start');
    if (!start || start < nowLocal()) { flash('Termín musí být v budoucnosti.'); render(); return; }
    const s = {
      id: uid(), trainerId, clientId, start, duration: Number(fd.get('duration')) || 60,
      place: fd.get('place').trim(), note: fd.get('note').trim(), status: 'proposed', proposedBy: user.id
    };
    state.sessions.push(s);
    save();
    const clash = conflicts(s);
    flash(clash.length ? 'Návrh odeslán. Pozor: v tu dobu už má trenér potvrzený jiný trénink.' : 'Návrh termínu odeslán.', clash.length ? '' : 'ok');
    go('#/calendar');
  },
};

// ---------- napojení událostí ----------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || !actions[el.dataset.action]) return;
  e.preventDefault();
  actions[el.dataset.action](el.dataset, el);
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]');
  if (el && changes[el.dataset.change]) changes[el.dataset.change](el);
});
document.addEventListener('submit', e => {
  const f = e.target;
  if (!f.dataset.form || !forms[f.dataset.form]) return;
  e.preventDefault();
  forms[f.dataset.form](new FormData(f), f);
});
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

render();
