// 認識庫蠓頁（index.html）的互動：
//   目錄跟著捲動標示目前段落、閱讀進度條、重點數字跑動、
//   文中學名連到標本（滑鼠移上去看縮圖）、文獻引用可點、入口卡片的即時數量、複製引用文字。
// 網頁編輯器開啟時（window.__PAGE_EDITOR__）不加任何連結，避免存檔時把它們寫進 HTML。
(function () {
  'use strict';
  const EDITOR = () => !!window.__PAGE_EDITOR__;
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const main = document.querySelector('.intro-page');
  if (!main) return;

  // ── 標本資料（data.js；與標本影像頁同一份）────────────────────────
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); cur = ''; rows.push(row); row = []; }
      else if (ch !== '\r') cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    const h = rows[0].map(x => x.trim());
    return rows.slice(1).filter(r => r.some(c => c.trim())).map(r => {
      const o = {}; h.forEach((k, i) => { o[k] = (r[i] || '').trim(); }); return o;
    });
  }
  const ED = window.EMBEDDED_DATA || {};
  const MANIFEST = ED.manifest || {};
  const ROWS = ED.csv ? parseCSV(ED.csv).map(r => ({
    id: (r['Cd'] || '') + (r['No.'] || ''),
    genus: r['Genus'] || '', species: r['Species'] || '', zh: r['中文名'] || '',
    site: r['Locality'] || '',
  })) : [];
  const spKey = d => d.species ? `${d.genus} ${d.species}` : '';
  const SPECIES = new Map();          // 'Culicoides arakawae' → {n, zh, img}
  ROWS.forEach(d => {
    const k = spKey(d); if (!k) return;
    const e = SPECIES.get(k) || { n: 0, zh: new Map(), img: '' };
    e.n++;
    if (d.zh) e.zh.set(d.zh, (e.zh.get(d.zh) || 0) + 1);
    const imgs = MANIFEST[d.id];
    if (!e.img && imgs && imgs.length) e.img = imgs[0];
    SPECIES.set(k, e);
  });
  const zhOf = e => [...e.zh.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || '';
  const thumbOf = src => src.replace(/^images\//, 'thumbs/').replace(/\.[^./]+$/, '.jpg');

  // ── 重點數字從 0 跑到目標值（只跑純數字部分，例如 6,000+ 的 6000）─────
  function countUp(el) {
    const raw = el.textContent, m = raw.match(/^(\d[\d,]*)(.*)$/);
    if (!m || REDUCED) return;
    const target = +m[1].replace(/,/g, ''), suffix = m[2], comma = m[1].includes(',');
    const fmt = n => comma ? n.toLocaleString('en-US') : String(n);
    const t0 = performance.now();
    const step = now => {
      const p = Math.min(1, (now - t0) / 1200), v = Math.round(target * (1 - Math.pow(1 - p, 3)));
      el.textContent = fmt(v) + suffix;
      if (p < 1) requestAnimationFrame(step); else el.textContent = raw;
    };
    requestAnimationFrame(step);
  }

  // ── 入口卡片的即時數量 ───────────────────────────────────────────
  function fillLive() {
    const uniq = a => new Set(a.filter(Boolean)).size;
    const vals = {
      specimens: ROWS.length,
      species: SPECIES.size,
      sites: uniq(ROWS.map(d => d.site)),
      keysp: window.WING_KEY ? window.WING_KEY.species.length : 0,
    };
    document.querySelectorAll('[data-live]').forEach(b => {
      const v = vals[b.dataset.live];
      if (v) { b.textContent = v; countUp(b); } else b.closest('.ex-stat') && (b.closest('.ex-stat').hidden = true);
    });
  }

  // ── 文字節點逐一替換（略過連結、標題、文獻清單本身）──────────────
  function eachText(root, skip, fn) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n => n.parentElement.closest(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    const list = []; while (w.nextNode()) list.push(w.currentNode);
    list.forEach(fn);
  }
  function replaceIn(node, re, make) {
    const t = node.nodeValue; re.lastIndex = 0;
    if (!re.test(t)) return;
    re.lastIndex = 0;
    const frag = document.createDocumentFragment(); let last = 0, m;
    while ((m = re.exec(t))) {
      const el = make(m);
      if (!el) continue;
      frag.append(t.slice(last, m.index), el); last = m.index + m[0].length;
    }
    if (!last) return;
    frag.append(t.slice(last)); node.replaceWith(frag);
  }

  // ── 文中學名 → 標本影像頁該種的所有標本；滑鼠移上去看縮圖 ───────────
  function linkSpecies() {
    if (!SPECIES.size) return;
    const re = /\b(C\.|Culicoides)\s+([a-z]{3,})\b/g;
    eachText(main, 'a, h1, h2, h3, h4, .ref-list, .intro-facts, figcaption, script', node => {
      replaceIn(node, re, m => {
        const key = `Culicoides ${m[2]}`;
        if (!SPECIES.has(key)) return null;
        const a = document.createElement('a');
        a.className = 'sp-link'; a.href = 'specimens.html#sp=' + encodeURIComponent(key);
        a.dataset.sp = key; a.textContent = m[0];
        return a;
      });
    });
    // 小卡片
    const tip = document.createElement('div');
    tip.className = 'sp-tip'; tip.hidden = true; document.body.append(tip);
    let hideT;
    const show = a => {
      clearTimeout(hideT);
      const e = SPECIES.get(a.dataset.sp); if (!e) return;
      tip.innerHTML = (e.img ? `<img alt="" src="${thumbOf(e.img)}">` : '') +
        `<div><b>${zhOf(e) || ''}</b><em>${a.dataset.sp}</em><span>${window.I18N && I18N.en ? `${e.n} specimens on this site · click to see all →` : `本站 ${e.n} 件標本 · 點一下看全部 →`}</span></div>`;
      const img = tip.querySelector('img');
      if (img) img.onerror = () => { img.onerror = null; img.src = e.img; };
      tip.hidden = false;
      const r = a.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
      let x = Math.min(Math.max(8, r.left + r.width / 2 - tw / 2), innerWidth - tw - 8);
      let y = r.top - th - 10; if (y < 70) y = r.bottom + 10;
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    };
    if (matchMedia('(hover: hover)').matches) {
      main.addEventListener('mouseover', e => { const a = e.target.closest('.sp-link'); if (a) show(a); });
      main.addEventListener('mouseout', e => { if (e.target.closest('.sp-link')) hideT = setTimeout(() => { tip.hidden = true; }, 120); });
      addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
    }
  }

  // ── 文獻：清單加編號錨點，文中的引用變成可點的連結 ─────────────────
  function linkCitations() {
    const refs = [...document.querySelectorAll('.ref-list li[data-ref]')];
    if (!refs.length) return;
    const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pats = refs.map(li => {
      li.id = 'ref-' + li.dataset.ref;
      const back = document.createElement('a');
      back.className = 'ref-back'; back.href = '#'; back.textContent = '↩'; back.title = '回到文中';
      back.addEventListener('click', ev => { ev.preventDefault(); history.back(); });
      li.append(' ', back);
      return { id: li.id, src: `${esc(li.dataset.au)}\\s*(?:[，,]\\s*${esc(li.dataset.yr)}|\\(${esc(li.dataset.yr)}\\)|${esc(li.dataset.yr)})` };
    });
    // 長的作者名先比對（避免「曾」先吃掉其他字串）
    pats.sort((a, b) => b.src.length - a.src.length);
    const re = new RegExp(pats.map(p => `(${p.src})`).join('|'), 'g');
    eachText(main, 'a, h1, h2, h3, h4, .ref-list, .intro-facts, .intro-toc, .cite-box, script', node => {
      replaceIn(node, re, m => {
        const i = m.slice(1).findIndex(Boolean);
        const a = document.createElement('a');
        a.className = 'cite'; a.href = '#' + pats[i].id; a.textContent = m[0];
        return a;
      });
    });
  }

  // ── 目錄：標示目前段落＋閱讀進度條 ─────────────────────────────
  function tocSpy() {
    // 只算看得到的連結（中／英文模式各藏起一組）
    const links = [...document.querySelectorAll('.intro-toc a')].filter(a => getComputedStyle(a).display !== 'none');
    const targets = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    const bar = document.querySelector('.read-progress i');
    let queued = false;
    const update = () => {
      queued = false;
      const y = 150;
      let cur = 0;
      targets.forEach((t, i) => { if (t.getBoundingClientRect().top <= y) cur = i; });
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = targets.length - 1;  // 捲到底：最後一段
      links.forEach((a, i) => a.classList.toggle('on', i === cur));
      const toc = document.querySelector('.intro-toc');
      const on = links[cur];
      if (on && toc.scrollWidth > toc.clientWidth + 4 && getComputedStyle(toc).position !== 'fixed') {
        // 窄螢幕：讓目前段落的按鈕保持在可見範圍
        const l = on.offsetLeft - toc.clientWidth / 2 + on.offsetWidth / 2;
        toc.scrollTo({ left: l, behavior: REDUCED ? 'auto' : 'smooth' });
      }
      if (bar) {
        const max = document.documentElement.scrollHeight - innerHeight;
        bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
      }
    };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    addEventListener('resize', update);
    update();
  }

  // ── 引用文字的擷取日期：自動填入今天 ───────────────────────────
  function citeDate() {
    const d = new Date(), y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
    const pad = n => String(n).padStart(2, '0');
    const zh = `${y}/${pad(m)}/${pad(day)}`, iso = `${y}-${pad(m)}-${pad(day)}`;
    document.querySelectorAll('.cite-box .cite-text').forEach(p => {
      const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) {
        n.nodeValue = n.nodeValue.replace('年/月/日', zh).replace('YYYY-MM-DD', iso);
      }
    });
  }

  // ── 複製引用文字 ───────────────────────────────────────────────
  function copyButtons() {
    document.querySelectorAll('.cite-box .cite-text').forEach(p => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cite-copy'; b.textContent = '複製';
      if (p.hasAttribute('data-en-hide')) b.setAttribute('data-en-hide', '');   // 英文模式藏起中文引用時，按鈕一起藏
      b.addEventListener('click', () => {
        const txt = p.textContent.trim();
        const done = ok => { b.textContent = ok ? '✓ 已複製' : '請手動選取'; setTimeout(() => { b.textContent = '複製'; }, 2000); };
        if (navigator.clipboard && isSecureContext) navigator.clipboard.writeText(txt).then(() => done(true), () => done(false));
        else {
          const ta = document.createElement('textarea'); ta.value = txt; document.body.append(ta); ta.select();
          let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} ta.remove(); done(ok);
        }
      });
      p.after(b);
    });
  }

  // ── 重點數字：捲到畫面中才開始跑 ───────────────────────────────
  function factsCount() {
    const nums = document.querySelectorAll('.fact-num');
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { countUp(e.target); io.unobserve(e.target); }
    }), { threshold: 0.6 });
    nums.forEach(n => io.observe(n));
  }

  function init() {
    tocSpy();
    if (EDITOR()) return;          // 編輯器模式：只留目錄，不改動內文
    factsCount();
    fillLive();
    linkCitations();
    linkSpecies();
    citeDate();
    copyButtons();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else setTimeout(init, 0);
})();
