// 中／英文切換（每一頁在 <head> 載入）
//
// 三種翻譯方式：
//   1. 介面文字（選單、按鈕、說明）：下方 DICT 對照表，或元素上的 data-en="英文 HTML"、
//      data-en-title / data-en-placeholder / data-en-aria-label；程式產生的文字用 I18N.L('中文', 'English')。
//   2. 內文（作者提供的英文）：在中文段落後面放一個 lang="en" 的同類元素，例如
//        <p>中文段落</p>
//        <p lang="en">English paragraph</p>
//      中文模式只顯示中文，英文模式顯示英文並藏起它前面的中文段落。還沒有英文的段落就維持中文。
//   3. 物種介紹的英文：lib/species-notes.js 每個種可加 intro_en / refs_en。
//
// 網頁編輯器（window.__PAGE_EDITOR__）裡一律是中文模式，並且同時顯示中英文段落方便修改，
// 不會把翻譯後的文字存回 HTML。
(function () {
  'use strict';
  const KEY = 'site-lang';
  const EDITOR = () => !!window.__PAGE_EDITOR__ ||
    (location.hostname === '127.0.0.1' && +location.port >= 8090 && +location.port < 8110);   // 網頁編輯器

  let lang = 'zh';
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'en' || q === 'zh') localStorage.setItem(KEY, q);
    lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'zh';
  } catch (e) { /* 本機檔案或隱私模式不能存設定：維持中文 */ }
  if (EDITOR()) lang = 'zh';
  const EN = lang === 'en';

  const root = document.documentElement;
  root.dataset.lang = lang;
  if (EN) root.lang = 'en';
  if (EDITOR()) root.dataset.editor = '1';

  // ── 介面文字對照表（整段文字完全相同才替換）──────────────────────
  const LAB = 'Insect Parasites and Behavior Laboratory, Department of Entomology, National Taiwan University';
  const TITLE = 'Image Collection of Culicoides Specimens of Taiwan';
  const DICT = {
    // 頁首、頁尾
    '台灣庫蠓標本影像': TITLE,
    '認識庫蠓': 'About',
    '標本影像': 'Specimens',
    '翅斑檢索': 'Wing Key', '(建構中)': '(under construction)',
    'DNA 比對': 'DNA',
    '種類紀錄': 'Checklist',
    '台灣庫蠓標本影像 © 國立臺灣大學昆蟲學系　昆蟲寄生蟲與行為研究室 · 持續收錄中':
      TITLE + ' © ' + LAB + ' · Continuously updated',
    '本站網頁程式與版面在 AI（Claude）協助下製作；標本資料、照片、物種鑑定與介紹文字均由作者提供。':
      'The site’s code and layout were built with help from AI (Claude). Specimen data, photos, identifications and descriptive texts are provided by the authors.',
    '最後更新：': 'Last updated: ',
    // 認識庫蠓頁
    '// 本頁目錄': '// Contents', '本頁目錄': 'Contents', '回到文中': 'Back to the text',
    '如何引用本站': 'How to Cite',
    '作者群': 'Authors',
    '經費來源': 'Funding',
    '照片使用': 'Photo use',
    '聯絡我們': 'Contact',
    '實驗室': 'Laboratory',
    '國立臺灣大學昆蟲學系　昆蟲寄生蟲與行為研究室': LAB,
    '複製': 'Copy',
    '✓ 已複製': '✓ Copied', '請手動選取': 'Please select it manually',
    '展開完整文字': 'Show full text',
    '引用本站': 'How to Cite',
    '（完整書目待補）': ' (full citation to be added)',
    // 共用
    '關閉（Esc）': 'Close (Esc)',
    '放大': 'Zoom in',
    '縮小': 'Zoom out',
    '還原': 'Reset',
    '載入中…': 'Loading…',

    // 標本影像頁
    '點選標本可放大檢視': 'Click a specimen to view it enlarged',
    'Specimen Image Gallery · 點選標本可放大檢視': 'Specimen Image Gallery · Click a specimen to view it enlarged',
    '標本': 'Specimens', '物種': 'Species', '採集地': 'Locality', '照片': 'Photos',
    '篩選': 'Filters', '屬': 'Genus', '亞屬': 'Subgenus', '種': 'Species', '性別': 'Sex',
    '採集地（鄉鎮）': 'Locality (township)', '採集地（地點）': 'Locality (site)',
    '全部': 'All', '全部屬': 'All genera', '全部亞屬': 'All subgenera', '全部種': 'All species',
    '全部性別': 'All sexes', '全部鄉鎮': 'All townships', '全部地點': 'All sites',
    'COI 序列': 'COI sequence', '有無序列皆可': 'With or without',
    '✕ 清除篩選': '✕ Clear filters', '清除篩選': 'Clear filters',
    '搜尋名稱、採集地、寄主…': 'Search name, locality, host…',
    '地圖': 'Map', '物種一覽': 'By species', '顯示／隱藏採集地地圖': 'Show / hide the locality map',
    '以物種為單位瀏覽': 'Browse by species', '排序': 'Sort',
    '依編號排序': 'Sort by number', '採集日期：新→舊': 'Collection date: newest first', '採集日期：舊→新': 'Collection date: oldest first',
    '採集地地圖': 'Locality map',
    '圖資：內政部國土測繪中心': 'Map data: National Land Surveying and Mapping Center, Ministry of the Interior',
    '共': 'Showing', '筆': 'specimens',
    '找不到符合的標本': 'No matching specimens', '找不到符合的物種': 'No matching species', '沒有符合的種類': 'No matching species', '目前的選擇組合找不到符合的種，可以檢查看看有沒有選錯的題目，或按「全部重來」。': 'No species match this combination of choices. Check whether any answer was picked by mistake, or press “Start over”.',
    '取消地圖上的選取': 'Clear the map selection', '地圖選取': 'Map selection',
    '目前條件下沒有可標在地圖上的標本': 'No specimens with coordinates match the current filters',
    '沒有座標': 'No coordinates', '其他': 'Other', '未記錄': 'Not recorded',
    '（未填採集地）': '(no locality)', '（未填名稱）': '(unnamed)',
    // 看圖視窗
    '‹ 上一隻': '‹ Previous', '下一隻 ›': 'Next ›',
    '上一隻標本（↑）': 'Previous specimen (↑)', '下一隻標本（↓）': 'Next specimen (↓)',
    '上一張照片（←）': 'Previous photo (←)', '下一張照片（→）': 'Next photo (→)',
    '縮小（-）': 'Zoom out (-)', '還原（0）': 'Reset (0)', '放大（+）': 'Zoom in (+)',
    '這隻標本還沒有照片': 'No photos of this specimen yet',
    '採集者': 'Collector', '寄主': 'Host', '鑑定者': 'Identified by',
    '在 Google 地圖開啟 ↗': 'Open in Google Maps ↗',
    '鍵盤：': 'Keyboard: ', '換照片': 'photo', '換標本': 'specimen',
    '滑鼠：滾輪縮放、拖曳移動、雙擊放大／還原': 'Mouse: wheel to zoom, drag to move, double-click to zoom / reset',
    '關閉': 'close',
    '雙指縮放、拖曳移動、點兩下放大／還原': 'Pinch to zoom, drag to move, double-tap to zoom / reset',
    '左右滑動換照片': 'Swipe left or right for the next photo',
    '🔗 複製這隻標本的連結': '🔗 Copy link to this specimen',
    '🔗 複製這個物種的連結': '🔗 Copy link to this species',
    '✓ 已複製連結': '✓ Link copied',
    '全球生物多樣性資訊機構：全世界的分布紀錄': 'GBIF: occurrence records worldwide',
    'BOLD：DNA 條碼資料': 'BOLD: DNA barcode data',
    'NCBI：分類與基因序列': 'NCBI: taxonomy and gene sequences',
    '翅膀': 'Wing', '頭部': 'Head', '觸角': 'Antenna', '觸鬚': 'Palp', '口器': 'Mouthparts', '胸部': 'Thorax',
    '足': 'Leg', '腹部': 'Abdomen', '精囊': 'Spermathecae', '生殖器': 'Genitalia', '全身': 'Habitus',
    // 物種介紹
    'SPECIES · 物種介紹': 'SPECIES', '種群': 'Group', '外部資料庫': 'Databases', '參考文獻': 'References',
    '翅斑': 'Wing pattern', '用翅斑檢索比對 →': 'Compare with the wing key →',
    // 並排比較
    '並排比較': 'Compare', '開始比較': 'Compare now', '清空': 'Clear', '清空比較清單': 'Clear the compare list',
    '部位': 'Part', '同步縮放、移動': 'Zoom and pan together',
    '加入並排比較': 'Add to comparison', '從比較清單移除': 'Remove from comparison', '移除': 'Remove',
    '再選一隻標本（按方塊左上角的 ⧉）': 'Pick one more specimen (the ⧉ at a tile’s top left)',
    '✓ 已加入比較（再按一下移除）': '✓ Added to comparison (click again to remove)',

    // 翅斑檢索頁
    'Wing-pattern Picture Key · 看翅膀斑紋，一步步縮小範圍': 'Wing-pattern Picture Key · Narrow down the species step by step',
    '符合的種': 'Matching species', '收錄的種': 'Species in key',
    'HOW TO USE · 使用方式': 'HOW TO USE', '↺ 全部重來': '↺ Start over',
    '庫蠓翅膀示意圖': 'Culicoides wing diagram',
    '本站尚無標本照片': 'No specimen photos on this site yet',
    '第1前緣淡斑': 'First costal pale spot', '第2徑室': 'Second radial cell', '翅端（第5徑室）': 'Wing tip (cell R5)',
    'M1 室': 'Cell M1', 'M2 室': 'Cell M2', 'M4 室': 'Cell M4', '翅基／臀室': 'Wing base / anal cell', '翅基': 'Wing base', '無例圖': 'No example image', '✓ 選這個': '✓ Choose this', '取消選擇': 'Unselect',
    '還剩': '', '種 ↓': 'species left ↓',

    // 種類紀錄頁
    '臺灣庫蠓種類紀錄': 'Checklist of Taiwanese Culicoides',
    '未定亞屬種群': 'Unplaced groups', '縣市': 'Counties',
    '資料來源：': 'Source: ', '（計畫結案報告）': ' (project final report)',
    '搜尋學名、異名、中文名、文獻…': 'Search names, synonyms, Chinese names, references…',
    '引用文獻：': 'Cite as: ',
    '全部縣市': 'All counties', '本研究新紀錄': 'New records (this study)',
    '全部展開': 'Expand all', '全部收合': 'Collapse all', '本表引用文獻': 'References cited in the table',
    '亞屬目錄': 'Subgenera', '各縣市紀錄種數': 'Species recorded per county',
    // DNA 比對頁
    'DNA 序列比對': 'DNA Sequence Matching',
    'COI Barcode Matching · 貼上序列，和本站標本的序列逐一比對': 'COI Barcode Matching · Paste a sequence and compare it with every specimen on this site',
    '參考序列': 'Reference sequences', '涵蓋名稱': 'Names covered',
    'PHYLOGENY · 本站序列親緣樹': 'PHYLOGENY', '本站序列的圓形親緣樹': 'Circular tree of this site’s sequences',
    '縮放親緣樹': 'Zoom the tree', '按 ＋ 放大看名稱 · 可拖曳': 'Press ＋ to read names · drag to move',
    'PASTE SEQUENCE · 貼上序列': 'PASTE SEQUENCE', '開始比對': 'Match', '放一段範例': 'Try an example',
    '讀取檔案': 'Open file', '清除': 'Clear', 'HOW IT WORKS · 怎麼比': 'HOW IT WORKS',
    'clavipalpis 群': 'clavipalpis group', '其他／未填亞屬': 'Other / no subgenus',
    'Trichohelea（鋏蠓屬）': 'Trichohelea (Forcipomyia)', '（鋏蠓屬）': ' (Forcipomyia)',
    '你的序列': 'Your sequence', '▶ 你的序列': '▶ Your sequence', '你的序列 ◀': 'Your sequence ◀', '完成': 'Done', '下載結果（CSV）': 'Download results (CSV)',
    '序列名稱': 'Sequence', '長度': 'Length', '最像的種': 'Best match', '相似度': 'Identity',
    '最像的標本': 'Closest specimen', '判讀': 'Interpretation',
    '點任一列，下方會顯示那條序列的詳細結果，並把它插到上方親緣樹。': 'Click a row to see details below and place that sequence on the tree above.',
    '太短（< 100 bp），未比對': 'Too short (< 100 bp), not matched',
    '重疊太少，無法比對': 'Too little overlap to compare', '很可能是這個種': 'Likely this species',
    '接近，但不確定': 'Close, but uncertain', '本站沒有相近的序列': 'No close sequence on this site',
    '請先貼上序列。': 'Please paste a sequence first.',
    '看比對': 'Alignment', '收起': 'Hide',
    '長條從 75% 起算。名稱依親緣樹的 OTU 分群；點名稱可看這一群的所有標本。': 'Bars start at 75%. Names follow the OTUs of the tree; click a name to see all specimens in that group.',
    '依名稱': 'By name', '已自動轉成反向互補': 'reverse-complemented automatically',
    '（會自動帶入序列）': ' (sequence filled in automatically)', '（需自行貼上）': ' (paste it yourself)',
    '到外部資料庫比對：': 'Search external databases: ',
    '（會自動帶入序列） ·': ' (sequence filled in automatically) ·',
    '未定名': 'Unnamed',
  };

  // 含數字的句子：[規則, 英文]
  const PATTERNS = [
    [/^另有 (\d+) 隻標本尚未鑑定到種$/, '$1 more specimens not yet identified to species'],
    [/^(\d+) 個採集點 · 點一下只看該地點的標本$/, '$1 sites · click one to show only its specimens'],
    [/^(\d+) 個採集點 · 點一下只看該地點的標本 · 另有 (\d+) 隻沒有座標，未標在地圖上$/, '$1 sites · click one to show only its specimens · $2 specimens without coordinates are not mapped'],
    [/^目前條件下沒有可標在地圖上的標本 · 另有 (\d+) 隻沒有座標，未標在地圖上$/, 'No specimens with coordinates match the current filters · $1 specimens without coordinates are not mapped'],
    [/^(\d+) 隻$/, '$1 specimens'],
    [/^隻$/, 'specimens'], [/^隻 ·$/, 'specimens ·'], [/^個鄉鎮$/, 'townships'],
    [/^隻（(.+)）$/, 'specimens ($1)'],
    [/^個鄉鎮：(.+)$/, 'townships: $1'],
    [/^看(.+)的所有標本 →$/, 'See all specimens of $1 →'],
    [/^本站 (\d+) 隻標本 →$/, '$1 specimens on this site →'],
    [/^(\d+) 種$/, '$1 species'],
    [/^例：(.+)$/, 'e.g. $1'],
    [/^(.+)（無座標）$/, '$1 (no coordinates)'],
    [/^(\d+) 條序列$/, '$1 sequences'],
    [/^比對中… (\d+) \/ (\d+)$/, 'Matching… $1 / $2'],
    [/^比對中…$/, 'Matching…'],
    [/^最接近 (.+) · ([\d.]+%)$/, 'Closest: $1 · $2'],
    [/^(\d+) 隻標本：(.+)$/, '$1 specimens: $2'],
    [/^(.+) (\d+) 隻標本：(.+)$/, '$1 · $2 specimens: $3'],
    [/^翅端 · 底圖：(.+)$/, 'Wing tip · base image: $1'],
    [/^(.+) 等$/, '$1 etc.'],
  ];
  const TITLES = {
    'index.html': 'About Culicoides', 'specimens.html': 'Specimens', 'key.html': 'Wing Key (under construction)', 'dna.html': 'DNA Matching', 'checklist.html': 'Checklist',
  };

  const CJK = /[㐀-鿿]/;
  const norm = s => s.replace(/\s+/g, ' ').trim();
  Object.keys(DICT).forEach(k => { const n = norm(k); if (n !== k) { DICT[n] = DICT[k]; delete DICT[k]; } });
  const tr = s => {
    const k = norm(s);
    if (Object.prototype.hasOwnProperty.call(DICT, k)) return DICT[k];
    for (const [re, to] of PATTERNS) if (re.test(k)) return k.replace(re, to);
    return null;
  };
  const SKIP = 'script,style,textarea,pre,body [lang="en"],[data-i18n-skip]';

  function translateTree(el) {
    if (!EN || !el) return;
    if (el.nodeType === 3) { const p = el.parentElement; if (p && !p.closest(SKIP)) textNode(el); return; }
    if (el.nodeType !== 1 || el.closest(SKIP)) return;
    // data-en：整個元素換成英文（保留裡面有 id 的元素，程式之後還會填它們）
    const swaps = el.matches('[data-en]') ? [el] : [];
    swaps.push(...el.querySelectorAll('[data-en]'));
    swaps.forEach(swapEl);
    el.querySelectorAll('[data-en-title],[data-en-placeholder],[data-en-aria-label]').forEach(attrEl);
    if (el.matches('[data-en-title],[data-en-placeholder],[data-en-aria-label]')) attrEl(el);
    ['title', 'placeholder', 'aria-label', 'alt', 'label'].forEach(a => {
      const list = el.matches(`[${a}]`) ? [el, ...el.querySelectorAll(`[${a}]`)] : el.querySelectorAll(`[${a}]`);
      list.forEach(x => { const v = x.getAttribute(a); if (v && CJK.test(v) && !x.closest(SKIP)) { const t = tr(v); if (t != null) x.setAttribute(a, t); } });
    });
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = []; let n;
    while ((n = w.nextNode())) nodes.push(n);
    nodes.forEach(t => { const p = t.parentElement; if (p && !p.closest(SKIP)) textNode(t); });
  }
  function textNode(n) {
    const v = n.nodeValue;
    if (!v || !CJK.test(v)) return;
    const t = tr(v);
    if (t != null) n.nodeValue = v.replace(v.trim(), t);
  }
  function swapEl(el) {
    if (el.dataset.enDone) return;
    const keep = new Map();
    el.querySelectorAll('[id]').forEach(x => keep.set(x.id, x));
    el.innerHTML = el.getAttribute('data-en');
    el.querySelectorAll('[id]').forEach(x => { const old = keep.get(x.id); if (old) x.replaceWith(old); });
    el.dataset.enDone = '1';
  }
  function attrEl(el) {
    ['title', 'placeholder', 'aria-label'].forEach(a => {
      const v = el.getAttribute('data-en-' + a);
      if (v != null) el.setAttribute(a, v);
    });
  }

  // ── 作者提供的英文段落：英文模式藏起前面的中文 ──────────────────
  function pairContent() {
    document.querySelectorAll('body [lang="en"]').forEach(en => {
      const zh = en.previousElementSibling;
      if (zh && zh.getAttribute('lang') !== 'en') zh.classList.add('has-en');
    });
  }

  // ── 切換按鈕 ───────────────────────────────────────────────────
  function addButton() {
    const inner = document.querySelector('.header-inner');
    if (!inner || inner.querySelector('.lang-btn')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lang-btn';
    b.textContent = EN ? '中文' : 'EN';
    b.title = EN ? '切換成中文' : 'Switch to English';
    b.setAttribute('aria-label', b.title);
    b.addEventListener('click', () => I18N.set(EN ? 'zh' : 'en'));
    inner.appendChild(b);
  }

  // ── 英文模式下的提醒：部分內容仍是中文 ─────────────────────────
  function addNotice() {
    const where = document.querySelector('[data-en-notice]');
    if (!where) return;
    const p = document.createElement('p');
    p.className = 'en-notice';
    p.textContent = where.getAttribute('data-en-notice') ||
      'Specimen records (names, site descriptions, collectors) are kept in their original Chinese.';
    where.before(p);
  }

  // ── 地名：英文模式用內政部官方英文名（lib/place-en.js）；查不到就照原文 ──────
  const PLACE_SPECIAL = { '臺灣': 'Taiwan', '馬祖': 'Matsu' };
  const short = e => e.replace(/ (City|County)$/, '');
  function countyEn(zh) {                       // 「臺北市」「臺北」「台東」→ 英文；查不到回傳 null
    const P = window.PLACE_EN; if (!P) return null;
    const z = zh.replace(/台/g, '臺');
    if (P.counties[z]) return P.counties[z];
    if (PLACE_SPECIAL[z]) return PLACE_SPECIAL[z];
    const hits = [...new Set(['市', '縣'].map(k => P.counties[z + k]).filter(Boolean).map(short))];
    return hits.length === 1 ? hits[0] : null;  // 「新竹」「嘉義」市縣同名 → 只取地名
  }
  function townEn(county, town) {
    const P = window.PLACE_EN; if (!P) return null;
    return P.towns[(county + '|' + town).replace(/台/g, '臺')] || null;
  }
  const placeName = zh => (EN && zh ? countyEn(zh) || zh : zh);
  const townName = (county, town) => {
    if (!EN) return county + town;
    const t = townEn(county, town), c = countyEn(county);
    return t && c ? `${t}, ${c}` : county + town;
  };

  const I18N = window.I18N = {
    lang, en: EN,
    place: placeName,                                  // 縣市（全名或簡稱）
    town: townName,                                    // 縣市＋鄉鎮 → 「Beinan Township, Taitung County」
    townShort: (county, town) => (EN && townEn(county, town)) || town,
    L: (zh, en) => (EN ? en : zh),
    t: s => (EN ? (tr(s) ?? s) : s),
    apply: translateTree,
    set(l) {
      try { localStorage.setItem(KEY, l); } catch (e) { /* ignore */ }
      const u = new URL(location.href);
      u.searchParams.delete('lang');
      if (l === 'en') u.searchParams.set('lang', 'en');   // 存不了設定的環境（本機檔案）也能切換
      location.href = u.href;
    },
  };

  function init() {
    if (EDITOR()) { root.dataset.lang = 'zh'; return; }   // 編輯器：不加按鈕、不翻譯
    addButton();
    pairContent();
    if (!EN) return;
    const page = (location.pathname.split('/').pop() || 'index.html');
    if (TITLES[page]) document.title = TITLES[page] + ' | ' + TITLE + ' — ' + LAB;
    addNotice();
    translateTree(document.body);
    // 站內連結保留英文模式（本機開檔案時 localStorage 不一定可用）
    document.querySelectorAll('a[href$=".html"], a[href*=".html#"]').forEach(a => {
      const h = a.getAttribute('href');
      if (/^(https?:)?\/\//.test(h) || /[?&]lang=/.test(h)) return;
      a.setAttribute('href', h.replace(/(\.html)(#|$)/, '$1?lang=en$2'));
    });
    // 程式之後才加進來的元素（選單、視窗、結果）也套用對照表
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(translateTree)))
      .observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
