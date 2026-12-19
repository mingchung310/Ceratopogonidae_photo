// DNA 比對頁的圓形親緣樹：畫樹（lib/dna-tree.js 的資料），以及把訪客的序列插到樹上
(function () {
  'use strict';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 亞屬配色（其他屬、未填亞屬用灰色）
  const SUB_COLORS = {
    Avaritia: '#22d3ee', Trithechoides: '#a78bfa', Hoffmania: '#f472b6', Meijerehelea: '#34d399',
    Culicoides: '#fbbf24', 'clavipalpis group': '#fb923c', Remmia: '#60a5fa', Monoculicoides: '#a3e635',
    Oecacta: '#f87171', Trichohelea: '#94a3b8',
  };
  const colorOf = o => SUB_COLORS[o.sub] || '#6d7d92';
  // OTU 不用編號：以名稱辨識；同名的群再加代表標本號（例如「阿氏庫蠓 · Cer17」）
  const cutS = (t, n) => t.length > n ? t.slice(0, n) + '…' : t;
  const zhOf = o => o.zh.slice(0, 2).map(z => cutS(z, 7)).join('／') + (o.zh.length > 2 ? ' 等' : '');
  function dupRep(TREE, k) {
    const o = TREE.otus[k], key = zhOf(o);
    return TREE.otus.some((p, i) => i !== k && zhOf(p) === key) ? o.members[0] : '';
  }
  function nameOf(TREE, k) { const r = dupRep(TREE, k); return zhOf(TREE.otus[k]) + (r ? ` · ${r}` : ''); }

  // 複製樹並加上 parent、深度
  function prep(tree) {
    const nodes = [];
    const cp = (nd, parent) => {
      const v = { o: nd.o, q: nd.q, l: nd.l || 0, parent, c: null };
      nodes.push(v);
      if (nd.c) v.c = nd.c.map(ch => cp(ch, v));
      return v;
    };
    const root = cp(tree, null);
    root.l = 0;
    return { root, nodes };
  }
  const leaves = nd => nd.c ? nd.c.flatMap(leaves) : [nd];

  // ── 插入位置：在每一條枝上找最合適的點（距離加權最小平方，權重 1/d²）──
  // dist: Map(OTU 序號 → 查詢序列到該 OTU 的平均距離)
  function place(TREE, dist) {
    const { root, nodes } = prep(TREE.tree);
    const L = leaves(root).filter(v => dist.has(v.o));
    if (!L.length) return null;
    // 每個節點到每個（有距離的）葉節點的樹上距離
    const adj = new Map(nodes.map(v => [v, []]));
    nodes.forEach(v => { if (v.parent) { adj.get(v).push([v.parent, v.l]); adj.get(v.parent).push([v, v.l]); } });
    const fromLeaf = new Map();
    L.forEach(leaf => {
      const d = new Map([[leaf, 0]]), st = [leaf];
      while (st.length) { const u = st.pop(); adj.get(u).forEach(([w, l]) => { if (!d.has(w)) { d.set(w, d.get(u) + l); st.push(w); } }); }
      fromLeaf.set(leaf, d);
    });
    const inSub = (v, leaf) => { for (let u = leaf; u; u = u.parent) if (u === v) return true; return false; };
    let best = null;
    nodes.forEach(v => {
      if (!v.parent) return;
      for (let s = 0; s <= 10; s++) {
        const x = v.l * s / 10;           // 從 v 往上 x
        let sw = 0, swr = 0; const T = [];
        L.forEach(leaf => {
          const D = Math.max(dist.get(leaf.o), 0.005), w = 1 / (D * D);
          const t = inSub(v, leaf) ? fromLeaf.get(leaf).get(v) + x : fromLeaf.get(leaf).get(v.parent) + (v.l - x);
          T.push([D, t, w]); sw += w; swr += w * (D - t);
        });
        const p = Math.max(0, swr / sw);
        const err = T.reduce((e, [D, t, w]) => e + w * (D - t - p) ** 2, 0);
        if (!best || err < best.err) best = { err, v, x, p };
      }
    });
    // 把查詢序列接上去
    const { v, x, p } = best, par = v.parent;
    const u = { l: v.l - x, parent: par, c: null };
    const q = { q: true, l: Math.max(p, 0.002), parent: u };
    v.l = x; v.parent = u; u.c = [v, q];
    par.c[par.c.indexOf(v)] = u;
    return root;
  }

  // ── 畫圓形樹 ──
  // opts.query: { label } 有插入序列時的標籤；opts.hl: 要強調的 OTU 序號
  function render(box, TREE, root, opts = {}) {
    if (!root) root = prep(TREE.tree).root;
    const lv = leaves(root), N = lv.length;
    const depth = nd => (nd.parent ? depth(nd.parent) : 0) + nd.l;
    // 外群（鋏蠓屬）的枝很長：比例以內群最深的葉為準，外群的枝截斷並畫斷線記號
    const isOut = nd => !nd.c && !nd.q && TREE.otus[nd.o].genus === 'Forcipomyia';
    // 少數特別長的枝（和其他序列都差很多）也截斷，讓樹的主體夠大
    const ds = lv.filter(nd => !isOut(nd)).map(depth).sort((a, b) => a - b);
    const maxD = ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.93))] * 1.05;
    const cut = nd => depth(nd) > maxD;
    const R = 226, LAB = R + 26, C = 470;                 // 樹半徑、標籤起點、中心
    const GAP = 10;                                       // 外群旁留一點空隙（度）
    // 你的序列和最接近的 OTU 字比較大：多分一點角度，避免和旁邊的字重疊
    const wt = nd => nd.q ? 2.6 : (!nd.c && opts.hl === nd.o ? 2.4 : 1);
    const tot = lv.reduce((t, nd, i) => t + (i ? (wt(nd) + wt(lv[i - 1])) / 2 : 0), 0) || 1;
    let acc = 0;
    lv.forEach((nd, i) => { if (i) acc += (wt(nd) + wt(lv[i - 1])) / 2; nd.a = GAP / 2 + acc / tot * (360 - GAP); });
    const setR = nd => { nd.rr = Math.min(depth(nd) / maxD * R, R); if (nd.c) { nd.c.forEach(setR); nd.a = (nd.c[0].a + nd.c[nd.c.length - 1].a) / 2; } };
    setR(root);
    const pt = (r, a) => { const t = (a - 90) * Math.PI / 180; return [C + r * Math.cos(t), C + r * Math.sin(t)]; };
    const f = n => n.toFixed(1);
    let branches = '', labels = '', dots = '', top = '';
    const walk = nd => {
      if (!nd.c) return;
      const a0 = nd.c[0].a, a1 = nd.c[nd.c.length - 1].a;
      if (nd.rr > 0.5 && a1 > a0) {
        const [x0, y0] = pt(nd.rr, a0), [x1, y1] = pt(nd.rr, a1);
        branches += `<path pathLength="1" d="M${f(x0)} ${f(y0)}A${f(nd.rr)} ${f(nd.rr)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}"/>`;
      }
      nd.c.forEach(ch => {
        const [x0, y0] = pt(nd.rr, ch.a), [x1, y1] = pt(ch.rr, ch.a);
        const cls = ch.q ? ' class="dt-q"' : (!ch.c && opts.hl === ch.o ? ' class="dt-hl"' : '');
        const col = !ch.c && !ch.q ? ` stroke="${colorOf(TREE.otus[ch.o])}"` : '';
        branches += `<path pathLength="1"${cls}${col} d="M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}"/>`;
        if (!ch.c && cut(ch)) {                             // 斷枝記號 //
          const m = (nd.rr + ch.rr) / 2;
          [-4, 4].forEach(dx => { const [a, b] = pt(m + dx - 3, ch.a - 1.6), [c, d] = pt(m + dx + 3, ch.a + 1.6);
            branches += `<path class="dt-break" d="M${f(a)} ${f(b)}L${f(c)} ${f(d)}"/>`; });
        }
        walk(ch);
      });
    };
    walk(root);
    lv.forEach(nd => {
      const [lx, ly] = pt(nd.rr, nd.a), [ex, ey] = pt(LAB - 4, nd.a), [tx, ty] = pt(LAB, nd.a);
      const flip = nd.a > 180, rot = flip ? nd.a + 90 : nd.a - 90;
      const anchor = flip ? 'end' : 'start';
      const tr = `transform="rotate(${f(rot)} ${f(tx)} ${f(ty)})" text-anchor="${anchor}"`;
      if (nd.q) {
        dots += `<line class="dt-qlead" x1="${f(lx)}" y1="${f(ly)}" x2="${f(ex)}" y2="${f(ey)}"/><circle class="dt-qdot" cx="${f(lx)}" cy="${f(ly)}" r="5"/>`;
        const ql = opts.query || {};
        top += `<text class="dt-qlab" x="${f(tx)}" y="${f(ty)}" ${tr} dy="-0.2em">${flip ? '' : '▶ '}你的序列${flip ? ' ◀' : ''}</text>` +
          (ql.sub ? `<text class="dt-qsub" x="${f(tx)}" y="${f(ty)}" ${tr} dy="1.05em">${esc(ql.sub)}</text>` : '');
        return;
      }
      const o = TREE.otus[nd.o], col = colorOf(o), rep = dupRep(TREE, nd.o);
      const zh = zhOf(o);
      const sci = o.sci.length ? o.sci[0] + (o.sci.length > 1 ? ' 等' : '') : (/^[A-Z][a-z]+$/.test(o.genus) && o.genus !== 'notCulicoides' ? `${o.genus}${o.sub ? ' (' + o.sub + ')' : ''} sp.` : '—');
      const hl = opts.hl === nd.o ? ' dt-on' : '';
      const href = o.spKey ? 'specimens.html#sp=' + encodeURIComponent(o.spKey) : 'specimens.html#' + encodeURIComponent(o.members[0]);
      const tip = `${o.zh.join('、')}${o.sci.length ? '（' + o.sci.join(', ') + '）' : ''}\n${o.members.length} 隻標本：${o.members.join(', ')}`;
      dots += `<line class="dt-lead" x1="${f(lx)}" y1="${f(ly)}" x2="${f(ex)}" y2="${f(ey)}"/><circle cx="${f(lx)}" cy="${f(ly)}" r="${o.members.length > 1 ? 3 : 2}" fill="${col}"/>`;
      const l1 = [`<tspan class="dt-no" fill="${col}">◆</tspan>`, `<tspan class="dt-zh">${esc(zh)}</tspan>`, rep ? `<tspan class="dt-rep">${esc(rep)}</tspan>` : '',
        o.members.length > 1 ? `<tspan class="dt-n">×${o.members.length}</tspan>` : ''].filter(Boolean);
      if (flip) l1.reverse();
      const tgt = hl ? 'top' : 'labels';
      const html = `<a href="${href}" class="dt-leaf${hl}" data-o="${nd.o}"><title>${esc(tip)}</title>` +
        `<text x="${f(tx)}" y="${f(ty)}" ${tr} dy="-0.15em">${l1.join(' ')}</text>` +
        `<text class="dt-sci" x="${f(tx)}" y="${f(ty)}" ${tr} dy="1.05em">${esc(sci)}</text></a>`;
      if (tgt === 'top') top += html; else labels += html;
    });
    // ── 背景：綠底雷達（10 圈細環、每 30° 放射線、外圈細刻度、扇形掃描光＋前緣亮線） ──
    let bg = '';
    for (let k = 1; k <= 10; k++) bg += `<circle class="dt-ring${k % 5 === 0 ? ' dt-ring-o' : ''}" cx="${C}" cy="${C}" r="${f(R * k / 10)}"/>`;
    [0, 30, 60, 90, 120, 150].forEach(a => { const [x0, y0] = pt(R + 22, a), [x1, y1] = pt(R + 22, a + 180); bg += `<line class="dt-cross" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`; });
    let ticks = '';
    for (let a = 0; a < 360; a += 2) {
      const big = a % 30 === 0, [x0, y0] = pt(R + (big ? 10 : 15), a), [x1, y1] = pt(R + 21, a);
      ticks += `<line class="${big ? 'dt-tk dt-tkb' : 'dt-tk'}" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`;
    }
    const [sx, sy] = pt(R, 0), [tx0, ty0] = pt(R, -40);
    const sweep = `<g class="dt-sweep"><path d="M${C} ${C}L${f(sx)} ${f(sy)}A${R} ${R} 0 0 0 ${f(tx0)} ${f(ty0)}Z" fill="url(#dtSweepG)"/><line class="dt-sweep-line" x1="${C}" y1="${C}" x2="${f(sx)}" y2="${f(sy)}"/></g>`;
    // ── 亞屬色環：相鄰同亞屬的 OTU 連成一段弧 ──
    let ring = '';
    const half = (360 - GAP) / tot / 2;
    const subOf = nd => nd.q ? null : (TREE.otus[nd.o].sub || '');
    for (let i = 0; i < N;) {
      const sub = subOf(lv[i]); let j = i;
      while (j + 1 < N && (subOf(lv[j + 1]) === sub || lv[j + 1].q)) j++;
      if (sub && SUB_COLORS[sub]) {
        const a0 = lv[i].a - half * 0.85, a1 = lv[j].a + half * 0.85, rr = R + 8;
        const [x0, y0] = pt(rr, a0), [x1, y1] = pt(rr, a1);
        ring += `<path class="dt-sub" stroke="${SUB_COLORS[sub]}" d="M${f(x0)} ${f(y0)}A${rr} ${rr} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}"><title>${esc(sub)}</title></path>`;
      }
      i = j + 1;
    }
    // 比例尺：5% 序列差異；中心標示
    const sb = 0.05 / maxD * R;
    const scale = `<g class="dt-scale"><line x1="${f(C - sb / 2)}" y1="${C + 30}" x2="${f(C + sb / 2)}" y2="${C + 30}"/><text x="${C}" y="${C + 44}" text-anchor="middle">5%</text></g>` +
      `<g class="dt-hud"><text x="${C}" y="${C - 6}" text-anchor="middle">COI</text><text class="dt-hud2" x="${C}" y="${C + 10}" text-anchor="middle">${TREE.otus.length} OTU</text></g>`;
    box.innerHTML = `<svg class="dt-svg${opts.anim ? ' dt-anim' : ''}" viewBox="0 0 ${2 * C} ${2 * C}" role="img" aria-label="本站序列的圓形親緣樹">
      <defs>
        <linearGradient id="dtSweepG" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#3dff8a" stop-opacity="0.09"/><stop offset="1" stop-color="#3dff8a" stop-opacity="0"/></linearGradient>
        <radialGradient id="dtDisk"><stop offset="0" stop-color="#0f4d27" stop-opacity="0.75"/><stop offset="0.75" stop-color="#08321a" stop-opacity="0.7"/><stop offset="1" stop-color="#04200f" stop-opacity="0.85"/></radialGradient>
        <radialGradient id="dtCore"><stop offset="0" stop-color="#22d3ee" stop-opacity="0.16"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></radialGradient>
      </defs>
      <circle class="dt-disk" cx="${C}" cy="${C}" r="${R + 22}" fill="url(#dtDisk)"/>
      <circle cx="${C}" cy="${C}" r="${R}" fill="url(#dtCore)"/>
      <g class="dt-bg">${bg}${ticks}</g>${sweep}
      <g class="dt-ringsub">${ring}</g>
      <g class="dt-br">${branches}</g>${dots}<g class="dt-blips"></g><g class="dt-labels">${labels}${top}</g>${scale}</svg>`;
    startBlips(box, lv.filter(nd => !nd.q).map(nd => { const [x, y] = pt(nd.rr, nd.a); return { x, y, a: nd.a, r: nd.rr }; }), pt);
    // 回傳查詢序列亮點在圖上的相對位置（0–1），給外面捲動用
    const qn = lv.find(nd => nd.q);
    if (qn) { const [x, y] = pt((qn.rr + LAB + 90) / 2, qn.a); return { x: x / (2 * C), y: y / (2 * C) }; }
    return null;
  }

  // ── 雷達偵測點：每轉一圈隨機挑幾個物種（樹上末端點的真實位置），掃描線經過時亮起再淡出 ──
  const SWEEP_MS = 9000;
  function startBlips(box, tips, pt) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const svg = box.querySelector('svg'), g = svg && svg.querySelector('.dt-blips'), sw = svg && svg.querySelector('.dt-sweep');
    if (!g || !sw || !tips.length) return;
    if (box._blipTimer) clearInterval(box._blipTimer);
    const NS = 'http://www.w3.org/2000/svg';
    const spawn = () => {
      if (!box.contains(svg)) { clearInterval(box._blipTimer); return; }
      const an = sw.getAnimations ? sw.getAnimations()[0] : null;
      const now = an && an.currentTime != null ? an.currentTime % SWEEP_MS : 0;
      const n = Math.min(tips.length, 2 + Math.floor(Math.random() * 4)), pool = tips.slice();
      for (let i = 0; i < n; i++) {
        const { x, y, a, r } = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        const delay = ((a / 360) * SWEEP_MS - now + SWEEP_MS) % SWEEP_MS;
        const b = document.createElementNS(NS, 'g');
        b.setAttribute('class', 'dt-blip');
        b.style.animationDelay = `${Math.round(delay)}ms`;
        const V = window.DT_BLIP || '', F = v => v.toFixed(1);
        if (V === 'P') {
          // 磷光殘影：沿掃描方向拉長的一小段弧，亮起後慢慢衰退
          b.setAttribute('class', 'dt-blip dt-blip-p');
          const [x0, y0] = pt(r, a - 6), [x1, y1] = pt(r, a + 1.5), [x2, y2] = pt(r, a - 2);
          b.innerHTML = `<path class="dt-ph-glow" d="M${F(x0)} ${F(y0)}A${F(r)} ${F(r)} 0 0 1 ${F(x1)} ${F(y1)}"/><path class="dt-ph-core" d="M${F(x2)} ${F(y2)}A${F(r)} ${F(r)} 0 0 1 ${F(x1)} ${F(y1)}"/>`;
        } else if (V === 'N') {
          // 雜訊回波：一小群亮度不一的回波點
          b.setAttribute('class', 'dt-blip dt-blip-n');
          let h = '';
          const m = 10 + Math.floor(Math.random() * 6);
          for (let j = 0; j < m; j++) {
            const [px, py] = pt(r + (Math.random() - 0.5) * 18, a + (Math.random() - 0.7) * 8), sz = 1.6 + Math.random() * 2.6;
            h += `<rect x="${F(px - sz / 2)}" y="${F(py - sz / 2)}" width="${F(sz)}" height="${F(sz)}" opacity="${(0.35 + Math.random() * 0.65).toFixed(2)}"/>`;
          }
          b.innerHTML = h + `<circle class="dt-n-core" cx="${F(x)}" cy="${F(y)}" r="2.4"/>`;
        } else {
          b.innerHTML = `<circle class="dt-blip-ping" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6"/><circle class="dt-blip-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"/>`;
        }
        b.addEventListener('animationend', e => { if (e.target === b) b.remove(); });
        g.appendChild(b);
      }
    };
    spawn();
    box._blipTimer = setInterval(spawn, SWEEP_MS);
  }

  window.DNA_TREE_VIEW = { render, place, SUB_COLORS, nameOf };
})();
