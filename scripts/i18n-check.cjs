// Kontrola překladů: najde texty v tx()/tn()/tnWord(), které chybí ve slovníku src/lib/i18nDict.ts,
// a hlídá stejné {parametry} a počet tvarů (en 2, uk/ru 3). Spuštění: node scripts/i18n-check.cjs
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', 'src');
const dictSrc = fs.readFileSync(path.join(root, 'lib', 'i18nDict.ts'), 'utf8');
const sf0 = ts.createSourceFile('d.ts', dictSrc, ts.ScriptTarget.Latest, true);
const dict = new Map();
(function v(n) {
  if (ts.isPropertyAssignment(n) && ts.isStringLiteral(n.name) && ts.isArrayLiteralExpression(n.initializer)) {
    dict.set(n.name.text, n.initializer.elements.map(e => e.text));
  }
  ts.forEachChild(n, v);
})(sf0);
const LISTS = ['SPECIALIZATIONS', 'DEFAULT_EXERCISES', 'KUDOS_PRESETS', 'EXERCISE_NAMES'];
const keys = new Map();
function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f) && !/i18nDict/.test(f)) scan(p);
  }
}
function scan(file) {
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  (function v(n) {
    if (ts.isCallExpression(n)) {
      const c = n.expression.getText();
      const a = c === 'tx' ? n.arguments[0] : (c === 'tn' || c === 'tnWord') ? n.arguments[1] : null;
      if (a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a))) keys.set(a.text, path.relative(root, file));
    }
    if (ts.isVariableDeclaration(n) && LISTS.includes(n.name.getText()) && n.initializer) {
      (function w(m) { if (ts.isStringLiteral(m)) keys.set(m.text, path.relative(root, file)); ts.forEachChild(m, w); })(n.initializer);
    }
    ts.forEachChild(n, v);
  })(sf);
}
walk(root);
let bad = 0;
const params = s => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort().join(',');
for (const [k, where] of keys) {
  const row = dict.get(k);
  if (!row) { console.log(`chybí překlad: ${JSON.stringify(k)}  (${where})`); bad++; continue; }
  row.forEach((t, i) => {
    if (params(t) !== params(k)) { console.log(`jiné parametry (${['en', 'uk', 'ru'][i]}): ${JSON.stringify(k)} → ${JSON.stringify(t)}`); bad++; }
  });
  if (k.includes('|') && (row[0].split('|').length !== 2 || row[1].split('|').length !== 3 || row[2].split('|').length !== 3)) {
    console.log(`špatný počet tvarů: ${JSON.stringify(k)}`); bad++;
  }
}
console.log(bad ? `\n${bad} problémů` : `Překlady v pořádku (${keys.size} textů, slovník ${dict.size}).`);
process.exit(bad ? 1 : 0);
