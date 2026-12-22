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
  // 有學名的 OTU（已鑑定）列中文名＋學名；整群都沒有學名的，中文名只是暫定
  const zhOf = o => o.zh.slice(0, 2).map(z => cutS(z, 7)).join('／') + (o.zh.length > 2 ? ' 等' : '') + (o.tent ? '（暫定）' : '');
  function dupRep(TREE, k) {
    const o = TREE.otus[k], key = zhOf(o);
    return TREE.otus.some((p, i) => i !== k && zhOf(p) === key) ? o.members[0] : '';
  }
  function nameOf(TREE, k) { const r = dupRep(TREE, k); return zhOf(TREE.otus[k]) + (r ? ` · ${r}` : ''); }
  // 完整名稱（比對結果用）：已鑑定 → 中文名 + 學名；暫定 → 中文名（暫定）
  function fullName(TREE, k, noRep) {
    const o = TREE.otus[k], sci = o.sci.slice(0, 2).join('／') + (o.sci.length > 2 ? ' 等' : '');
    const r = noRep ? '' : dupRep(TREE, k);
    return zhOf(o) + (sci ? ` ${sci}` : '') + (r ? ` · ${r}` : '');
  }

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
      const href = 'specimens.html#ids=' + encodeURIComponent(o.members.join(',') + '&n=' + zh + `（${o.members.length}）`);   // 連到這一群序列的所有標本
      const tip = `${o.zh.join('、')}${o.tent ? '（暫定）' : ''}${o.sci.length ? '（' + o.sci.join(', ') + '）' : ''}\n${o.members.length} 隻標本：${o.members.join(', ')}`;
      dots += `<line class="dt-lead" x1="${f(lx)}" y1="${f(ly)}" x2="${f(ex)}" y2="${f(ey)}"/><circle class="dt-tip" cx="${f(lx)}" cy="${f(ly)}" r="${o.members.length > 1 ? 3 : 2}" fill="${col}"/>`;
      const l1 = [`<tspan class="dt-no" fill="${col}">◆</tspan>`, `<tspan class="dt-zh">${esc(zh)}</tspan>`, rep ? `<tspan class="dt-rep">${esc(rep)}</tspan>` : '',
        o.members.length > 1 ? `<tspan class="dt-n">×${o.members.length}</tspan>` : ''].filter(Boolean);
      if (flip) l1.reverse();
      const tgt = hl ? 'top' : 'labels';
      const html = `<a href="${href}" class="dt-leaf${hl}" data-o="${nd.o}"><title>${esc(tip)}</title>` +
        `<text x="${f(tx)}" y="${f(ty)}" ${tr} dy="-0.15em">${l1.join(' ')}</text>` +
        `<text class="dt-sci" x="${f(tx)}" y="${f(ty)}" ${tr} dy="1.05em">${esc(sci)}</text></a>`;
      if (tgt === 'top') top += html; else labels += html;
    });
    // ── 背景：綠底雷達（外圈細刻度、扇形掃描光＋前緣亮線；圓內無格線） ──
    let bg = '';   // 使用者要求：圓盤內不畫格線（同心環、放射線），以免蓋過親緣樹的線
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
        <linearGradient id="dtSweepG" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#3dff8a" stop-opacity="0.05"/><stop offset="1" stop-color="#3dff8a" stop-opacity="0"/></linearGradient>
        <radialGradient id="dtDisk"><stop offset="0" stop-color="#0f4d27" stop-opacity="0.75"/><stop offset="0.75" stop-color="#08321a" stop-opacity="0.7"/><stop offset="1" stop-color="#04200f" stop-opacity="0.85"/></radialGradient>
        <radialGradient id="dtCore"><stop offset="0" stop-color="#22d3ee" stop-opacity="0.16"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></radialGradient>
      </defs>
      <circle class="dt-disk" cx="${C}" cy="${C}" r="${R + 22}" fill="url(#dtDisk)"/>
      <circle cx="${C}" cy="${C}" r="${R}" fill="url(#dtCore)"/>
      <g class="dt-bg">${bg}${ticks}</g>${sweep}
      <g class="dt-ringsub">${ring}</g>
      <g class="dt-br">${branches}</g>${dots}<g class="dt-blips"></g><g class="dt-jet"></g><g class="dt-labels">${labels}${top}</g>${scale}</svg>`;
    // 使用者要求：雷達上只留一架戰機，不再在物種上亮光點（startBlips 保留備用）
    // 戰機可停的位置：樹上每個節點（內部節點＋末端，不含查詢序列），相鄰＝親子關係
    const jn = [], idx = new Map();
    const collect = (nd, par) => {
      if (nd.q) return;
      const [x, y] = pt(nd.rr, nd.a), i = jn.length;
      idx.set(nd, i); jn.push({ x, y, a: ((nd.a % 360) + 360) % 360, nb: [] });
      if (par != null) { jn[i].nb.push(par); jn[par].nb.push(i); }
      (nd.c || []).forEach(ch => collect(ch, i));
    };
    collect(root, null);
    startJet(box, jn);
    // 回傳查詢序列亮點在圖上的相對位置（0–1），給外面捲動用
    const qn = lv.find(nd => nd.q);
    if (qn) { const [x, y] = pt((qn.rr + LAB + 90) / 2, qn.a); return { x: x / (2 * C), y: y / (2 * C) }; }
    return null;
  }

  // ── 雷達偵測點：每轉一圈隨機挑幾個物種（樹上末端點的真實位置），掃描線經過時亮起圓形光點並保持亮度，下一圈掃到時才消失（像真雷達掃到才更新） ──
  const SWEEP_MS = 1333;   // 要和 style.css 的 .dt-sweep 轉速一致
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
      const n = Math.min(tips.length, 1 + Math.floor(Math.random() * 2.5)), pool = tips.slice();   // 每圈 1–3 個（平均約 1.8）
      for (let i = 0; i < n; i++) {
        const { a, r } = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        const delay = ((a / 360) * SWEEP_MS - now + SWEEP_MS) % SWEEP_MS;
        const b = document.createElementNS(NS, 'g');
        b.setAttribute('class', 'dt-blip');
        b.style.animationDelay = `${Math.round(delay)}ms`;
        // 磷光殘影：圓形亮點，掃過時亮起再慢慢衰退
        const [x, y] = pt(r, a), X = x.toFixed(1), Y = y.toFixed(1);
        b.innerHTML = `<circle class="dt-ph-glow" cx="${X}" cy="${Y}" r="8"/><circle class="dt-ph-core" cx="${X}" cy="${Y}" r="4"/>`;
        b.addEventListener('animationend', e => { if (e.target === b) b.remove(); });
        g.appendChild(b);
      }
    };
    spawn();
    box._blipTimer = setInterval(spawn, SWEEP_MS);
  }

  // ── 模擬戰機：一個光點沿著親緣樹移動（只停在樹的節點／分支上）。
  //    掃描線掃到它目前所在的節點時，光點才出現在那裡，接著它沿樹枝走到相鄰的節點，等下次被掃到
  //    （純裝飾，和資料無關；使用者要求：只一個光點、位置限制在 clade 上、只往前不倒退） ──
  function startJet(box, nodes) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const svg = box.querySelector('svg'), g = svg && svg.querySelector('.dt-jet'), sw = svg && svg.querySelector('.dt-sweep');
    if (!g || !sw || !sw.getAnimations || nodes.length < 2) return;
    if (box._jetRaf) cancelAnimationFrame(box._jetRaf);
    const NS = 'http://www.w3.org/2000/svg';
    let cur = Math.floor(Math.random() * nodes.length), prev = -1, prevSweep = null;
    let lastShow = -Infinity;                  // 一圈最多更新一次位置，避免同一圈連走好幾步
    let shown = [];                            // 畫面上的光點 { el, a }：只有掃描線掃過它的位置時才會被擦掉
    // 只往前（順時針）走、不倒退：節點依角度排序，每次往前看幾個節點，挑半徑最接近目前位置的那一個
    const order = nodes.map((n, i) => i).sort((i, j) => nodes[i].a - nodes[j].a);
    let pos = order.indexOf(cur);
    const step = () => {
      const r0 = Math.hypot(nodes[cur].x - nodes[0].x, nodes[cur].y - nodes[0].y);   // nodes[0] = 根（圓心附近）
      let best = null, bestD = Infinity;
      for (let k = 1; k <= 6; k++) {
        const i = order[(pos + k) % order.length], n = nodes[i];
        const d = Math.abs(Math.hypot(n.x - nodes[0].x, n.y - nodes[0].y) - r0) + k * 6 + Math.random() * 20;
        if (d < bestD) { bestD = d; best = k; }
      }
      pos = (pos + best) % order.length; prev = cur; cur = order[pos];
    };
    const swept = (ang, from, to) => from <= to ? (ang > from && ang <= to) : (ang > from || ang <= to);
    const tick = () => {
      if (!box.contains(svg)) return;
      box._jetRaf = requestAnimationFrame(tick);
      const an = sw.getAnimations()[0];
      if (!an || an.currentTime == null) return;
      const sa = (an.currentTime % SWEEP_MS) / SWEEP_MS * 360;   // 掃描線角度（0 = 正上方，順時針）
      if (prevSweep != null) {
        // 掃到舊光點的位置 → 那裡已經沒有目標，擦掉
        shown = shown.filter(m => { if (swept(m.a, prevSweep, sa)) { m.el.remove(); return false; } return true; });
        // 掃到戰機目前所在的節點 → 在那裡亮起，接著它往相鄰節點移動
        const n = nodes[cur];
        if (swept(n.a, prevSweep, sa) && an.currentTime - lastShow > SWEEP_MS * 0.8) {
          lastShow = an.currentTime;
          const el = document.createElementNS(NS, 'circle');
          el.setAttribute('r', '4.5'); el.setAttribute('class', 'dt-jet-dot');
          el.setAttribute('cx', n.x.toFixed(1)); el.setAttribute('cy', n.y.toFixed(1));
          g.appendChild(el); shown.push({ el, a: n.a });
          step();
        }
      }
      prevSweep = sa;
    };
    box._jetRaf = requestAnimationFrame(tick);
  }

  window.DNA_TREE_VIEW = { render, place, SUB_COLORS, nameOf, fullName };
})();
