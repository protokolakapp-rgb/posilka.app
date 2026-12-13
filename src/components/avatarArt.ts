/**
 * Kresba postavy ve stylu „sportovní plakát“ (ostré tvary, tvrdé stíny, bez obrysů) jako SVG text pro <SvgXml>.
 * Tělo se počítá z několika čísel podle stupně 1–5 (skutečný trénink), oblečení se ořízne podle těla,
 * forma (plná / normál / po pauze) mění výraz a pozadí. Čisté funkce bez Reactu – dají se testovat a vykreslit kdekoli.
 */
export type Form = 'fire' | 'normal' | 'rest';
export type ArtLook = { skin: string; hair: string; hair_color: string; beard: string; top: string; bg: string; acc: string; build?: string; face?: string };

const OR = '#FF5A1F'; const DK = '#1E1E1E'; const GOLD = '#E8B923'; const RED = '#E63946';
export const SKIN: Record<string, string> = {
  skin_1: '#F3D2B9', skin_2: '#E8B48C', skin_3: '#D59A6C', skin_4: '#B97A4E', skin_5: '#8C5634', skin_6: '#5E3722',
};
export const HAIR: Record<string, string> = {
  hc_black: '#1C1C1C', hc_brown: '#5A3A22', hc_auburn: '#8B4A2B', hc_blond: '#E5C16A', hc_red: '#C8552A', hc_grey: '#A3A3A3',
  hc_blue: '#3A7BD5', hc_pink: '#F06AA8', hc_green: '#3FB56B', hc_orange: OR, hc_purple: '#8E5BD8', hc_platinum: '#E9E1CF',
};
const FANCY = new Set(['#3A7BD5', '#F06AA8', '#3FB56B', OR, '#8E5BD8']);

/**
 * Stavba těla: jak moc rostou ramena, krk a paže se stupněm. build_v = původní „V“ (široká ramena),
 * build_even = vyrovnaná (výchozí), build_narrow = užší ramena. Svaly rostou u všech, jen jinými proporcemi.
 */
type Build = { sw: [number, number]; waist: [number, number]; arm: [number, number]; nw: [number, number]; trap: number; bic: number; pec: number };
const BUILDS: Record<string, Build> = {
  build_v: { sw: [15, 27], waist: [12.5, 15.5], arm: [5, 9], nw: [5, 7.8], trap: 4.5, bic: 2.6, pec: 1 },
  build_even: { sw: [14, 20.5], waist: [12.5, 15.5], arm: [4.6, 7.6], nw: [4.6, 6.2], trap: 1.6, bic: 1.9, pec: 0.55 },
  build_narrow: { sw: [13, 17.5], waist: [12.5, 14.5], arm: [4.3, 6.6], nw: [4.4, 5.6], trap: 0.6, bic: 1.4, pec: 0.3 },
};

/** Tvar obličeje: pravá polovina obrysu od temene po bradu (levá se zrcadlí) a tloušťka obočí */
type Face = { half: Pt[]; chin: number; brow: 'bold' | 'soft' };
const FACES: Record<string, Face> = {
  face_square: { half: [[50, 4.5], [60, 8.5], [62, 17], [62, 27], [57.5, 34.5], [50, 38]], chin: 38, brow: 'bold' },
  face_oval: { half: [[50, 4.5], [60, 8.5], [62, 17], [61.7, 24.5], [59.2, 30.8], [55, 35.4], [50, 37.2]], chin: 37.2, brow: 'soft' },
  face_round: { half: [[50, 4.5], [60, 8.5], [62.3, 16.5], [62.6, 24], [61.2, 30], [57, 34.8], [50, 36.8]], chin: 36.8, brow: 'soft' },
};

type Pt = [number, number];
const L = (a: number, b: number, t: number) => a + (b - a) * t;
const f = (n: number) => (Math.round(n * 100) / 100).toString();
export function shade(hex: string, k: number) {
  const v = [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))));
  return '#' + v.map(x => x.toString(16).padStart(2, '0').toUpperCase()).join('');
}
const P = (pts: Pt[]) => 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L') + ' Z';
const path = (pts: Pt[], fill: string, op?: number) => `<path d="${P(pts)}" fill="${fill}"${op !== undefined ? ` opacity="${op}"` : ''}/>`;
const mir = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [100 - x, y]);
const txt = (x: number, y: number, size: number, fill: string, s: string, weight = '900') =>
  `<text x="${f(x)}" y="${f(y)}" font-size="${size}" font-weight="${weight}" font-family="sans-serif" fill="${fill}" text-anchor="middle">${s}</text>`;
const circ = (cx: number, cy: number, r: number, fill: string, op?: number) =>
  `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="${fill}"${op !== undefined ? ` opacity="${op}"` : ''}/>`;
const clip = (id: string, pts: Pt[]) => `<clipPath id="${id}"><path d="${P(pts)}"/></clipPath>`;
const STRIPES = 'M-10 70 L70 -10 L85 -10 L5 70 Z M20 110 L110 20 L110 38 L38 110 Z';

type Geo = { uid: string; stage: number; t: number; sy: number; sw: number; arm: number; waist: number; nw: number; bic: number; torso: Pt[]; arms: Pt[][]; skin: string; pec: number };

// ---------------- vlasy a vousy ----------------
function hairBack(k: string, c: string) {
  const D = shade(c, 0.75);
  if (k === 'hair_long') return path([[36.5, 12], [34, 26], [33.5, 44], [37, 52], [44, 50], [50, 52], [56, 50], [63, 52], [66.5, 44], [66, 26], [63.5, 12], [50, 3]], D)
    + path([[50, 3], [63.5, 12], [66, 26], [66.5, 44], [63, 52], [57, 50], [60, 30]], shade(c, 0.62));
  if (k === 'hair_ponytail') return path([[58, 8], [66, 10], [70, 20], [69, 34], [66, 44], [64, 36], [64.5, 22], [61, 13]], D)
    + path([[66, 10], [70, 20], [69, 34], [66, 44], [67, 30], [67.5, 19]], shade(c, 0.5)) + path([[61.5, 11.5], [65.5, 10.5], [66.2, 13], [62, 14]], RED);
  if (k === 'hair_bun') return path([[43, 2.5], [45, -4], [50, -6.5], [55, -4], [57, 2.5], [50, 4]], D)
    + path([[50, -6.5], [55, -4], [57, 2.5], [51, 2]], shade(c, 0.5)) + path([[44, 2.2], [56, 2.2], [55.5, 3.8], [44.5, 3.8]], RED);
  if (k === 'hair_bob') return path([[36.5, 12], [34.6, 22], [34.8, 33], [38, 35.4], [44, 34], [56, 34], [62, 35.4], [65.2, 33], [65.4, 22], [63.5, 12], [50, 3]], D)
    + path([[50, 3], [63.5, 12], [65.4, 22], [65.2, 33], [62, 35.4], [57, 34], [58, 20]], shade(c, 0.62));
  if (k === 'hair_curly') return ([[38, 9, 5], [44, 3.6, 5.6], [50, 1.6, 6], [56, 3.6, 5.6], [62, 9, 5], [36.4, 16, 4.2], [63.6, 16, 4.2]] as [number, number, number][])
    .map(([x, y, rr], i) => circ(x, y, rr, i >= 3 && i !== 5 ? shade(c, 0.78) : c)).join('')
    + ([[41, 4, 1.6], [48, 0.2, 1.8]] as [number, number, number][]).map(([x, y, rr]) => circ(x, y, rr, shade(c, 1.3), 0.55)).join('');
  if (k === 'hair_braids') {
    let b = path([[36.5, 12], [35.8, 26], [40, 28.5], [60, 28.5], [64.2, 26], [63.5, 12], [50, 3]], D);
    for (const side of [-1, 1]) {
      const x0 = 50 + side * 11.4; const x1 = 50 + side * 12.6;
      for (let i = 0; i < 7; i++) {
        const y = 28 + i * 4.2; const x = L(x0, x1, i / 6);
        b += path([[x - 2.7, y], [x, y - 2.5], [x + 2.7, y], [x, y + 2.5]], i % 2 ? shade(c, side > 0 ? 0.62 : 0.8) : (side > 0 ? D : c));
      }
      const ye = 28 + 7 * 4.2 - 1.6; const xe = x1;
      b += path([[xe - 1.6, ye - 0.6], [xe + 1.6, ye - 0.6], [xe + 1.4, ye + 1.2], [xe - 1.4, ye + 1.2]], RED)
        + path([[xe - 1.8, ye + 1.2], [xe + 1.8, ye + 1.2], [xe + 0.8, ye + 4.6], [xe - 0.8, ye + 4.6]], side > 0 ? D : c);
    }
    return b;
  }
  if (k === 'hair_afro') return path([[33, 26], [30, 16], [31.5, 5], [38, -3], [50, -6], [62, -3], [68.5, 5], [70, 16], [67, 26], [62, 24], [38, 24]], c)
    + path([[50, -6], [62, -3], [68.5, 5], [70, 16], [67, 26], [62, 24], [63, 10], [56, -1]], shade(c, 0.72))
    + ([[36, 4], [42, -2], [33, 14], [47, -4]] as Pt[]).map(([x, y]) => path([[x, y], [x + 3, y - 1], [x + 2, y + 2]], shade(c, 1.3), 0.6)).join('');
  return '';
}

