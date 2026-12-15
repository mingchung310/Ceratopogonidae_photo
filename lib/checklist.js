// 臺灣庫蠓種類紀錄頁（checklist.html）
// 表格內容來自 lib/checklist-data.js（tools/build_checklist.py 從結案報告附表一產生），這裡只負責版面與篩選。
(function () {
  'use strict';
  const D = window.CHECKLIST;
  const L = (zh, en) => (window.I18N ? I18N.L(zh, en) : zh);
  const EN = !!(window.I18N && I18N.en);
  const $id = id => document.getElementById(id);
  const strip = h => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const PN = p => (window.I18N ? I18N.place(p) : p);   // 英文模式顯示官方英文地名（lib/place-en.js）
  const normPlace = p => p.replace(/^台/, '臺');           // 篩選時「台中」「臺中」算同一縣市（顯示仍照原文）
  const PLACE_ORDER = ['基隆', '臺北', '桃園', '新竹', '苗栗', '臺中', '彰化', '南投', '雲林', '嘉義', '臺南', '高雄',
    '屏東', '宜蘭', '花蓮', '臺東', '澎湖', '金門', '馬祖', '臺灣'];
  const NEW_RE = /newly recorded from this study/i;

  // ── 本站標本數（data.js 內嵌的試算表）─────────────────────────
  const specCount = {};
  const zhCount = {};                                   // 試算表「中文名」欄：每個種各名稱出現次數
  try {
    const csv = (window.EMBEDDED_DATA && window.EMBEDDED_DATA.csv) || '';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < csv.length; i++) {
      const c = csv[i];
      if (q) { if (c === '"') { if (csv[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
    const h = (rows.shift() || []).map(s => s.trim());
    const gi = h.indexOf('Genus'), si = h.indexOf('Species'), zi = h.indexOf('中文名');
    rows.forEach(r => {
      if ((r[gi] || '').trim() !== 'Culicoides') return;
      const sp = (r[si] || '').trim();
      if (sp) specCount[sp] = (specCount[sp] || 0) + 1;
      const z = zi < 0 ? '' : (r[zi] || '').trim();
      if (sp && z) { const o = zhCount[sp] = zhCount[sp] || {}; o[z] = (o[z] || 0) + 1; }
    });
  } catch (e) { /* 沒有標本資料就不顯示連結 */ }

  // 本站中文名：試算表裡該種最常用的中文名，去掉後面的英文備註（如「new record」）與問號
  const siteZh = ep => {
    const o = zhCount[ep]; if (!o) return '';
    const top = Object.keys(o).sort((a, b) => o[b] - o[a])[0];
    return top.replace(/\s+[A-Za-z].*$/, '').replace(/[?？]+$/, '').trim();
  };

  // ── 整理資料 ────────────────────────────────────────────────
  const SP = [];
  D.groups.forEach((g, gi) => {
    g.key = 'g' + gi;
    g.species.forEach(s => {
      s.g = g;
      s.places = [...new Set(s.dist.map(r => normPlace(r.place)).filter(Boolean))];
      s.isNew = s.dist.some(r => NEW_RE.test(r.html));
      s.zh = siteZh(s.ep);                                                 // 本站（試算表）中文名
      s.zhLit = [...new Set(s.dist.flatMap(r => (r.html.match(/\[[\u4e00-\u9fff]+\]/g) || []).map(x => x.slice(1, -1))))]; // 表中文獻用過的中文名（和本站名稱相同的也列出）
      s.text = [s.zh, s.head, ...s.syn, s.distLabel, ...s.dist.map(r => r.place + ' ' + PN(r.place) + ' ' + r.html)].map(strip).join(' ').toLowerCase();
      SP.push(s);
    });
  });
  const placeCount = {};
  SP.forEach(s => s.places.forEach(p => { placeCount[p] = (placeCount[p] || 0) + 1; }));
  const places = Object.keys(placeCount).sort((a, b) =>
    (PLACE_ORDER.indexOf(a) + 1 || 99) - (PLACE_ORDER.indexOf(b) + 1 || 99));

  // ── 頁首數字 ────────────────────────────────────────────────
  const countUp = (el, n) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = n; return; }
    const t0 = performance.now(), dur = 900;
    const step = t => { const k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  countUp($id('ckStatSg'), D.groups.filter(g => !g.unplaced).length);
  countUp($id('ckStatGrp'), D.groups.filter(g => g.unplaced).length);
  countUp($id('ckStatSp'), SP.length);
  countUp($id('ckStatPl'), places.filter(p => p !== '臺灣').length);

  // ── 選單 ───────────────────────────────────────────────────
  const sgSel = $id('ckSg'), plSel = $id('ckPlace');
  D.groups.forEach(g => {
    const o = document.createElement('option');
    o.value = g.key;
    o.textContent = strip(g.head).replace(/\s+/g, ' ');
    o.setAttribute('data-i18n-skip', '');
    sgSel.appendChild(o);
  });
  places.forEach(p => {
    const o = document.createElement('option');
    o.value = p; o.textContent = `${PN(p)}${L('（', ' (')}${placeCount[p]}${L('）', ')')}`;
    o.setAttribute('data-i18n-skip', '');
    plSel.appendChild(o);
  });

  // 縣市條：每個縣市有紀錄的種數，點一下篩選
  const maxN = Math.max(...Object.values(placeCount));
  $id('ckPlaces').innerHTML = places.map(p =>
    `<button type="button" class="ck-pl" data-p="${p}" style="--k:${(placeCount[p] / maxN).toFixed(3)}" data-i18n-skip>` +
    `<span>${PN(p)}</span><b>${placeCount[p]}</b></button>`).join('');

  // ── 畫出全部 ────────────────────────────────────────────────
  const markZh = h => h.replace(/\[([一-鿿]+)\]/g, '<span class="ck-zh">[$1]</span>');
  const markEp = (h, ep) => h.startsWith(ep) ? `<b class="ck-ep"><i>${ep}</i></b>` + h.slice(ep.length) : h;
  const spLink = ep => {
    const n = specCount[ep];
    if (!n) return '';
    const href = 'specimens.html' + (EN ? '?lang=en' : '') + '#sp=' + encodeURIComponent('Culicoides ' + ep);
    return `<a class="ck-spec" href="${href}">${L(`本站 ${n} 隻標本 →`, `${n} specimens on this site →`)}</a>`;
  };
  const list = $id('ckList');
  list.innerHTML = D.groups.map(g => `
    <section class="ck-group" id="${g.key}" data-key="${g.key}">
      <div class="ck-ghead">
        <span class="ck-gno">${g.unplaced ? 'U' : ''}${String(g.no).padStart(2, '0')}</span>
        <div>
          <h2>${g.head}</h2>
          ${g.desc.map(d => `<p class="ck-gdesc">${d}</p>`).join('')}
        </div>
        <span class="ck-gcount">${L(g.species.length + ' 種', g.species.length + ' spp.')}</span>
      </div>
      ${g.species.map(s => `
      <article class="ck-sp" id="sp-${s.ep}" data-ep="${s.ep}">
        <div class="ck-sphead">
          <span class="ck-spno">${g.unplaced ? 'U' : ''}${g.no}.${s.no}</span>
          <div class="ck-namebox">
            <p class="ck-name">${markEp(s.head, s.ep)}</p>
            ${s.zh || s.zhLit.length ? `<p class="ck-zhname">${s.zh ? `<span class="ck-zhmain">${s.zh}</span>` : ''}${s.zhLit.length ? `<span class="ck-zhlit">${L('文獻', 'Lit.')}：${s.zhLit.join('／')}</span>` : ''}</p>` : ''}
          </div>
          ${spLink(s.ep)}
        </div>
        ${s.syn.length ? `<div class="ck-syn"><span class="ck-tag">${L('異名', 'Synonyms')}</span><ul>${s.syn.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''}
        <div class="ck-dist">
          <button type="button" class="ck-dtoggle" aria-expanded="false">
            <span class="ck-dlabel">${s.distLabel}</span>
            <span class="ck-chips">${s.dist.map(r => r.place ? `<span class="ck-chip" data-p="${normPlace(r.place)}">${PN(r.place)}</span>` : `<span class="ck-chip ck-chip-note">${r.html}</span>`).join('')}</span>
            <span class="ck-more">${L('看文獻紀錄', 'Show records')}</span>
          </button>
          <ul class="ck-drows">${s.dist.map(r => `<li data-p="${normPlace(r.place)}">${r.place ? `<b>${PN(r.place)}</b>` : ''}<span>${markZh(r.html)}</span></li>`).join('')}</ul>
        </div>
      </article>`).join('')}
    </section>`).join('');

  $id('ckRefs').innerHTML = (D.refs || []).map(r => `<li>${r}</li>`).join('');

  // 目錄：亞屬名後面加上表中的中文名（例如「二囊亞屬」「霍夫曼亞屬 (暫譯)」）
  const zhName = g => { const m = strip(g.head).match(/[\u4e00-\u9fff].*$/); return m ? m[0].trim() : ''; };
  const toc = $id('ckToc');
  toc.innerHTML = `<p class="filter-title">${L('亞屬', 'Subgenus')}</p>` + D.groups.map(g =>
    `<a href="#${g.key}" data-key="${g.key}" data-i18n-skip><span>${g.unplaced ? `<i>${g.name.trim()}</i> group` : `<i>${g.name.trim()}</i>`}${zhName(g) ? `<small>${zhName(g)}</small>` : ''}</span><b>${g.species.length}</b></a>`).join('');

  // 展開／收合文獻紀錄
  const setOpen = (art, on) => {
    art.classList.toggle('open', on);
    art.querySelector('.ck-dtoggle').setAttribute('aria-expanded', on);
    art.querySelector('.ck-more').textContent = on ? L('收合', 'Hide records') : L('看文獻紀錄', 'Show records');
  };
  list.addEventListener('click', e => {
    const b = e.target.closest('.ck-dtoggle');
    if (b) setOpen(b.closest('.ck-sp'), !b.closest('.ck-sp').classList.contains('open'));
  });
  let allOpen = false;
  $id('ckExpand').addEventListener('click', () => {
    allOpen = !allOpen;
    list.querySelectorAll('.ck-sp').forEach(a => setOpen(a, allOpen));
    $id('ckExpand').textContent = allOpen ? L('全部收合', 'Collapse all') : L('全部展開', 'Expand all');
  });

  // ── 篩選 ───────────────────────────────────────────────────
  let onlyNew = false;
  const searchEl = $id('ckSearch');
  function apply() {
    const q = searchEl.value.trim().toLowerCase();
    const sg = sgSel.value, pl = plSel.value;
    let n = 0;
    D.groups.forEach(g => {
      let gn = 0;
      g.species.forEach(s => {
        const ok = (!sg || g.key === sg) && (!pl || s.places.includes(pl)) && (!onlyNew || s.isNew) &&
          (!q || s.text.includes(q));
        const art = document.getElementById('sp-' + s.ep);
        art.hidden = !ok;
        if (ok) { gn++; n++; }
        art.querySelectorAll('[data-p]').forEach(x => x.classList.toggle('hit', !!pl && x.dataset.p === pl));
      });
      document.getElementById(g.key).hidden = gn === 0;
      const t = toc.querySelector(`[data-key="${g.key}"]`);
      t.classList.toggle('off', gn === 0);
      t.querySelector('b').textContent = gn;
    });
    document.querySelectorAll('.ck-pl').forEach(b => b.classList.toggle('on', b.dataset.p === pl));
    $id('ckNew').classList.toggle('on', onlyNew); $id('ckNew').setAttribute('aria-pressed', onlyNew);
    const filtered = !!(q || sg || pl || onlyNew);
    $id('ckClear').hidden = !filtered;
    $id('ckCount').innerHTML = n
      ? L(`共 <b>${n}</b> 種`, `<b>${n}</b> species`)
      : L('找不到符合的物種', 'No matching species');
  }
  searchEl.addEventListener('input', apply);
  sgSel.addEventListener('change', apply);
  plSel.addEventListener('change', apply);
  $id('ckNew').addEventListener('click', () => { onlyNew = !onlyNew; apply(); });
  $id('ckPlaces').addEventListener('click', e => {
    const b = e.target.closest('.ck-pl'); if (!b) return;
    plSel.value = plSel.value === b.dataset.p ? '' : b.dataset.p; apply();
  });
  $id('ckClear').addEventListener('click', () => {
    searchEl.value = ''; sgSel.value = ''; plSel.value = ''; onlyNew = false; apply();
  });
  apply();

  // 網址 #sp-種名：打開並捲到該種
  const fromHash = () => {
    const m = location.hash.match(/^#sp-(.+)$/);
    const a = m && document.getElementById('sp-' + decodeURIComponent(m[1]));
    if (!a) return;
    setOpen(a, true);
    a.classList.remove('flash'); void a.offsetWidth; a.classList.add('flash');
    a.scrollIntoView({ block: 'start' });
  };
  addEventListener('hashchange', fromHash);
  fromHash();

  if (window.LAST_UPDATED) {
    $id('foot-updated').textContent = window.LAST_UPDATED;
    $id('foot-updated-wrap').hidden = false;
  }
})();
