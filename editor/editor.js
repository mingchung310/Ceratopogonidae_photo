/* 網頁內容編輯器（由 page_editor.py 注入；線上網站不會載入此檔） */
(function () {
  'use strict';
  const CFG = window.__PAGE_EDITOR__;
  if (!CFG) return;

  // 可直接改文字的元素
  const EDITABLE = 'h1,h2,h3,h4,h5,h6,p,li,td,th,figcaption,dt,dd,blockquote,.filter-title,.filter-label';
  // 可新增／刪除的「段落型」元素
  const BLOCKS = new Set(['P', 'LI', 'H2', 'H3', 'H4', 'BLOCKQUOTE']);

  const originals = new Map();   // element -> 原本的 innerHTML
  const deleted = new Set();     // 被刪掉的原始元素 id
  const attrChanges = new Map(); // id -> {attr: value}
  let editing = true;
  let current = null;            // 目前游標所在的可編輯元素
  let saving = false;

  // ── 工具 ────────────────────────────────────────────────────────────
  const $ = (tag, props = {}, kids = []) => {
    const el = document.createElement(tag);
    Object.assign(el, props);
    kids.forEach(k => el.append(k));
    return el;
  };
  const edId = el => el.getAttribute('data-ed-id');
  const inUi = el => !!el.closest('.ped-ui');

  function cleanHTML(el) {
    const c = el.cloneNode(true);
    c.querySelectorAll('[data-ed-id],[data-ed-new],[contenteditable],[spellcheck]').forEach(n => {
      n.removeAttribute('data-ed-id'); n.removeAttribute('data-ed-new');
      n.removeAttribute('contenteditable'); n.removeAttribute('spellcheck');
    });
    // 去掉瀏覽器自動產生、沒有意義的標籤
    c.querySelectorAll('span:not([class]):not([style]), font').forEach(n => n.replaceWith(...n.childNodes));
    let h = c.innerHTML;
    h = h.replace(/(<br>\s*)+$/, '');   // 段落尾端多餘的換行
    return h;
  }
  function outerClean(el) {
    const c = el.cloneNode(false);
    ['data-ed-id', 'data-ed-new', 'contenteditable', 'spellcheck'].forEach(a => c.removeAttribute(a));
    c.classList.remove('ped-editable', 'ped-current');
    if (!c.classList.length) c.removeAttribute('class');
    if (!c.getAttribute('style')) c.removeAttribute('style');
    c.innerHTML = cleanHTML(el);
    return c.outerHTML;
  }

  // ── 決定哪些元素可編輯 ──────────────────────────────────────────────
  function isCandidate(el) {
    if (!el.matches(EDITABLE)) return false;
    if (!edId(el) && !el.hasAttribute('data-ed-new')) return false;  // 由程式動態產生的，不改
    if (el.id || el.querySelector('[id]')) return false;              // 程式會填內容的
    if (el.closest('header, footer, .modal-overlay, script, .ped-ui')) return false;
    if (el.querySelector('img, table, ul, ol, div, ' + EDITABLE)) return false; // 只編最內層
    return true;
  }
  function makeEditable(el) {
    el.contentEditable = 'true';
    el.spellcheck = false;
    el.classList.add('ped-editable');
    if (edId(el) && !originals.has(el)) originals.set(el, cleanHTML(el));
  }
  function setup() {
    document.querySelectorAll(EDITABLE).forEach(el => { if (isCandidate(el)) makeEditable(el); });
    document.querySelectorAll('img[data-ed-id]').forEach(img => {
      if (!img.closest('header, footer, .modal-overlay')) img.classList.add('ped-img');
    });
  }
  function setEditing(on) {
    editing = on;
    document.querySelectorAll('.ped-editable').forEach(el => el.contentEditable = on ? 'true' : 'false');
    document.body.classList.toggle('ped-preview', !on);
    modeBtn.textContent = on ? '👁 預覽' : '✏️ 回到編輯';
    hideFormatBar();
  }

  // ── 計算修改 ────────────────────────────────────────────────────────
  function collectOps() {
    const ops = [];
    originals.forEach((orig, el) => {
      if (!el.isConnected) return;
      const now = cleanHTML(el);
      if (now !== orig) ops.push({ op: 'html', id: +edId(el), html: now });
    });
    deleted.forEach(id => ops.push({ op: 'delete', id: +id }));
    attrChanges.forEach((attrs, id) => ops.push({ op: 'attr', id: +id, attrs }));
    // 新增的段落：接在前一個原本就有的元素後面
    const handled = new Set();
    document.querySelectorAll('[data-ed-new]').forEach(el => {
      if (handled.has(el)) return;
      // 找出連續的新元素群
      let first = el;
      while (first.previousElementSibling && first.previousElementSibling.hasAttribute('data-ed-new'))
        first = first.previousElementSibling;
      const group = [];
      let n = first;
      while (n && n.hasAttribute('data-ed-new')) { group.push(n); handled.add(n); n = n.nextElementSibling; }
      const html = group.filter(g => g.textContent.trim()).map(outerClean);
      if (!html.length) return;
      const prev = first.previousElementSibling;
      if (prev && edId(prev)) ops.push({ op: 'after', id: +edId(prev), html });
      else if (n && edId(n)) ops.push({ op: 'before', id: +edId(n), html });
    });
    return ops;
  }
  function refreshStatus() {
    const n = collectOps().length;
    statusEl.textContent = n ? `有 ${n} 處修改尚未儲存` : '沒有未儲存的修改';
    statusEl.className = 'ped-status' + (n ? ' ped-dirty' : '');
    saveBtn.disabled = !n || saving;
    return n;
  }

  // ── 儲存 ────────────────────────────────────────────────────────────
  async function post(url, data) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Editor-Token': CFG.token },
      body: JSON.stringify(data),
    });
    const j = await r.json().catch(() => ({ error: '伺服器沒有回應，編輯器視窗是否已關閉？' }));
    if (!r.ok || j.error) throw new Error(j.error || r.statusText);
    return j;
  }
  async function save() {
    const ops = collectOps();
    if (!ops.length || saving) return;
    saving = true; saveBtn.disabled = true;
    statusEl.textContent = '儲存中…';
    try {
      await post('/__editor__/save', { file: CFG.file, hash: CFG.hash, ops });
      sessionStorage.setItem('ped-scroll', String(window.scrollY));
      sessionStorage.setItem('ped-saved', '1');
      window.removeEventListener('beforeunload', beforeUnload);
      location.reload();
    } catch (e) {
      saving = false;
      refreshStatus();
      toast('儲存失敗：' + e.message, true);
    }
  }

  // ── 文字格式工具列 ──────────────────────────────────────────────────
  const fmtBar = $('div', { className: 'ped-ui ped-fmt' });
  function fmtButton(label, title, fn) {
    const b = $('button', { type: 'button', innerHTML: label, title });
    b.addEventListener('mousedown', e => e.preventDefault()); // 不要讓游標跑掉
    b.addEventListener('click', () => { fn(); refreshStatus(); });
    fmtBar.append(b);
    return b;
  }
  fmtButton('<b>B</b>', '粗體（Ctrl+B）', () => document.execCommand('bold'));
  fmtButton('<i>I</i>', '斜體／學名（Ctrl+I）', () => document.execCommand('italic'));
  fmtButton('🔗', '把選取的文字加上連結', () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return toast('請先選取要加連結的文字', true);
    const url = prompt('連結網址：', 'https://');
    if (url && url !== 'https://') {
      document.execCommand('createLink', false, url);
      current && current.querySelectorAll('a[href]').forEach(a => {
        if (a.getAttribute('href') === url) { a.target = '_blank'; a.rel = 'noopener'; }
      });
    }
  });
  fmtButton('⛓️‍💥', '移除連結', () => document.execCommand('unlink'));
  fmtButton('🧹', '清除選取文字的格式', () => document.execCommand('removeFormat'));
  const addBtn = fmtButton('＋ 新段落', '在下方新增一個段落', () => addBlockAfter(current));
  const delBtn = fmtButton('🗑 刪除', '刪除這整個段落', () => deleteBlock(current));
  delBtn.classList.add('ped-danger');

  function showFormatBar(el) {
    current = el;
    document.querySelectorAll('.ped-current').forEach(n => n.classList.remove('ped-current'));
    el.classList.add('ped-current');
    const block = BLOCKS.has(el.tagName);
    addBtn.style.display = delBtn.style.display = block ? '' : 'none';
    fmtBar.style.display = 'flex';
    positionFormatBar();
  }
  function positionFormatBar() {
    if (!current || fmtBar.style.display === 'none') return;
    const r = current.getBoundingClientRect();
    const h = fmtBar.offsetHeight;
    let top = r.top - h - 6;
    if (top < 70) top = r.bottom + 6;
    fmtBar.style.top = Math.max(4, top) + 'px';
    fmtBar.style.left = Math.max(4, Math.min(r.left, window.innerWidth - fmtBar.offsetWidth - 8)) + 'px';
  }
  function hideFormatBar() {
    fmtBar.style.display = 'none';
    document.querySelectorAll('.ped-current').forEach(n => n.classList.remove('ped-current'));
    current = null;
  }

  function addBlockAfter(el) {
    if (!el) return;
    const tag = el.tagName === 'LI' ? 'li' : 'p';
    const n = document.createElement(tag);
    if (el.tagName === 'P' && el.getAttribute('style')) n.setAttribute('style', el.getAttribute('style'));
    n.setAttribute('data-ed-new', '1');
    n.innerHTML = '<br>';
    el.after(n);
    makeEditable(n);
    n.focus();
    showFormatBar(n);
    return n;
  }
  function deleteBlock(el) {
    if (!el) return;
    const text = el.textContent.trim();
    if (text && !confirm('確定要刪除這個段落嗎？\n\n「' + text.slice(0, 60) + (text.length > 60 ? '…' : '') + '」')) return;
    if (edId(el)) { deleted.add(edId(el)); originals.delete(el); }
    el.remove();
    hideFormatBar();
    refreshStatus();
  }

  // ── 圖片面板 ────────────────────────────────────────────────────────
  const imgPanel = $('div', { className: 'ped-ui ped-imgpanel' });
  const imgPreview = $('img');
  const altInput = $('input', { type: 'text', placeholder: '圖片的文字說明（給螢幕閱讀器與搜尋引擎）' });
  const fileInput = $('input', { type: 'file', accept: 'image/*', hidden: true });
  const replaceBtn = $('button', { type: 'button', className: 'ped-primary', textContent: '📁 從電腦選一張圖片替換' });
  const closeImgBtn = $('button', { type: 'button', textContent: '完成' });
  imgPanel.append(
    $('div', { className: 'ped-imgpanel-title', textContent: '編輯圖片' }),
    imgPreview, replaceBtn, fileInput,
    $('label', { textContent: '替代文字' }), altInput,
    $('p', { className: 'ped-hint', textContent: '圖片下方的說明文字，直接在網頁上點那行字修改。新圖片會存到 image_for_web/ 資料夾。' }),
    closeImgBtn,
  );
  let currentImg = null;
  function setAttrChange(img, name, value) {
    const id = edId(img);
    const a = attrChanges.get(id) || {};
    a[name] = value;
    attrChanges.set(id, a);
    refreshStatus();
  }
  function openImgPanel(img) {
    currentImg = img;
    imgPreview.src = img.src;
    altInput.value = img.getAttribute('alt') || '';
    imgPanel.style.display = 'block';
    hideFormatBar();
  }
  replaceBtn.onclick = () => fileInput.click();
  closeImgBtn.onclick = () => { imgPanel.style.display = 'none'; currentImg = null; };
  altInput.oninput = () => { if (currentImg) { currentImg.alt = altInput.value; setAttrChange(currentImg, 'alt', altInput.value); } };
  fileInput.onchange = async () => {
    const f = fileInput.files[0];
    fileInput.value = '';
    if (!f || !currentImg) return;
    if (f.size > 30 * 1024 * 1024) return toast('圖片太大（超過 30MB）', true);
    replaceBtn.disabled = true; replaceBtn.textContent = '上傳中…';
    try {
      const data = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result).split(',')[1]);
        fr.onerror = rej;
        fr.readAsDataURL(f);
      });
      const { src } = await post('/__editor__/upload', { name: f.name, data });
      currentImg.removeAttribute('srcset');
      currentImg.src = src;
      imgPreview.src = src;
      setAttrChange(currentImg, 'src', src);
      toast('已換成 ' + src + '（記得按儲存）');
    } catch (e) {
      toast('上傳失敗：' + e.message, true);
    } finally {
      replaceBtn.disabled = false; replaceBtn.textContent = '📁 從電腦選一張圖片替換';
    }
  };

  // ── 底部主工具列 ────────────────────────────────────────────────────
  const bar = $('div', { className: 'ped-ui ped-bar' });
  const statusEl = $('span', { className: 'ped-status' });
  const saveBtn = $('button', { type: 'button', className: 'ped-primary', textContent: '💾 儲存' , title: 'Ctrl+S' });
  const modeBtn = $('button', { type: 'button', textContent: '👁 預覽' });
  const discardBtn = $('button', { type: 'button', textContent: '↩ 放棄修改' });
  const helpBtn = $('button', { type: 'button', textContent: '？說明' });
  const quitBtn = $('button', { type: 'button', className: 'ped-danger', textContent: '⏻ 結束編輯器' });
  const spBtn = $('button', { type: 'button', textContent: '🦟 物種介紹／翅斑', title: '編輯物種介紹文字與翅斑檢索資料' });
  bar.append(
    $('span', { className: 'ped-badge', textContent: '✏️ 編輯模式 · ' + CFG.file }),
    statusEl, saveBtn, modeBtn, discardBtn, spBtn, helpBtn, quitBtn,
  );
  spBtn.onclick = () => {
    if (refreshStatus() && !confirm('這一頁還有修改沒有儲存，確定要離開嗎？')) return;
    window.removeEventListener('beforeunload', beforeUnload);
    location.href = '/__editor__/species.html';
  };
  const help = $('div', { className: 'ped-ui ped-help', innerHTML: `
    <b>怎麼用</b>
    <ul>
      <li>點網頁上的文字直接打字修改（虛線框起來的地方都能改）。</li>
      <li>選取文字後可用上方小工具列：<b>B</b> 粗體、<i>I</i> 斜體（學名用）、加連結。</li>
      <li><b>Enter</b> 會新增一個段落；<b>Shift+Enter</b> 只換行。</li>
      <li>點圖片可以換成電腦裡的另一張圖。</li>
      <li>改錯了可按 <b>Ctrl+Z</b> 復原；或按「放棄修改」回到上次儲存的樣子。</li>
      <li>按 <b>💾 儲存</b> 或 <b>Ctrl+S</b> 寫回 HTML 檔，每次儲存前都會自動備份到 editor_backups/。</li>
      <li>上方選單可以切換到其他頁面繼續編輯（記得先儲存）。</li>
      <li>改好之後，打開維護工具按「同步到 GitHub」，網站約 1～2 分鐘後更新。</li>
      <li>編輯完按「⏻ 結束編輯器」關閉（直接關分頁，幾分鐘後也會自動關閉）。</li>
      <li>標本資料（名稱、採集資訊等）來自 Google Sheets，請到 Sheets 修改。</li>
      <li>物種介紹文字、翅斑檢索的題目和特徵：按「🦟 物種介紹／翅斑」。</li>
    </ul>` });
  const toastEl = $('div', { className: 'ped-ui ped-toast' });
  let toastTimer;
  function toast(msg, bad) {
    toastEl.textContent = msg;
    toastEl.classList.toggle('ped-bad', !!bad);
    toastEl.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.style.display = 'none', bad ? 6000 : 3000);
  }

  saveBtn.onclick = save;
  quitBtn.onclick = async () => {
    if (refreshStatus() && !confirm('還有修改沒有儲存，確定要結束嗎？（未儲存的修改會消失）')) return;
    try { await post('/__editor__/quit', {}); } catch (_) {}
    window.removeEventListener('beforeunload', beforeUnload);
    clearInterval(pingTimer);
    document.body.innerHTML = '<div style="max-width:520px;margin:20vh auto;text-align:center;color:#e8e4da;'
      + 'font-family:Microsoft JhengHei,sans-serif;line-height:1.8"><h2 style="color:#e8c96d">網頁編輯器已關閉</h2>'
      + '<p>可以關掉這個分頁了。<br>要發布到網站，請在維護工具按「同步到 GitHub」。</p></div>';
  };
  // 定時告訴編輯器「分頁還開著」；分頁都關掉後編輯器會自動結束
  const pingTimer = setInterval(() => fetch('/__editor__/ping').catch(() => {}), 15000);
  modeBtn.onclick = () => setEditing(!editing);
  helpBtn.onclick = () => help.classList.toggle('ped-open');
  discardBtn.onclick = () => {
    if (!refreshStatus() || confirm('放棄所有尚未儲存的修改？')) {
      window.removeEventListener('beforeunload', beforeUnload);
      location.reload();
    }
  };

  // ── 事件 ────────────────────────────────────────────────────────────
  function beforeUnload(e) {
    if (collectOps().length) { e.preventDefault(); e.returnValue = ''; }
  }
  window.addEventListener('beforeunload', beforeUnload);

  document.addEventListener('focusin', e => {
    const el = e.target.closest && e.target.closest('.ped-editable');
    if (el && editing) showFormatBar(el);
  });
  document.addEventListener('mousedown', e => {
    if (inUi(e.target)) return;
    if (!e.target.closest('.ped-editable')) hideFormatBar();
  });
  document.addEventListener('input', e => {
    if (e.target.closest && e.target.closest('.ped-editable')) { refreshStatus(); positionFormatBar(); }
  });
  window.addEventListener('scroll', positionFormatBar, { passive: true });
  window.addEventListener('resize', positionFormatBar);

  // 編輯模式下點連結不跳頁；點圖片打開圖片面板
  document.addEventListener('click', e => {
    if (!editing || inUi(e.target)) return;
    const img = e.target.closest('img.ped-img');
    if (img) { e.preventDefault(); e.stopPropagation(); openImgPanel(img); return; }
    if (e.target.closest('.ped-editable a')) e.preventDefault();
  }, true);

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
    const el = e.target.closest && e.target.closest('.ped-editable');
    if (!el || !editing) return;
    if (e.key === 'Enter' && !e.isComposing) {   // 中文輸入法選字時不攔截
      e.preventDefault();
      if (!e.shiftKey && (el.tagName === 'P' || el.tagName === 'LI')) splitBlock(el);
      else if (!/^H\d$/.test(el.tagName)) document.execCommand('insertLineBreak');
    }
  });

  // Enter：把游標後面的文字移到新段落
  function splitBlock(el) {
    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const tail = document.createRange();
    tail.setStart(range.endContainer, range.endOffset);
    tail.setEndAfter(el.lastChild || el);
    if (!el.contains(tail.endContainer) && tail.endContainer !== el) tail.setEnd(el, el.childNodes.length);
    const frag = tail.extractContents();
    const n = addBlockAfter(el);
    if (frag.textContent.trim() || frag.querySelector && frag.querySelector('img')) {
      n.innerHTML = '';
      n.append(frag);
    }
    if (!el.innerHTML.trim()) el.innerHTML = '<br>';
    const r = document.createRange();
    r.setStart(n, 0); r.collapse(true);
    sel.removeAllRanges(); sel.addRange(r);
    refreshStatus();
  }

  // 貼上時只貼純文字，避免 Word / 網頁的雜亂格式
  document.addEventListener('paste', e => {
    if (!e.target.closest || !e.target.closest('.ped-editable')) return;
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text.replace(/\r?\n+/g, ' '));
  });
  // 拖曳東西進來（例如圖片）會弄亂版面，擋掉
  document.addEventListener('drop', e => { if (e.target.closest && e.target.closest('.ped-editable')) e.preventDefault(); });

  // ── 啟動 ────────────────────────────────────────────────────────────
  document.body.append(bar, fmtBar, imgPanel, help, toastEl);
  document.body.classList.add('ped-on');
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (_) {}
  // 等頁面自己的程式跑完再標記（避免把動態內容當成可編輯）
  setTimeout(() => {
    setup();
    refreshStatus();
    const y = sessionStorage.getItem('ped-scroll');
    if (y !== null) { window.scrollTo(0, +y); sessionStorage.removeItem('ped-scroll'); }
    if (sessionStorage.getItem('ped-saved')) { sessionStorage.removeItem('ped-saved'); toast('✓ 已儲存到 ' + CFG.file); }
  }, 0);
})();