function hairFront(k: string, c: string, skin: string) {
  const D = shade(c, 0.7); const H = shade(c, 1.35);
  switch (k) {
    case 'hair_none': return path([[44, 6.5], [52, 5.4], [49, 7.6], [44.5, 8.4]], shade(skin, 1.12)) + path([[38.2, 15], [39.2, 9.5], [40.5, 15]], shade(skin, 0.8), 0.6);
    case 'hair_buzz': return path([[37.9, 17.2], [38.4, 9.5], [44, 5.2], [50, 4.2], [56, 5.2], [61.6, 9.5], [62.1, 17.2], [60.5, 12.8], [55, 11.6], [50, 12.2], [45, 11.6], [39.5, 12.8]], c, 0.82)
      + path([[50, 4.2], [56, 5.2], [61.6, 9.5], [62.1, 17.2], [60.5, 12.8], [55, 11.6], [53, 7]], D, 0.7);
    case 'hair_long': return path([[37.6, 26], [37.2, 12], [41, 5], [50, 2.6], [59, 5], [62.8, 12], [62.4, 26], [60.6, 16], [57, 11.5], [51, 10.2], [46.5, 13.8], [41, 13.2], [39.2, 17]], c)
      + path([[51, 10.2], [57, 11.5], [60.6, 16], [62.4, 26], [62.8, 12], [59, 5], [52.5, 4]], D)
      + path([[42, 5.6], [49, 3.4], [45, 7.4], [41.5, 9.5]], H) + path([[46.5, 13.8], [51, 10.2], [49.5, 12.8]], D);
    case 'hair_bob': return path([[35.8, 31], [36.4, 12], [41, 4.6], [50, 2.4], [59, 4.6], [63.6, 12], [64.2, 31], [60.2, 31.4], [60.4, 17.5], [57, 13.6], [50, 14.4], [43, 13.6], [39.6, 17.5], [39.8, 31.4]], c)
      + path([[50, 2.4], [59, 4.6], [63.6, 12], [64.2, 31], [60.2, 31.4], [60.4, 17.5], [57, 13.6], [52, 14.2], [54, 6]], D)
      + path([[42, 6], [48, 3.8], [44.5, 8]], H, 0.8);
    case 'hair_curly': return path([[37.8, 17], [38.4, 9], [44, 5], [50, 4], [56, 5], [61.6, 9], [62.2, 17], [60.4, 13], [55.5, 11.6], [50, 12.4], [44.5, 11.6], [39.6, 13]], c)
      + ([41, 45.5, 50, 54.5, 59] as number[]).map((x, i) => circ(x, i === 0 || i === 4 ? 12.2 : 11.4, 2.3, i >= 3 ? D : c)).join('')
      + circ(43, 7, 1.4, H, 0.6) + circ(48.5, 6, 1.2, H, 0.6);
    case 'hair_sidepart': return path([[37.8, 17.5], [38.4, 8.5], [43, 3.6], [50, 2.6], [57.5, 3.6], [62, 8.5], [62.3, 17.5], [60.8, 12.5], [56, 9.4], [47, 8.6], [41.2, 11.6], [39.4, 14.2]], c)
      + path([[56, 9.4], [60.8, 12.5], [62.3, 17.5], [62, 8.5], [57.5, 3.6]], D)
      + path([[43.6, 3.8], [44.6, 3.6], [42.6, 9.6], [41.8, 9.8]], D) + path([[47, 5], [56, 4.8], [50, 7]], H, 0.7);
    case 'hair_braids':
    case 'hair_ponytail':
    case 'hair_bun': return path([[37.8, 17], [38.4, 9], [43, 4], [50, 2.8], [57, 4], [61.6, 9], [62.2, 17], [60.6, 12.4], [56, 9.6], [50, 9], [44, 9.6], [39.4, 12.4]], c)
      + path([[50, 2.8], [57, 4], [61.6, 9], [62.2, 17], [60.6, 12.4], [56, 9.6], [51.5, 5]], D)
      + [42.5, 46.5].map(x => path([[x, 9.4], [x + 1, 3.6], [x + 1.8, 9.2]], H, 0.55)).join('');
    case 'hair_afro': return path([[37.6, 17], [38, 10], [44, 8.2], [50, 9], [56, 8.2], [62, 10], [62.4, 17], [60, 13], [55, 11.6], [50, 12.4], [45, 11.6], [40, 13]], c)
      + path([[56, 8.2], [62, 10], [62.4, 17], [60, 13], [55, 11.6]], D);
    case 'hair_mohawk': return path([[37.9, 17.2], [38.4, 9.5], [44, 5.2], [56, 5.2], [61.6, 9.5], [62.1, 17.2], [60.5, 12.8], [50, 12], [39.5, 12.8]], c, 0.35)
      + path([[45.5, 12.4], [45, 4], [44, -3], [47.5, 1.5], [49, -6], [51, 0.5], [54, -4.5], [54.5, 3], [56, -1], [54.5, 12.4]], c)
      + path([[50, 12.4], [51, 0.5], [54, -4.5], [54.5, 3], [56, -1], [54.5, 12.4]], D) + path([[45.4, 6], [44, -3], [47.5, 1.5]], H, 0.7);
    default: // hair_short
      return path([[37.8, 17.5], [38.6, 8], [44.5, 3.2], [53.5, 2.4], [60, 5], [62.4, 12], [62.2, 17.5], [60.6, 12.2], [55, 10.8], [48.5, 12.2], [42.5, 11], [39.4, 13]], c)
        + path([[44.5, 3.2], [53.5, 2.4], [60, 5], [54, 4.4], [48, 5.2]], H)
        + path([[55, 10.8], [60.6, 12.2], [62.2, 17.5], [62.4, 12], [60, 5]], D);
  }
}

