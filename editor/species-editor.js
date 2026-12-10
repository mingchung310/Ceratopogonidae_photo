// 物種介紹／翅斑 編輯頁（只在本機網頁編輯器中使用）
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const REGIONS = [['', '（不標示）'], ['r1', '第1前緣淡斑'], ['r2', '第2徑室'], ['tip', '翅端'], ['m1', 'M1 室'],
    ['m2', 'M2 室'], ['m4', 'M4 室'], ['base', '翅基／臀室']];

  let NOTES = {}, WK = { species: [], notes: {}, chars: [] }, HASH = {}, dirty = false;
  let curSp = '', curNote = '';

  function toast(msg, bad) {
    const t = $('#toast'); t.textContent = msg; t.className = bad ? 'bad' : ''; t.style.display = 'block';
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.style.display = 'none'; }, bad ? 7000 : 3000);
  }
  function setDirty(v = true) { dirty = v; $('#status').textContent = v ? '● 有修改尚未儲存' : ''; }
  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Editor-Token': window.__ED_TOKEN__ }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || r.status);
    return j;
  }

  // ── 從 data.js 整理出所有已鑑定到種的物種 ──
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
  function siteSpecies() {
    const ED = window.EMBEDDED_DATA || {};
    const rows = ED.csv ? parseCSV(ED.csv.replace(/^﻿/, '')) : [];
    const m = new Map();
    rows.forEach(r => {
      const g = (r['Genus'] || '').trim(), sp = (r['Species'] || '').replace(/\?/g, '').trim();
      if (!/^[A-Z][a-z]+$/.test(g) || !/^[a-z-]+$/.test(sp)) return;
      const key = `${g} ${sp}`;
      if (!m.has(key)) m.set(key, { key, zh: new Map(), n: 0 });
      const o = m.get(key); o.n++;
      const zh = (r['中文名'] || '').trim(); if (zh) o.zh.set(zh, (o.zh.get(zh) || 0) + 1);
    });
    Object.keys(NOTES).forEach(k => { if (!m.has(k)) m.set(k, { key: k, zh: new Map(), n: 0 }); });
    return [...m.values()].map(o => ({ key: o.key, n: o.n, zh: [...o.zh.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '' }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }

  // ── 分頁：物種介紹 ──
  function renderIntro() {
    const list = $('#spList'); list.innerHTML = '';
    siteSpecies().forEach(s => {
      const b = document.createElement('button'); b.type = 'button';
      const has = NOTES[s.key] && (NOTES[s.key].intro || NOTES[s.key].refs || NOTES[s.key].intro_en);
      b.innerHTML = `${has ? '<span class="dot">●</span>' : ''}${esc(s.zh || s.key)}<small>${esc(s.key)}（${s.n} 隻）</small>`;
      b.classList.toggle('on', s.key === curSp);
      b.onclick = () => { curSp = s.key; renderIntro(); };
      list.appendChild(b);
    });
    const f = $('#spForm');
    if (!curSp) { f.innerHTML = '<p class="note">← 先選一個種</p>'; return; }
    const n = NOTES[curSp] || {};
    f.innerHTML = `<h2 style="margin-top:0"><i>${esc(curSp)}</i></h2>
      <label class="f">介紹文字</label><textarea id="introTxt" placeholder="例如：分布、生態、吸血對象、和相似種的差別…">${esc(n.intro || '')}</textarea>
      <label class="f">參考文獻（選填，一行一筆）</label><textarea id="refsTxt" class="short">${esc(n.refs || '')}</textarea>
      <label class="f">英文介紹（選填；網站切到 EN 時顯示，沒填就顯示中文）</label><textarea id="introEnTxt" placeholder="English description (optional)">${esc(n.intro_en || '')}</textarea>
      <label class="f">英文參考文獻（選填；沒填就沿用上面的參考文獻）</label><textarea id="refsEnTxt" class="short">${esc(n.refs_en || '')}</textarea>`;
    const FIELDS = { intro: '#introTxt', refs: '#refsTxt', intro_en: '#introEnTxt', refs_en: '#refsEnTxt' };
    const upd = () => {
      const o = {};
      Object.entries(FIELDS).forEach(([k, sel]) => { const v = $(sel).value; if (v.trim()) o[k] = v; });
      if (Object.keys(o).length) NOTES[curSp] = { intro: o.intro || '', refs: o.refs || '', ...o }; else delete NOTES[curSp];
      setDirty();
    };
    Object.values(FIELDS).forEach(sel => { $(sel).oninput = upd; });
  }

  // ── 分頁：翅斑檢索 ──
  const spIds = () => WK.species.map(s => s.id);
  const zhOf = id => (WK.species.find(s => s.id === id) || {}).zh || id;

  function renderSpTable() {
    const t = $('#spTable');
    t.innerHTML = '<tr><th>代號（種小名）</th><th>中文名</th><th>屬</th><th>亞屬</th><th></th></tr>';
    WK.species.forEach((s, i) => {
      const tr = document.createElement('tr');
      tr.innerHTML = ['id', 'zh', 'genus', 'subgenus'].map(k => `<td><input type="text" data-k="${k}" value="${esc(s[k])}"></td>`).join('') +
        '<td><button type="button" class="btn small danger">刪除</button></td>';
      tr.querySelectorAll('input').forEach(inp => inp.onchange = () => {
        const k = inp.dataset.k, v = inp.value.trim();
        if (k === 'id') {
          if (!/^[a-z-]+$/.test(v)) { toast('代號只能是小寫英文字母', true); inp.value = s.id; return; }
          if (v !== s.id && spIds().includes(v)) { toast('已經有這個代號了', true); inp.value = s.id; return; }
          renameSp(s.id, v);
        }
        s[k] = v; setDirty(); renderKey();
      });
      tr.querySelector('button').onclick = () => {
        if (!confirm(`刪除「${s.zh || s.id}」？它的翅斑描述和檢索答案也會一起刪掉。`)) return;
        WK.species.splice(i, 1); delete WK.notes[s.id]; if (WK.notes_en) delete WK.notes_en[s.id];
        WK.chars.forEach(c => c.options.forEach(o => { o.sp = o.sp.filter(x => x !== s.id); }));
        setDirty(); renderKey();
      };
      t.appendChild(tr);
    });
  }
  function renameSp(from, to) {
    if (WK.notes[from]) { WK.notes[to] = WK.notes[from]; delete WK.notes[from]; }
    if (WK.notes_en && WK.notes_en[from]) { WK.notes_en[to] = WK.notes_en[from]; delete WK.notes_en[from]; }
    WK.chars.forEach(c => c.options.forEach(o => { o.sp = o.sp.map(x => x === from ? to : x); }));
    if (curNote === from) curNote = to;
  }

  function renderNotes() {
    const list = $('#noteList'); list.innerHTML = '';
    WK.species.forEach(s => {
      const b = document.createElement('button'); b.type = 'button';
      b.innerHTML = `${esc(s.zh || s.id)}<small>${esc(s.genus)} ${esc(s.id)}</small>`;
      b.classList.toggle('on', s.id === curNote);
      b.onclick = () => { curNote = s.id; renderNotes(); };
      list.appendChild(b);
    });
    const f = $('#noteForm');
    if (!curNote || !spIds().includes(curNote)) { f.innerHTML = '<p class="note">← 選一個種來改它的翅斑描述</p>'; return; }
    const n = WK.notes[curNote] = WK.notes[curNote] || {};
    const keys = [...new Set([].concat(...Object.values(WK.notes).map(o => Object.keys(o))))];
    f.innerHTML = `<table>${keys.map(k => `<tr><th style="width:9em">${esc(k)}</th><td><input type="text" data-k="${esc(k)}" value="${esc(n[k] || '')}"></td></tr>`).join('')}</table>
      <div class="row-actions"><button type="button" class="btn small" id="addTrait">＋ 新增一個特徵欄位</button></div>`;
    f.querySelectorAll('input').forEach(inp => inp.oninput = () => {
      const v = inp.value; if (v.trim()) n[inp.dataset.k] = v; else delete n[inp.dataset.k]; setDirty();
    });
    $('#addTrait').onclick = () => {
      const name = (prompt('新特徵的名稱（例如「翅長」）') || '').trim();
      if (!name) return;
      n[name] = n[name] || ''; setDirty(); renderNotes();
    };
  }

  function renderQuestions() {
    const box = $('#qList'); box.innerHTML = '';
    WK.chars.forEach((c, qi) => {
      const q = document.createElement('div'); q.className = 'q';
      q.innerHTML = `<div class="q-head">
          <div><label>第 ${qi + 1} 題 · 題目</label><input type="text" data-f="title" value="${esc(c.title)}"></div>
          <div><label>說明（要看哪裡）</label><input type="text" data-f="hint" value="${esc(c.hint)}"></div>
          <div><label>位置圖標示</label><select data-f="region">${REGIONS.map(([v, t]) => `<option value="${v}"${(c.region || '') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
          <div class="row-actions" style="margin:0">
            <button type="button" class="btn small" data-a="up" ${qi ? '' : 'disabled'}>↑</button>
            <button type="button" class="btn small" data-a="down" ${qi < WK.chars.length - 1 ? '' : 'disabled'}>↓</button>
            <button type="button" class="btn small danger" data-a="del">刪除</button></div>
        </div>
        <div class="opts">${c.options.map((o, oi) => `<div class="opt"><b>${String.fromCharCode(65 + oi)}</b>
          <input type="text" data-o="${oi}" value="${esc(o.label)}" placeholder="選項文字">
          <button type="button" class="btn small danger" data-delopt="${oi}" ${c.options.length > 2 ? '' : 'disabled'}>刪除</button></div>`).join('')}
          <button type="button" class="btn small" data-a="addopt">＋ 新增選項</button></div>
        <div class="matrix">${WK.species.map(s => {
          const cur = c.options.findIndex(o => o.sp.includes(s.id));
          return `<label>${esc(s.zh || s.id)}<select data-sp="${esc(s.id)}"><option value="-1">未定</option>${c.options.map((o, oi) =>
            `<option value="${oi}"${cur === oi ? ' selected' : ''}>${String.fromCharCode(65 + oi)}. ${esc(o.label)}</option>`).join('')}</select></label>`;
        }).join('')}</div>`;
      q.querySelectorAll('[data-f]').forEach(el => el.onchange = () => { c[el.dataset.f] = el.value; setDirty(); });
      q.querySelectorAll('input[data-o]').forEach(el => el.onchange = () => { c.options[+el.dataset.o].label = el.value; setDirty(); renderQuestions(); });
      q.querySelectorAll('[data-delopt]').forEach(el => el.onclick = () => {
        if (!confirm('刪除這個選項？選這個答案的種會變成「未定」。')) return;
        c.options.splice(+el.dataset.delopt, 1); setDirty(); renderQuestions();
      });
      q.querySelectorAll('select[data-sp]').forEach(el => el.onchange = () => {
        const id = el.dataset.sp, v = +el.value;
        c.options.forEach(o => { o.sp = o.sp.filter(x => x !== id); });
        if (v >= 0) c.options[v].sp.push(id);
        setDirty();
      });
      q.querySelector('[data-a="addopt"]').onclick = () => { c.options.push({ label: '新選項', sp: [] }); setDirty(); renderQuestions(); };
      q.querySelector('[data-a="del"]').onclick = () => {
        if (!confirm(`刪除第 ${qi + 1} 題「${c.title}」？`)) return;
        WK.chars.splice(qi, 1); setDirty(); renderQuestions();
      };
      q.querySelector('[data-a="up"]').onclick = () => { WK.chars.splice(qi - 1, 0, WK.chars.splice(qi, 1)[0]); setDirty(); renderQuestions(); };
      q.querySelector('[data-a="down"]').onclick = () => { WK.chars.splice(qi + 1, 0, WK.chars.splice(qi, 1)[0]); setDirty(); renderQuestions(); };
      box.appendChild(q);
    });
  }
  function renderKey() { renderSpTable(); renderNotes(); renderQuestions(); }

  $('#addSp').onclick = () => {
    const id = (prompt('新種的代號（種小名，小寫英文，例如 guttifer）') || '').trim();
    if (!id) return;
    if (!/^[a-z-]+$/.test(id)) return toast('代號只能是小寫英文字母', true);
    if (spIds().includes(id)) return toast('已經有這個代號了', true);
    WK.species.push({ id, zh: '', genus: 'Culicoides', subgenus: '' });
    curNote = id; setDirty(); renderKey();
  };
  $('#addQ').onclick = () => {
    WK.chars.push({ id: 'q' + Date.now().toString(36), title: '新題目', hint: '', region: '', options: [{ label: '有', sp: [] }, { label: '沒有', sp: [] }] });
    setDirty(); renderQuestions();
  };

  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    $('#tab-intro').hidden = b.dataset.tab !== 'intro';
    $('#tab-key').hidden = b.dataset.tab !== 'key';
  });

  async function save() {
    try {
      const r = await post('/__editor__/save-data', { files: {
        'species-notes': { data: NOTES, hash: HASH['species-notes'] },
        'wing-key-data': { data: WK, hash: HASH['wing-key-data'] },
      } });
      Object.assign(HASH, r.hashes); setDirty(false);
      toast('已儲存。要放上網站，請在維護工具按「同步到 GitHub」。');
    } catch (e) { toast('儲存失敗：' + e.message, true); }
  }
  $('#saveBtn').onclick = save;
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } });
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  setInterval(() => fetch('/__editor__/ping').catch(() => {}), 15000);

  post('/__editor__/load-data', {}).then(j => {
    NOTES = j['species-notes'].data || {}; HASH['species-notes'] = j['species-notes'].hash;
    WK = Object.assign({ species: [], notes: {}, chars: [] }, j['wing-key-data'].data); HASH['wing-key-data'] = j['wing-key-data'].hash;
    renderIntro(); renderKey();
  }).catch(e => toast('讀取資料失敗：' + e.message, true));
})();
