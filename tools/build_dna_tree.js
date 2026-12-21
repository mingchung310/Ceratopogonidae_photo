// 產生 DNA 比對頁的圓形親緣樹資料 lib/dna-tree.js
// 用法：node tools/build_dna_tree.js            （讀 data.js 的 DNA_Coi 欄）
//       node tools/build_dna_tree.js sheet.csv  （改讀下載的 Google Sheets CSV）
// 步驟：所有序列兩兩比對（lib/dna-match.js）→ p-distance → 平均連結法以 3% 分 OTU
//      → OTU 間平均距離做鄰接法（NJ）→ 以鋏蠓屬（Forcipomyia）為外群定根。
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
global.window = {};
require(path.join(ROOT, 'lib/dna-match.js'));
const D = window.DNA_MATCH;
const OTU_CUT = 0.03;

function parseCSV(text) {
  const rows = []; let row = [], cur = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += ch; }
    else if (ch === '"') inQ = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); cur = ''; rows.push(row); row = []; }
    else if (ch !== '\r') cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  const h = rows[0].map(x => x.trim());
  return rows.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, (r[i] || '').trim()])));
}
let csv;
if (process.argv[2]) csv = fs.readFileSync(process.argv[2], 'utf8');
else { require(path.join(ROOT, 'data.js')); csv = window.EMBEDDED_DATA.csv; }
const isNA = v => /^(NA|N\/A|-|\?+)$/i.test(v);
const refs = parseCSV(csv.replace(/^﻿/, '')).map(r => ({
  id: (r['Cd'] || '') + (r['No.'] || ''),
  zh: (r['中文名'] || '').trim(),
  genus: (r['Genus'] || '').trim(),
  sub: isNA((r['Subgenus'] || '').trim()) ? '' : (r['Subgenus'] || '').trim().replace(/\?$/, ''),
  species: (r['Species'] || '').trim(),
  seq: D.cleanRef(r['DNA_Coi']),
  qual: (r['COi品質'] || '').trim(),
})).filter(r => r.seq.length >= 100 && !D.held(r.id, r.qual));
const n = refs.length;
console.log(`${n} 條序列，兩兩比對中…`);

// ── 距離矩陣 ──
const M = Array.from({ length: n }, () => new Float64Array(n));
for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
  const a = D.align(refs[i].seq, refs[j].seq);
  M[i][j] = M[j][i] = a.overlap >= 100 ? 1 - a.id : 0.5;    // 重疊太短：當作很遠
}

// ── 平均連結法分 OTU ──
let cl = refs.map((_, i) => [i]);
const avg = (A, B) => { let s = 0; A.forEach(i => B.forEach(j => { s += M[i][j]; })); return s / (A.length * B.length); };
for (;;) {
  let best = null;
  for (let a = 0; a < cl.length; a++) for (let b = a + 1; b < cl.length; b++) {
    const d = avg(cl[a], cl[b]); if (!best || d < best[0]) best = [d, a, b];
  }
  if (!best || best[0] > OTU_CUT) break;
  cl[best[1]] = cl[best[1]].concat(cl[best[2]]); cl.splice(best[2], 1);
}