function beardSvg(k: string, c: string) {
  const D = shade(c, 0.7);
  if (k === 'beard_stubble') return path([[38, 22], [39.4, 27.5], [42.5, 34.5], [50, 38], [57.5, 34.5], [60.6, 27.5], [62, 22], [60, 29], [55, 31.5], [50, 30.2], [45, 31.5], [40, 29]], c, 0.28)
    + path([[45.8, 30.2], [50, 29.4], [54.2, 30.2], [53, 31], [47, 31]], c, 0.4);
  if (k === 'beard_mustache') return path([[45, 31.2], [46.5, 29.4], [50, 29.6], [53.5, 29.4], [55, 31.2], [56.6, 33.6], [53.6, 31.4], [50, 31], [46.4, 31.4], [43.4, 33.6]], c)
    + path([[50, 29.6], [53.5, 29.4], [55, 31.2], [56.6, 33.6], [53.6, 31.4], [50, 31]], D);
  if (k === 'beard_full') return path([[37.9, 21], [38.6, 27], [41.5, 35], [46, 40.5], [50, 42], [54, 40.5], [58.5, 35], [61.4, 27], [62.1, 21], [60, 27.6], [56.4, 30.2], [55.2, 33.6], [50, 35], [44.8, 33.6], [43.6, 30.2], [40, 27.6]], c)
    + path([[50, 35], [55.2, 33.6], [56.4, 30.2], [60, 27.6], [62.1, 21], [61.4, 27], [58.5, 35], [54, 40.5], [50, 42], [52, 37]], D)
    + path([[45, 31.2], [46.5, 29.2], [50, 29.4], [53.5, 29.2], [55, 31.2], [53.5, 30.8], [50, 30.6], [46.5, 30.8]], c)
    + path([[43, 36], [45, 35.2], [44.2, 38.4]], shade(c, 1.35), 0.5);
  return '';
}

