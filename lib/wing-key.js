// 翅斑檢索的程式（key.html 使用）
// 資料在 lib/wing-key-data.js，請用維護工具的網頁編輯器「物種介紹／翅斑」修改。
// 來源：本實驗室《Culicoides 特徵矩陣.xlsx》，參考 Lien 1997, 1998；Wirth & Hubert 1989；虞以新 2006。
// chars 每個選項列出符合的種（species 的 id）；某個種在某題沒列在任何選項 → 視為「資料未定」，不會因為那一題被排除。
window.WING_KEY = (function () {
  const D = window.WING_KEY_DATA || { species: [], notes: {}, chars: [] };
  const species = D.species || [], notes = D.notes || {}, chars = D.chars || [];
  const notesEn = D.notes_en || {};
  const EN = !!(window.I18N && window.I18N.en);
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 依「屬 種名」（可帶「?」）找到檢索表裡的種
  function byKey(spKey) {
    const m = (spKey || '').replace(/\?/g, '').trim().split(/\s+/);
    return species.find(s => s.genus === m[0] && s.id === m[m.length - 1]) || null;
  }
  // 物種介紹用：翅斑描述 HTML
  function describe(spKey) {
    const s = byKey(spKey);
    if (!s) return '';
    const n = (EN && notesEn[s.id]) || notes[s.id] || {};
    const rows = Object.entries(n).filter(([, v]) => String(v).trim());
    if (!rows.length) return '';
    return `<span class="wk-desc">${rows.map(([k, v]) => `<span><em>${esc(k)}</em>${esc(v)}</span>`).join('')}</span>` +
      `<a class="wk-go" href="key.html">用翅斑檢索比對 →</a>`;
  }
  return { species, notes, notesEn, chars, byKey, describe };
})();