// 名稱整理：去掉括號內備註、「= CerXX」、「Blast to …」
function cleanZh(s) {
  s = s.replace(/[（(].*$/, '').replace(/\s*=.*$/, '').replace(/\s*Blast to.*$/i, '').replace(/\s*new record$/i, '').trim();
  if (!s || s.length > 12) return '未定名';
  return s.replace(/sp\.\s*/i, ' sp. ').replace(/\s+/g, ' ').replace(/([^\s])sp\./, '$1 sp.').trim();
}
const top = arr => { const c = new Map(); arr.forEach(x => c.set(x, (c.get(x) || 0) + 1)); return [...c.entries()].sort((a, b) => b[1] - a[1]); };
const otus = cl.map(ix => {
  const R = ix.map(i => refs[i]);
  // 名稱以 OTU 為準：有學名（已鑑定）的標本 → 列學名與這些標本的中文名；
  // 整群都沒有學名 → 只列中文名並標「暫定」（tent）
  const ided = R.filter(r => r.species && !isNA(r.species) && /^[a-z]/.test(r.species));
  const tent = !ided.length;
  const zh = top((tent ? R : ided).map(r => cleanZh(r.zh))).map(x => x[0]);
  const sci = top(ided.map(r => `${r.genus} ${r.species.replace(/\?+$/, '')}`)).map(x => x[0]);
  const genus = top(R.map(r => r.genus))[0][0];
  const sub = (top(R.map(r => r.sub).filter(Boolean))[0] || [''])[0];
  const spKey = (top(R.filter(r => r.species).map(r => `${r.genus} ${r.species}`))[0] || [''])[0];
  return { zh: zh.filter(z => z !== '未定名' || zh.length === 1), sci, tent, genus, sub, spKey, members: R.map(r => r.id), ix };
});

// ── NJ ──
const m = otus.length;
let nodes = otus.map((o, k) => ({ o: k }));
let Dm = otus.map(a => otus.map(b => a === b ? 0 : avg(a.ix, b.ix)));
while (nodes.length > 2) {
  const r = nodes.length, S = Dm.map(row => row.reduce((s, v) => s + v, 0));
  let bi = 0, bj = 1, bq = Infinity;
  for (let i = 0; i < r; i++) for (let j = i + 1; j < r; j++) {
    const q = (r - 2) * Dm[i][j] - S[i] - S[j]; if (q < bq) { bq = q; bi = i; bj = j; }
  }
  const li = Math.max(0, Dm[bi][bj] / 2 + (S[bi] - S[bj]) / (2 * (r - 2)));
  const lj = Math.max(0, Dm[bi][bj] - li);
  const u = { c: [{ ...nodes[bi], l: li }, { ...nodes[bj], l: lj }] };
  const du = nodes.map((_, k) => (Dm[bi][k] + Dm[bj][k] - Dm[bi][bj]) / 2);
  const keep = nodes.map((_, k) => k).filter(k => k !== bi && k !== bj);
  Dm = keep.map(a => keep.map(b => Dm[a][b]).concat([du[a]])).concat([keep.map(a => du[a]).concat([0])]);
  nodes = keep.map(k => nodes[k]).concat([u]);
}
// 無根樹：先接成一個節點，再以外群重新定根
const last = Dm[0][1];
let tree = { c: [{ ...nodes[0], l: last / 2 }, { ...nodes[1], l: last / 2 }] };

function reroot(tree, isOut) {
  // 轉成無向圖
  const adj = new Map(); let id = 0; const leafOf = new Map();
  const walk = (nd, parent, l) => {
    const me = id++; adj.set(me, []);
    if (nd.o != null) leafOf.set(me, nd.o);
    if (parent != null) { adj.get(me).push([parent, l]); adj.get(parent).push([me, l]); }
    (nd.c || []).forEach(ch => walk(ch, me, ch.l));
    return me;
  };
  walk(tree, null, 0);
  // 外群葉節點
  const target = [...leafOf.entries()].find(([, o]) => isOut(o));
  if (!target) return tree;
  const [leaf] = target, [[nb, l]] = adj.get(leaf);
  const build = (v, from, len) => {
    const nd = { l: len };
    if (leafOf.has(v)) nd.o = leafOf.get(v);
    const ch = adj.get(v).filter(([w]) => w !== from).map(([w, wl]) => build(w, v, wl));
    if (ch.length === 1 && !leafOf.has(v)) return { ...ch[0], l: len + ch[0].l };   // 去掉多餘的兩分節點
    if (ch.length) nd.c = ch;
    return nd;
  };
  return { c: [{ o: leafOf.get(leaf), l: l / 2 }, build(nb, leaf, l / 2)] };
}
tree = reroot(tree, o => otus[o].genus === 'Forcipomyia');

// 葉節點順序 → OTU 編號
const order = [];
(function lv(nd) { if (nd.o != null) order.push(nd.o); (nd.c || []).forEach(lv); })(tree);
const renum = new Map(order.map((o, k) => [o, k]));
(function rn(nd) { if (nd.o != null) nd.o = renum.get(nd.o); (nd.c || []).forEach(rn); })(tree);
const outOtus = order.map(o => { const { ix, ...rest } = otus[o]; return rest; });
const round = nd => { nd.l = +((nd.l || 0).toFixed(5)); (nd.c || []).forEach(round); return nd; };

const today = new Date().toISOString().slice(0, 10);
const out = `// 由 tools/build_dna_tree.js 產生，請勿手動修改（${today}，${n} 條序列，OTU 門檻 ${OTU_CUT * 100}%）\n` +
  `window.DNA_TREE = ${JSON.stringify({ built: today, nSeq: n, cut: OTU_CUT, otus: outOtus, tree: round(tree) })};\n`;
fs.writeFileSync(path.join(ROOT, 'lib/dna-tree.js'), out);
console.log(`完成：${outOtus.length} 個 OTU → lib/dna-tree.js`);
outOtus.forEach((o, k) => console.log(String(k + 1).padStart(2), o.members.length, o.zh.join(' / ') + (o.tent ? '（暫定）' : ''), '|', o.sci.join(', '), '|', o.sub));