// ---------------- oblečení ----------------
function topSvg(k: string, G: Geo): [string, string] {
  const { uid: u, sy, sw, arm, waist, nw, stage: st, t } = G;
  const out: string[] = [`<defs>${clip(u + 't', G.torso)}${clip(u + 'a0', G.arms[0])}${clip(u + 'a1', G.arms[1])}</defs>`];
  const after: string[] = [];
  const torso = (fill: string) => out.push(`<g clip-path="url(#${u}t)"><rect x="0" y="${f(sy - 12)}" width="100" height="120" fill="${fill}"/>${path([[53, sy - 12], [100, sy - 12], [100, 101], [57, 101]], '#000', 0.2)}</g>`);
  const sleeves = (fill: string, length: number, hem?: string, extra?: string) => {
    for (const i of [0, 1]) {
      const h = hem && length < 50 ? `<rect x="0" y="${f(sy + length - 1.6)}" width="100" height="1.6" fill="${hem}"/>` : '';
      out.push(`<g clip-path="url(#${u}a${i})"><rect x="0" y="${f(sy - 12)}" width="100" height="${f(length + 12)}" fill="${fill}"/>`
        + `<rect x="0" y="${f(sy - 12)}" width="100" height="${f(length + 12)}" fill="#000" opacity="${i ? 0.22 : 0.06}"/>${h}${extra ?? ''}</g>`);
    }
  };
  const muscles = (op0: number) => {
    const op = op0 * G.pec;
    if (st < 3 || op < 0.04) return;
    const d = (st - 3) / 2;
    for (const s of [-1, 1]) out.push(path([[50 + s, sy + 13], [50 + s * L(9, 13, d), sy + 14 - d], [50 + s * L(10, 14.5, d), sy + 11.5], [50 + s * 8, sy + 16 + d], [50 + s, sy + 15.5]], '#000', op));
  };
  const crew = (c: string) => after.push(path([[50 - nw - 2.2, sy - 5.5], [50 - nw - 0.6, sy - 5.6], [50, sy + 0.6], [50 + nw + 0.6, sy - 5.6], [50 + nw + 2.2, sy - 5.5], [50, sy + 2.6]], c));
  const vneck = (c: string, depth = 9) => {
    after.push(path([[50 - nw - 1.6, sy - 5.6], [50 + nw + 1.6, sy - 5.6], [50, sy + depth]], G.skin));
    after.push(path([[50 - nw - 2.4, sy - 5.6], [50 - nw - 1, sy - 5.6], [50, sy + depth - 1.6], [50 + nw + 1, sy - 5.6], [50 + nw + 2.4, sy - 5.6], [50, sy + depth + 0.6]], c));
  };
  const short = L(13, 11, t);

  if (['top_tee', 'top_white', 'top_posilka', 'top_end', 'top_nut'].includes(k) || !TOP_KEYS.has(k)) {
    const c = ({ top_white: '#F2F2F2', top_posilka: DK, top_end: '#56A8F5', top_nut: '#F2F2F2' } as Record<string, string>)[k] ?? '#9DA3AA';
    sleeves(c, short, shade(c, 0.8));
    torso(c); muscles(0.18);
    crew(k === 'top_posilka' ? OR : shade(c, 0.8));
    if (k === 'top_posilka') out.push(`<circle cx="50" cy="${f(sy + 24)}" r="6.5" fill="${OR}"/>` + txt(50, sy + 27.6, 9.5, DK, 'P'));
    if (k === 'top_end') out.push(`<g clip-path="url(#${u}t)">${path([[30, sy + 34], [72, sy + 6], [74, sy + 11], [32, sy + 40]], '#FFFFFF', 0.92)}</g>`);
    if (k === 'top_nut') {
      out.push(path([[42, sy + 7], [58, sy + 7], [50 + waist - 1, 101], [50 - waist + 1, 101]], '#2FA84F') + path([[50, sy + 7], [58, sy + 7], [50 + waist - 1, 101], [52, 101]], '#000', 0.18));
      out.push(path([[44.5, sy + 30], [55.5, sy + 30], [55, sy + 38], [45, sy + 38]], '#25883F'));
      after.push(path([[42, sy + 7.5], [50 - nw - 0.8, sy - 5.5], [50 - nw + 0.6, sy - 5.5], [43.4, sy + 7.5]], '#2FA84F'));
      after.push(path([[58, sy + 7.5], [50 + nw + 0.8, sy - 5.5], [50 + nw - 0.6, sy - 5.5], [56.6, sy + 7.5]], '#2FA84F'));
    }
  } else if (k === 'top_polo' || k === 'top_stripes') {
    const c = k === 'top_polo' ? '#24406E' : '#F4F4F2';
    const navy = '#23395B';
    const band = k === 'top_stripes' ? [0, 6, 12].map(o => `<rect x="0" y="${f(sy + 3 + o)}" width="100" height="2.2" fill="${navy}"/>`).join('') : '';
    sleeves(c, short, shade(c, 0.8), band);
    torso(c);
    if (k === 'top_stripes') out.push(`<g clip-path="url(#${u}t)">${Array.from({ length: 9 }, (_, i) => `<rect x="0" y="${f(sy + 3 + i * 6)}" width="100" height="2.4" fill="${navy}"/>`).join('')}</g>`);
    muscles(0.16);
    if (k === 'top_polo') {
      vneck(shade(c, 0.8), 5);
      out.push(path([[48.6, sy + 4], [51.4, sy + 4], [51.4, sy + 13], [48.6, sy + 13]], shade(c, 0.82)) + `<circle cx="50" cy="${f(sy + 7)}" r="0.7" fill="#FFFFFF"/><circle cx="50" cy="${f(sy + 10.5)}" r="0.7" fill="#FFFFFF"/>`);
      after.push(path([[50 - nw - 2.6, sy - 6.4], [49, sy + 3.6], [50 - nw - 5.2, sy - 0.6]], shade(c, 1.25)) + path([[50 + nw + 2.6, sy - 6.4], [51, sy + 3.6], [50 + nw + 5.2, sy - 0.6]], shade(c, 1.05)));
    } else crew(navy);
  } else if (k === 'top_jersey' || k === 'top_gold') {
    const c = k === 'top_jersey' ? OR : GOLD;
    sleeves(c, short, k === 'top_jersey' ? DK : '#FFF3C4');
    torso(c);
    if (k === 'top_gold') out.push(`<g clip-path="url(#${u}t)">${path([[26, 101], [40, sy + 10], [43, sy + 10], [29, 101]], '#FFF3C4')}${path([[31, 101], [44, sy + 12], [46.5, sy + 12], [34, 101]], '#FFF3C4')}</g>`);
    muscles(0.18);
    vneck(k === 'top_jersey' ? DK : '#FFF3C4');
    out.push(txt(50, sy + 30, 15, DK, k === 'top_jersey' ? '7' : '1'));
  } else if (k === 'top_dis') {
    const c = '#5B6B3A';
    sleeves(c, short, shade(c, 0.78)); torso(c); muscles(0.2);
    for (const s of [-1, 1]) {
      out.push(path([[50 + s * 4, sy + 9], [50 + s * 11, sy + 9], [50 + s * 11, sy + 17], [50 + s * 4, sy + 17]], shade(c, 0.85)));
      out.push(path([[50 + s * 4, sy + 9], [50 + s * 11, sy + 9], [50 + s * 11, sy + 11.5], [50 + s * 4, sy + 11.5]], shade(c, 0.7)));
    }
    out.push(path([[49, sy + 2], [51, sy + 2], [51, 101], [49, 101]], shade(c, 0.8)));
    for (const y of [8, 18, 28, 38]) out.push(`<circle cx="50" cy="${f(sy + y)}" r="0.9" fill="${GOLD}"/>`);
    vneck(shade(c, 0.75), 6);
    after.push(path([[50 - nw - 2.6, sy - 6.4], [49, sy + 4], [50 - nw - 5, sy - 1]], shade(c, 0.88)) + path([[50 + nw + 2.6, sy - 6.4], [51, sy + 4], [50 + nw + 5, sy - 1]], shade(c, 0.7)));
  } else if (['top_hoodie', 'top_con', 'top_jacket', 'top_kimono', 'top_track', 'top_rash'].includes(k)) {
    const c = ({ top_hoodie: OR, top_con: DK, top_jacket: '#2E5AAC', top_kimono: '#F4F1EA', top_track: '#1F8A5B', top_rash: '#22252B' } as Record<string, string>)[k];
    const zip = k === 'top_jacket' || k === 'top_track';
    const stripes = k === 'top_rash' ? `<rect x="0" y="${f(sy + 13)}" width="100" height="1.8" fill="${OR}"/>` : zip ? path([[0, sy + 4], [100, sy + 4], [100, sy + 5.4], [0, sy + 5.4]], '#FFFFFF') + path([[0, sy + 7], [100, sy + 7], [100, sy + 8.4], [0, sy + 8.4]], '#FFFFFF') : '';
    sleeves(c, 120, undefined, stripes); torso(c); muscles(0.15);
    if (k === 'top_hoodie' || k === 'top_con') {
      out.push(path([[50 - waist + 3, 101], [41, sy + 34], [59, sy + 34], [50 + waist - 3, 101]], shade(c, 0.85)));
      out.push(path([[41, sy + 34], [59, sy + 34], [58, sy + 36], [42, sy + 36]], shade(c, 0.7)));
      after.push(path([[50 - nw - 6, sy - 4], [50 - nw - 1, sy - 7.5], [50, sy - 2], [50 + nw + 1, sy - 7.5], [50 + nw + 6, sy - 4], [50 + nw + 2, sy + 4], [50, sy + 6], [50 - nw - 2, sy + 4]], shade(c, 0.8))
        + path([[50 - nw - 1, sy - 6.5], [50, sy - 1], [50 + nw + 1, sy - 6.5], [50 + nw - 1, sy - 3], [50, sy + 2.4], [50 - nw + 1, sy - 3]], shade(c, 0.55)));
      after.push(path([[46, sy + 3], [46.8, sy + 3], [46.6, sy + 13], [45.8, sy + 13]], '#FFFFFF') + path([[54, sy + 3], [53.2, sy + 3], [53.4, sy + 13], [54.2, sy + 13]], '#FFFFFF'));
      if (k === 'top_con') {
        const fy = sy + 22;
        out.push(path([[50, fy - 9], [55, fy - 1], [53.5, fy + 5], [50, fy + 6.5], [46.5, fy + 5], [45, fy - 2], [48, fy + 1], [49, fy - 4]], OR));
        out.push(path([[50.5, fy - 2], [52.5, fy + 2.5], [50, fy + 5], [48, fy + 3]], GOLD));
      }
    }
    if (zip) {
      out.push(path([[49.4, sy + 2], [50.6, sy + 2], [50.6, 101], [49.4, 101]], '#C9CDD2'));
      after.push(path([[50 - nw - 2.6, sy - 7], [50 - nw - 0.6, sy - 7.4], [49, sy + 3], [47, sy + 3]], shade(c, 0.68)) + path([[50 + nw + 2.6, sy - 7], [50 + nw + 0.6, sy - 7.4], [51, sy + 3], [53, sy + 3]], shade(c, 0.52)));
    }
    if (k === 'top_rash') {
      out.push(`<g clip-path="url(#${u}t)">${path([[50 - sw + 1, sy + 4], [50 - sw + 4.6, sy + 4], [50 - waist + 3.4, 101], [50 - waist - 0.5, 101]], OR)}${path([[50 + sw - 1, sy + 4], [50 + sw - 4.6, sy + 4], [50 + waist - 3.4, 101], [50 + waist + 0.5, 101]], shade(OR, 0.75))}</g>`);
      crew(OR);
    }
    if (k === 'top_kimono') {
      out.push(path([[50 - nw - 1, sy - 5], [50 - nw + 2, sy - 5], [50 + waist, 92], [50 + waist - 4, 92]], shade(c, 0.82)));
      out.push(path([[50 + nw + 1, sy - 5], [50 + nw - 2, sy - 5], [48, sy + 20], [46.5, sy + 17]], shade(c, 0.7)));
      after.push(path([[50 - nw - 1, sy - 5.6], [50 + nw + 1, sy - 5.6], [49, sy + 17]], G.skin));
      out.push(path([[50 - waist - 2, 93], [50 + waist + 2, 93], [50 + waist + 2, 98.5], [50 - waist - 2, 98.5]], DK));
    }
  } else { // top_tank, top_str
    const c = k === 'top_tank' ? DK : '#D7263D';
    const tk = sw * (k === 'top_tank' ? 0.6 : 0.5); const strap = k === 'top_tank' ? 2.4 : 1.6;
    const vy = sy + L(19, 16, t);
    const tank: Pt[] = [[50 - tk, sy + 3], [50 - tk + strap, sy + 3], [50, vy], [50 + tk - strap, sy + 3], [50 + tk, sy + 3],
      [50 + sw - arm * 0.5, sy + 17], [50 + waist + 0.5, 101], [50 - waist - 0.5, 101], [50 - sw + arm * 0.5, sy + 17]];
    out.push(`<g clip-path="url(#${u}t)">${path(tank, c)}${path([[53, sy + 20], [50 + sw - arm * 0.5, sy + 17], [50 + waist + 0.5, 101], [56, 101]], '#000', 0.3)}</g>`);
    out.push(path([[50 - tk + strap, sy + 3], [50, vy], [50 + tk - strap, sy + 3], [50 + tk - strap / 2, sy + 3], [50, vy + 1.5], [50 - tk + strap / 2, sy + 3]], k === 'top_tank' ? OR : '#8E1424'));
    if (st >= 3) {
      const d = (st - 3) / 2;
      if (G.pec > 0.2) for (const s of [-1, 1]) out.push(path([[50 + s, sy + 21], [50 + s * L(9, 13, d), sy + 22 - d], [50 + s * L(10, 14.5, d), sy + 19.5], [50 + s * 8, sy + 24 + d], [50 + s, sy + 23.5]], '#000', 0.45 * G.pec));
      if (st >= 4) for (const y of [sy + 30, sy + 37, sy + 44]) out.push(path([[46.5, y], [49.2, y - 0.5], [49.2, y + 4.5], [46.8, y + 4.8]], '#000', 0.3) + path([[53.5, y], [50.8, y - 0.5], [50.8, y + 4.5], [53.2, y + 4.8]], '#000', 0.3));
    }
    if (k === 'top_str') out.push(path([[50 - waist - 1.5, 92], [50 + waist + 1.5, 92], [50 + waist + 1.5, 99], [50 - waist - 1.5, 99]], DK) + path([[46, 92.6], [54, 92.6], [54, 98.4], [46, 98.4]], GOLD) + path([[47.6, 94], [52.4, 94], [52.4, 97], [47.6, 97]], DK));
  }
  return [out.join(''), after.join('')];
}
const TOP_KEYS = new Set(['top_polo', 'top_stripes', 'top_track', 'top_rash', 'top_tee', 'top_white', 'top_tank', 'top_hoodie', 'top_jacket', 'top_jersey', 'top_kimono', 'top_posilka', 'top_gold', 'top_str', 'top_end', 'top_dis', 'top_nut', 'top_con']);

// ---------------- doplňky ----------------
function accSvg(k: string, G: Geo): [string, string] {
  const { sy, nw } = G; const chest: string[] = []; const head: string[] = [];
  switch (k) {
    case 'acc_headband':
      head.push(path([[37.6, 13.2], [44, 11.2], [56, 11.2], [62.4, 13.2], [62.4, 16], [56, 14.2], [44, 14.2], [37.6, 16]], RED) + path([[56, 11.2], [62.4, 13.2], [62.4, 16], [56, 14.2]], '#B02531'));
      head.push(path([[37.8, 14.2], [34.6, 17.5], [35.4, 20.5], [38, 16.4]], RED)); break;
    case 'acc_glasses': case 'acc_sunglasses': {
      const sun = k === 'acc_sunglasses';
      for (const cx of [44.4, 55.6]) {
        head.push(path([[cx - 4.2, 19.4], [cx + 4.2, 19.4], [cx + 3.6, 24], [cx - 3.6, 24]], DK));
        head.push(path([[cx - 3.3, 20.2], [cx + 3.3, 20.2], [cx + 2.8, 23.2], [cx - 2.8, 23.2]], sun ? DK : '#BFE3F2', sun ? undefined : 0.85));
        head.push(path([[cx - 2.6, 20.6], [cx - 0.8, 20.6], [cx - 2.2, 22.6]], '#FFFFFF', 0.6));
      }
      head.push(path([[48.6, 20.4], [51.4, 20.4], [51.4, 21.4], [48.6, 21.4]], DK) + path([[37.8, 20], [40.2, 19.6], [40.2, 20.6], [37.8, 21]], DK) + path([[62.2, 20], [59.8, 19.6], [59.8, 20.6], [62.2, 21]], DK));
      break;
    }
    case 'acc_cap':
      head.push(path([[37, 15], [37.8, 7.5], [43.5, 2.4], [50, 1.6], [56.5, 2.4], [62.2, 7.5], [63, 15], [50, 13.4]], OR));
      head.push(path([[50, 1.6], [56.5, 2.4], [62.2, 7.5], [63, 15], [55, 13.8], [53, 6]], '#C8431A'));
      head.push(path([[36.6, 13.6], [50, 11.8], [63.4, 13.6], [62, 17.2], [50, 15.6], [38, 17.2]], DK) + path([[48.5, 2], [51.5, 2], [51, 3.2], [49, 3.2]], DK));
      head.push(path([[46, 6.5], [54, 6.5], [54, 10.5], [46, 10.5]], '#FFFFFF') + txt(50, 10.1, 4, DK, 'P')); break;
    case 'acc_headphones':
      head.push(path([[35.6, 19], [36, 9], [42, 2.6], [50, 1], [58, 2.6], [64, 9], [64.4, 19], [62.4, 19], [62, 10], [57, 4.6], [50, 3.2], [43, 4.6], [38, 10], [37.6, 19]], DK));
      head.push(path([[33, 17], [37.6, 16], [37.6, 27], [33, 26]], OR) + path([[36.6, 17.4], [37.6, 17.2], [37.6, 26], [36.6, 25.6]], DK));
      head.push(path([[62.4, 17], [67, 16], [67, 27], [62.4, 26]], '#C8431A') + path([[62.4, 17.4], [63.4, 17.2], [63.4, 26], [62.4, 25.6]], DK)); break;
    case 'acc_beanie': {
      const c = '#3A4B6B';
      head.push(path([[37.2, 16], [37.4, 8], [42, 2.4], [50, 0.6], [58, 2.4], [62.6, 8], [62.8, 16]], c) + path([[50, 0.6], [58, 2.4], [62.6, 8], [62.8, 16], [53, 16], [54, 5]], shade(c, 0.75)));
      head.push(path([[36.6, 12.4], [63.4, 12.4], [63.6, 17.2], [36.4, 17.2]], shade(c, 1.25)) + [40, 44, 48, 52, 56, 60].map(x => path([[x, 12.8], [x + 0.9, 12.8], [x + 0.9, 16.8], [x, 16.8]], shade(c, 0.95), 0.7)).join(''));
      head.push(circ(50, -0.6, 3.2, '#F4F4F4') + circ(51.2, 0.4, 2, '#D9DCE0'));
      break;
    }
    case 'acc_earrings':
      for (const x of [36.4, 63.6]) head.push(`<circle cx="${x}" cy="27.2" r="1.7" fill="none" stroke="${GOLD}" stroke-width="0.9"/>`);
      break;
    case 'acc_crown':
      head.push(path([[40, 6], [40, -4], [44.5, 1], [50, -7], [55.5, 1], [60, -4], [60, 6]], GOLD) + path([[50, -7], [55.5, 1], [60, -4], [60, 6], [50, 6]], '#C99A12'));
      head.push(path([[40, 3.6], [60, 3.6], [60, 6], [40, 6]], '#C99A12') + path([[48.6, 0.4], [51.4, 0.4], [51.4, 3], [48.6, 3]], RED) + path([[42, 1.6], [43.6, 1.6], [43.6, 3], [42, 3]], '#3A7BD5') + path([[56.4, 1.6], [58, 1.6], [58, 3], [56.4, 3]], '#3FB56B')); break;
    case 'acc_nut':
      head.push(path([[38, 9], [36, 0], [40, -6], [46, -8], [50, -6], [54, -8], [60, -6], [64, 0], [62, 9]], '#F7F7F7') + path([[50, -6], [54, -8], [60, -6], [64, 0], [62, 9], [52, 9]], '#D9DCE0'));
      head.push(path([[37.6, 7.6], [62.4, 7.6], [62.4, 12], [37.6, 12]], '#FFFFFF') + path([[52, 7.6], [62.4, 7.6], [62.4, 12], [52, 12]], '#D9DCE0')); break;
    case 'acc_medal': case 'acc_chain': case 'acc_str': case 'acc_dis': {
      const cord = ({ acc_medal: [RED, '#2E5AAC'], acc_chain: [GOLD, '#C99A12'], acc_str: ['#B8BCC2', '#8E939A'], acc_dis: ['#6C5CE7', '#4B3DB5'] } as Record<string, string[]>)[k];
      const y2 = sy + (k === 'acc_medal' ? 16 : 12);
      chest.push(path([[50 - nw - 1.2, sy - 5.4], [50 - nw + 0.6, sy - 5.6], [50, y2 - 1], [50 + nw - 0.6, sy - 5.6], [50 + nw + 1.2, sy - 5.4], [50, y2 + 0.8]], cord[0]));
      chest.push(path([[50, y2 - 1], [50 + nw - 0.6, sy - 5.6], [50 + nw + 1.2, sy - 5.4], [50, y2 + 0.8]], cord[1]));
      if (k === 'acc_medal') chest.push(path([[50, y2 - 1], [54.6, y2 + 2], [54.6, y2 + 7.2], [50, y2 + 10.2], [45.4, y2 + 7.2], [45.4, y2 + 2]], GOLD) + path([[50, y2 - 1], [54.6, y2 + 2], [54.6, y2 + 7.2], [50, y2 + 10.2]], '#C99A12') + txt(50, y2 + 7, 5.5, '#7A5A00', '1'));
      if (k === 'acc_chain') chest.push(path([[50, y2 - 1.4], [53.6, y2 + 1.2], [50, y2 + 6], [46.4, y2 + 1.2]], GOLD) + path([[50, y2 - 1.4], [53.6, y2 + 1.2], [50, y2 + 6]], '#C99A12'));
      if (k === 'acc_str') chest.push(path([[45, y2 + 1.4], [55, y2 + 1.4], [55, y2 + 2.8], [45, y2 + 2.8]], '#8E939A') + path([[43, y2 - 1.2], [46, y2 - 1.2], [46, y2 + 5.4], [43, y2 + 5.4]], DK) + path([[54, y2 - 1.2], [57, y2 - 1.2], [57, y2 + 5.4], [54, y2 + 5.4]], DK));
      if (k === 'acc_dis') chest.push(path([[47, y2 - 0.6], [55, y2 - 0.6], [55, y2 + 4], [49, y2 + 4], [47, y2 + 2]], '#C9CDD2') + path([[51, y2 - 0.6], [55, y2 - 0.6], [55, y2 + 4], [51, y2 + 4]], '#9DA3AA') + path([[48.6, y2 + 1], [50.2, y2 + 1], [50.2, y2 + 2.6], [48.6, y2 + 2.6]], DK));
      break;
    }
    case 'acc_gloves': {
      // boxerské rukavice pověšené na tkaničkách kolem krku
      const gl = [[44, sy + 13, -1], [56.4, sy + 16, 1]] as [number, number, number][];
      for (const [x, y] of gl) chest.push(path([[x < 50 ? 50 - nw : 50 + nw, sy - 5.4], [x < 50 ? 50 - nw + 0.9 : 50 + nw - 0.9, sy - 5.6], [x + 0.5, y - 4.8], [x - 0.4, y - 4.8]], '#F2F2F2'));
      for (const [x, y, sd] of gl) {
        const c = sd < 0 ? '#D7263D' : '#B01E30';
        chest.push(path([[x - 4, y - 3], [x - 1, y - 5.4], [x + 3, y - 5], [x + 4.6, y - 1.6], [x + 4.4, y + 3], [x + 2, y + 5], [x - 2.6, y + 5], [x - 4.4, y + 2]], c)
          + path([[x - 4.4 * sd, y - 1], [x - 6 * sd, y + 0.5], [x - 5.4 * sd, y + 3], [x - 3.6 * sd, y + 2.6]], shade(c, 0.85))
          + path([[x - 3.4, y + 5], [x + 2.6, y + 5], [x + 2.4, y + 8], [x - 3, y + 8]], '#F2F2F2')
          + path([[x - 1.6, y - 3.6], [x + 1.6, y - 3.8], [x + 0.4, y - 1.8]], '#FFFFFF', 0.45));
      }
      break;
    }
    case 'acc_towel': {
      // ručník přes levé rameno
      const { sw } = G;
      chest.push(path([[50 - nw - 0.6, sy - 6.2], [50 - nw - 5, sy - 6.8], [50 - sw - 1.2, sy + 1], [50 - sw + 0.6, sy + 23], [50 - sw + 7.4, sy + 23], [50 - nw - 0.2, sy + 2.4]], '#F4F4F4'));
      chest.push(path([[50 - sw + 0.4, sy + 17.4], [50 - sw + 7.4, sy + 17.4], [50 - sw + 7.4, sy + 19.6], [50 - sw + 0.5, sy + 19.6]], OR));
      chest.push(path([[50 - nw - 0.2, sy + 2.4], [50 - sw + 7.4, sy + 23], [50 - sw + 4.6, sy + 23], [50 - nw - 2.4, sy + 1]], '#D9DCE0'));
      break;
    }
    case 'acc_end': {
      const y = sy + 16;
      chest.push(path([[41, y], [59, y], [59, y + 12], [41, y + 12]], '#FFFFFF') + path([[41, y], [59, y], [59, y + 2.4], [41, y + 2.4]], RED) + txt(50, y + 10.6, 8, DK, '42'));
      break;
    }
    case 'acc_con': {
      const x = 60; const y = sy + 12;
      chest.push(path([[x, y - 5], [x + 4.4, y - 2.5], [x + 4.4, y + 2.5], [x, y + 5], [x - 4.4, y + 2.5], [x - 4.4, y - 2.5]], GOLD) + path([[x, y - 5], [x + 4.4, y - 2.5], [x + 4.4, y + 2.5], [x, y + 5]], '#C99A12'));
      chest.push(path([[x, y - 3.6], [x + 2.4, y], [x + 1.6, y + 2.8], [x, y + 3.4], [x - 1.6, y + 2.8], [x - 2.4, y - 0.6], [x - 0.8, y + 0.4]], OR));
      break;
    }
  }
  return [chest.join(''), head.join('')];
}

// ---------------- pozadí ----------------
function bgSvg(k: string) {
  const R = (c: string) => `<rect x="-20" y="-20" width="140" height="140" fill="${c}"/>`;
  switch (k) {
    case 'bg_white': return R('#F6F6F6') + `<path d="${STRIPES}" fill="#EBEBEB"/>`;
    case 'bg_orange': return R('#FF6B33') + `<path d="${STRIPES}" fill="#E84D16"/>`;
    case 'bg_stripes': { let s = R(OR); for (let x = -20; x < 230; x += 34) s += path([[x, -10], [x + 12, -10], [x - 98, 110], [x - 110, 110]], DK); return s; }
    case 'bg_gym': {
      let s = R('#2B2F36') + path([[-10, 80], [110, 80], [110, 110], [-10, 110]], '#3A3F47');
      s += path([[8, 18], [11, 18], [11, 80], [8, 80]], '#596170') + path([[89, 18], [92, 18], [92, 80], [89, 80]], '#596170') + path([[4, 34], [96, 34], [96, 36], [4, 36]], '#8A93A3');
      for (const [x, h] of [[12, 24], [17, 18], [83, 24], [78, 18]]) s += path([[x - 2, 35 - h / 2], [x + 2, 35 - h / 2], [x + 2, 35 + h / 2], [x - 2, 35 + h / 2]], '#15171B');
      for (const x of [4, 12, 82, 90]) s += path([[x, 62], [x + 6, 62], [x + 6, 80], [x, 80]], '#15171B');
      return s;
    }
    case 'bg_sunset': {
      let s = ([[-10, '#5B2A86'], [6, '#9B3D8E'], [22, '#E0507A'], [38, '#FF7F50'], [54, '#FFB45A']] as [number, string][]).map(([y, c]) => path([[-10, y], [110, y], [110, y + 16], [-10, y + 16]], c)).join('');
      s += path([[30, 70], [36, 56], [50, 50], [64, 56], [70, 70]], '#FFE08A');
      return s + path([[-10, 110], [-10, 66], [14, 52], [30, 64], [48, 56], [70, 66], [88, 54], [110, 62], [110, 110]], '#3B1F4F');
    }
    case 'bg_night': {
      let s = R('#141A33') + path([[66, 8], [74, 6], [80, 12], [80, 20], [74, 26], [68, 24], [74, 18], [73, 11]], '#F2E6B8');
      for (const [x, y] of [[14, 10], [28, 22], [40, 6], [88, 34], [20, 40], [56, 14], [8, 28]]) s += path([[x, y - 1.2], [x + 0.9, y], [x, y + 1.2], [x - 0.9, y]], '#FFFFFF');
      return s + path([[-10, 110], [-10, 70], [6, 70], [6, 58], [16, 58], [16, 74], [26, 74], [26, 52], [34, 52], [34, 72], [68, 72], [68, 56], [78, 56], [78, 64], [86, 64], [86, 50], [96, 50], [96, 70], [110, 70], [110, 110]], '#0A0E1F');
    }
    case 'bg_fire': {
      let s = R('#3A0A06');
      for (const [x, h, c] of [[-6, 62, '#B3200E'], [14, 70, '#E8461A'], [36, 58, '#B3200E'], [58, 74, '#E8461A'], [80, 64, '#B3200E'], [96, 56, '#E8461A']] as [number, number, string][])
        s += path([[x - 14, 110], [x - 6, 100 - h * 0.6], [x - 2, 100 - h * 0.45], [x, 100 - h], [x + 4, 100 - h * 0.5], [x + 9, 100 - h * 0.7], [x + 16, 110]], c);
      for (const [x, h] of [[8, 30], [44, 26], [72, 34]]) s += path([[x - 6, 110], [x, 100 - h], [x + 6, 110]], '#FFB02E');
      return s;
    }
    case 'bg_gold': {
      let s = R('#E8B923');
      for (const [c, d, e, g] of [[-1, -0.3, -1, 0.1], [-0.6, -1, -0.2, -1], [0.2, -1, 0.6, -1], [1, -0.3, 1, 0.1], [1, 0.6, 0.6, 1], [-1, 0.6, -0.6, 1]])
        s += path([[50, 46], [50 + 90 * c, 46 + 90 * d], [50 + 90 * e, 46 + 90 * g]], '#F6D664');
      return s;
    }
    case 'bg_str': {
      let s = R('#262626') + path([[-10, 50], [110, 50], [110, 53], [-10, 53]], '#8A8A8A');
      for (const [x, w, hh] of [[2, 7, 30], [9, 5, 22], [91, 7, 30], [86, 5, 22]])
        s += path([[x, 51.5 - hh], [x + w, 51.5 - hh], [x + w, 51.5 + hh], [x, 51.5 + hh]], '#D7263D') + path([[x + w * 0.6, 51.5 - hh], [x + w, 51.5 - hh], [x + w, 51.5 + hh], [x + w * 0.6, 51.5 + hh]], '#9E1426');
      return s;
    }
    case 'bg_end': {
      let s = R('#C4452C');
      for (const o of [-150, -90, -30, 30, 90]) s += path([[50 + o * 0.15, 30], [50 + o * 0.15 + 0.6, 30], [50 + o + 1.6, 110], [50 + o, 110]], '#FFFFFF', 0.85);
      return s + path([[-10, -10], [110, -10], [110, 30], [-10, 30]], '#7EC8F2') + path([[-10, 24], [110, 24], [110, 30], [-10, 30]], '#3FA34D');
    }
    case 'bg_dis': {
      let s = R('#E9E4FF');
      for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
        const x = 3 + c * 14; const y = 3 + r * 14; const done = (r * 7 + c) % 3 !== 0;
        s += path([[x, y], [x + 11, y], [x + 11, y + 11], [x, y + 11]], done ? '#6C5CE7' : '#D6CEFF');
        if (done) s += path([[x + 2.5, y + 5.5], [x + 4.5, y + 7.5], [x + 8.5, y + 3], [x + 9.5, y + 4], [x + 4.5, y + 9.5], [x + 1.5, y + 6.5]], '#FFFFFF');
      }
      return s;
    }
    case 'bg_nut': {
      let s = R('#DFF3E2');
      for (const [x, y] of [[12, 14], [86, 20], [10, 68], [90, 66], [30, 8], [70, 6]]) {
        s += path([[x - 5, y], [x - 3, y - 4.5], [x + 3, y - 4.5], [x + 5, y], [x + 3, y + 4.5], [x - 3, y + 4.5]], '#E63946') + path([[x, y - 4.5], [x + 3, y - 4.5], [x + 5, y], [x + 3, y + 4.5], [x, y + 4.5]], '#B02531');
        s += path([[x, y - 4.5], [x + 3, y - 8], [x + 5.5, y - 7], [x + 1.5, y - 4]], '#2FA84F');
      }
      return s;
    }
    case 'bg_beach': return R('#8FD3F4') + circ(82, 16, 8, '#FFE08A') + path([[-10, 52], [110, 52], [110, 70], [-10, 70]], '#2E86C1')
      + path([[-10, 56], [30, 55], [70, 57], [110, 56], [110, 58], [-10, 58]], '#5DADE2', 0.7) + path([[-10, 68], [110, 66], [110, 110], [-10, 110]], '#F2D59B');
    case 'bg_mountains': return R('#CFE8F5') + path([[-10, 110], [-10, 62], [14, 36], [30, 54], [52, 26], [72, 50], [90, 34], [110, 52], [110, 110]], '#9FB7C9')
      + path([[47, 31.5], [52, 26], [57, 32], [54, 31], [52, 33], [49.5, 31]], '#FFFFFF') + path([[86, 38], [90, 34], [94, 38.5], [90, 37.6]], '#FFFFFF')
      + path([[-10, 110], [-10, 76], [20, 56], [44, 74], [66, 60], [110, 80], [110, 110]], '#5C7A8E');
    case 'bg_ring': {
      let s = R('#1F2430') + path([[2, 20], [6, 20], [6, 110], [2, 110]], '#C8CCD2') + path([[94, 20], [98, 20], [98, 110], [94, 110]], '#C8CCD2');
      for (const [y, c] of [[38, '#D7263D'], [52, '#F2F2F2'], [66, '#2E5AAC']] as [number, string][]) s += path([[-10, y], [110, y], [110, y + 2.4], [-10, y + 2.4]], c);
      return s + path([[-10, 92], [110, 92], [110, 110], [-10, 110]], '#2B3140');
    }
    case 'bg_con': return R('#FF8A2B') + [-14, 14, 42, 70].map(y => path([[-10, y + 20], [50, y], [110, y + 20], [110, y + 28], [50, y + 8], [-10, y + 28]], '#FFB347', 0.7)).join('');
    default: return R('#D9DCE0') + `<path d="${STRIPES}" fill="#CDD1D6"/>`;
  }
}
function formOverlay(form: Form) {
  if (form === 'rest') return '<rect x="-20" y="-20" width="140" height="140" fill="#B5BAC1" opacity="0.6"/>';
  if (form === 'fire') return '<path d="M50 0 L46 18 L54 18 Z M8 14 L24 26 L27 21 Z M92 14 L76 26 L73 21 Z M0 44 L18 44 L18 39 Z M100 44 L82 44 L82 39 Z" fill="#FFD23F"/>'
    + '<path d="M12 60 L22 54 L23 58 Z M88 60 L78 54 L77 58 Z" fill="#FFF3C4"/>';
  return '';
}

// ---------------- postava ----------------
let uidCounter = 0;
function figure(stage: number, look: ArtLook, form: Form) {
  const uid = `av${++uidCounter}`;
  const skin = SKIN[look.skin] ?? SKIN.skin_2; const hc = HAIR[look.hair_color] ?? HAIR.hc_brown;
  const brow = FANCY.has(hc.toUpperCase()) ? '#3A2A20' : shade(hc, 0.85);
  const t = (stage - 1) / 4;
  const SK = skin; const SH = shade(skin, 0.76); const DP = shade(skin, 0.6);
  const B = BUILDS[look.build ?? ''] ?? BUILDS.build_even;
  const sw = L(B.sw[0], B.sw[1], t); const waist = L(B.waist[0], B.waist[1], t); const arm = L(B.arm[0], B.arm[1], t); const nw = L(B.nw[0], B.nw[1], t);
  const trap = L(0, B.trap, t); const bic = L(0, B.bic, t);
  const F = FACES[look.face ?? ''] ?? FACES.face_oval;
  const sy = L(51, 47.5, t) + (form === 'rest' ? 1.2 : 0);
  const p: string[] = []; const arms: Pt[][] = [];
  for (const side of [-1, 1]) {
    const X = (d: number) => 50 + side * d;
    const outer: Pt[] = [[X(sw - 4), sy], [X(sw + arm * 0.65), sy + 1.5], [X(sw + arm * 1.05 + bic), sy + 10], [X(sw + arm * 0.95 + bic * 0.6), sy + 19],
      [X(sw + arm * 0.85), sy + 27], [X(sw + arm * 0.78 + bic * 0.3), sy + 36], [X(sw + arm * 0.7), 101]];
    const inner: Pt[] = [[X(sw - arm * 0.55), 101], [X(sw - arm * 0.5), sy + 27], [X(sw - arm * 0.62), sy + 16], [X(sw - arm * 0.55), sy + 9]];
    p.push(path([...outer, ...inner], SK)); arms.push([...outer, ...inner]);
    const a = side > 0;
    p.push(path([[X(sw + arm * 0.65), sy + 1.5], [X(sw + arm * 1.05 + bic), sy + 10], [X(sw + arm * 0.95 + bic * 0.6), sy + 19], [X(sw + arm * 0.85), sy + 27],
      [X(sw + arm * 0.78 + bic * 0.3), sy + 36], [X(sw + arm * 0.7), 101], [X(sw + arm * (a ? 0.05 : 0.4)), 101], [X(sw + arm * (a ? 0.15 : 0.45)), sy + 27], [X(sw + arm * (a ? 0.25 : 0.55)), sy + 12]], SH));
    p.push(path([[X(sw - arm * 0.55), sy + 9], [X(sw + arm * 0.5), sy + 8 + bic], [X(sw - arm * 0.2), sy + 12]], SH));
    if (stage >= 3) {
      p.push(path([[X(sw - arm * 0.5), sy + 22], [X(sw + arm * 0.55 + bic * 0.4), sy + 20.5], [X(sw + arm * 0.1), sy + 24.5]], DP));
      p.push(path([[X(sw + arm * 0.2), sy + 30], [X(sw + arm * 0.45), sy + 31], [X(sw - arm * 0.1), sy + 42]], SH));
    }
  }
  const half: Pt[] = [[50 - nw - 1, sy - 7 - trap * 0.3], [50 - sw + 1, sy], [50 - sw + arm * 0.55, sy + 9], [50 - sw + arm * 0.5, sy + 17], [50 - waist, 101]];
  const torso: Pt[] = [...half, ...mir(half).reverse()];
  p.push(path(torso, SK));
  p.push(path([[50, sy - 7], [50 + nw + 1, sy - 7 - trap * 0.3], [50 + sw - 1, sy], [50 + sw - arm * 0.55, sy + 9], [50 + sw - arm * 0.5, sy + 17], [50 + waist, 101], [50, 101]], SH, 0.6));
  if (trap > 1) for (const s of [-1, 1]) p.push(path([[50 + s * (nw + 0.5), sy - 7.5 - trap * 0.3], [50 + s * (nw + 2 + trap * 1.2), sy - 3], [50 + s * (nw + 0.8), sy - 3.5]], DP, 0.7));
  p.push(path([[50 - sw * 0.58, sy + 0.5], [48, sy + 2.2], [48, sy + 3], [50 - sw * 0.58, sy + 1.4]], SH));
  p.push(path([[50 + sw * 0.58, sy + 0.5], [52, sy + 2.2], [52, sy + 3], [50 + sw * 0.58, sy + 1.4]], DP));
  const G: Geo = { uid, stage, t, sy, sw, arm, waist, nw, bic, torso, arms, skin: SK, pec: B.pec };
  const [clothes, collar] = topSvg(look.top, G);
  p.push(clothes);
  p.push(hairBack(look.hair, hc));   // dlouhé vlasy přes ramena, ale za krkem a hlavou
  // krk
  p.push(path([[50 - nw, 30], [50 + nw, 30], [50 + nw + 1, sy - 5], [50, sy - 2], [50 - nw - 1, sy - 5]], SK));
  p.push(path([[50 - nw, 31], [50 + nw, 31], [50 + nw, 37], [50, 40], [50 - nw, 37]], SH));
  p.push(path([[51, 40], [50 + nw + 1, sy - 5], [50 + nw - 1, sy - 4.5], [51, 42]], SH));
  if (stage >= 2) p.push(path([[50 - nw + 1, 33], [48.5, sy - 3.5], [47.5, sy - 3.5], [50 - nw + 0.5, 35]], SH));
  p.push(collar);
  const [accChest, accHead] = accSvg(look.acc, G);
  p.push(accChest);
  // hlava
  p.push(path([[37.2, 17], [35, 19], [36, 25], [38, 26]], SK) + path([[62.8, 17], [65, 19], [64, 25], [62, 26]], SH) + path([[37, 19.5], [36, 21], [36.8, 24]], DP));
  const headR = F.half; const headL = mir(headR.slice(1, -1)).reverse();
  p.push(path([...headR, ...headL], SK));
  p.push(path([...headR, [52.5, F.chin - 8], [53.2, 20], [51.5, 12]], SH));
  p.push(path([[38, 23], [42.5, 27], [41, 29.5], [38.4, 27]], SH, 0.8));
  const jaw = headR[headR.length - 2];
  p.push(path([[100 - jaw[0], jaw[1]], [50, F.chin], jaw, [jaw[0] - 3.5, jaw[1] + 0.1], [50, F.chin - 1.6], [100 - jaw[0] + 3.5, jaw[1] + 0.1]], DP, 0.6));
  const by = form === 'rest' ? 17.4 : 16.6;
  if (F.brow === 'bold') p.push(path([[40.5, by + 0.6], [47.5, by - 0.6], [47.7, by + 1.3], [40.7, by + 2.2]], brow) + path([[59.5, by + 0.6], [52.5, by - 0.6], [52.3, by + 1.3], [59.3, by + 2.2]], brow));
  else { // jemné, mírně klenuté obočí
    const bl: Pt[] = [[40.8, by + 1.5], [43.6, by + 0.1], [47.6, by + 0.3], [47.6, by + 1.3], [43.8, by + 1.1], [41, by + 2.3]];
    p.push(path(bl, brow) + path(mir(bl), brow));
  }
  p.push(path([[41, 19.4], [47.5, 18.8], [46.5, 20.4]], DP, 0.7));
  for (const cx of [44.4, 55.6]) {
    if (form === 'rest') p.push(path([[cx - 3, 21.3], [cx + 3, 21], [cx + 2.6, 22], [cx - 2.6, 22.2]], DK));
    else p.push(path([[cx - 3.2, 21.6], [cx, 20.2], [cx + 3.2, 21.4], [cx, 23]], '#F4EEE8') + path([[cx - 1.3, 20.6], [cx + 1.3, 20.5], [cx + 1.2, 22.7], [cx - 1.2, 22.8]], '#3A2414')
      + path([[cx - 3.4, 21.7], [cx, 19.9], [cx + 3.4, 21.5], [cx, 20.9]], DK) + path([[cx + 0.2, 20.9], [cx + 0.9, 20.8], [cx + 0.6, 21.5]], '#FFFFFF'));
  }
  p.push(path([[50.6, 21], [51.8, 27.6], [48.4, 28.4], [49.6, 27.4]], SH) + path([[48, 28.2], [52.2, 27.7], [51.2, 28.8]], DP));
  p.push(beardSvg(look.beard, hc));
  if (form === 'fire') p.push(path([[45.6, 30.8], [54.4, 30.4], [53, 33.2], [50, 33.8], [47, 33.4]], '#5A1E14') + path([[46.2, 30.9], [53.8, 30.6], [53.4, 31.6], [46.6, 31.9]], '#FFFFFF'));
  else if (form === 'rest') p.push(path([[46.8, 31.9], [53.2, 31.6], [53, 32.4], [47, 32.7]], '#7A3A22'));
  else p.push(path([[46.2, 31.2], [50, 31.8], [53.8, 30.8], [53.2, 32.2], [50, 32.8], [46.8, 32.4]], '#7A3A22'));
  p.push(path([[48, 33.6], [52, 33.4], [50.5, 34.6]], SH));
  const hat = look.acc === 'acc_cap' || look.acc === 'acc_nut' || look.acc === 'acc_beanie';
  if (!hat || look.hair === 'hair_long' || look.hair === 'hair_bob') p.push(hairFront(look.hair, hc, SK));
  p.push(accHead);
  if (form === 'rest') p.push(txt(76, 16, 9, '#8C939C', 'z', 'bold') + txt(83, 9, 7, '#A3A9B1', 'z', 'bold'));
  return p.join('');
}

/** Celé SVG postavy. crop = výřez hlavy a ramen (feed, komentáře, zprávy). */
export function avatarXml(look: ArtLook, stage = 2, form: Form = 'normal', crop = false) {
  const s = Math.min(5, Math.max(1, Math.round(stage || 2)));
  const vb = crop ? '22 -8 56 56' : '-5 -9 110 110';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${bgSvg(look.bg)}${crop && form === 'fire' ? '' : formOverlay(form)}${figure(s, look, form)}</svg>`;
}
