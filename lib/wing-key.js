// 翅斑圖解檢索的資料（key.html 使用；specimens.html 的物種介紹也會顯示「翅斑特徵」）
// 來源：本實驗室《Culicoides 特徵矩陣.xlsx》（舊版網站的互動檢索表），
//       參考 Lien 1997, 1998；Wirth & Hubert 1989；虞以新 2006。
// 要修改：改下面的 species / chars 即可。chars 每個選項列出符合的種（用 species 的 id）；
//         某個種在某題沒列在任何選項 → 視為「資料未定」，不會因為那一題被排除。
window.WING_KEY = (function () {
  const species = [
    { id: 'actoni',       zh: '阿氏庫蠓', genus: 'Culicoides', subgenus: 'Avaritia' },
    { id: 'arakawae',     zh: '荒川庫蠓', genus: 'Culicoides', subgenus: 'Meijerehelea' },
    { id: 'homotomus',    zh: '原野庫蠓', genus: 'Culicoides', subgenus: 'Monoculicoides' },
    { id: 'jacobsoni',    zh: '雅氏庫蠓', genus: 'Culicoides', subgenus: 'Avaritia' },
    { id: 'lungchiensis', zh: '龍溪庫蠓', genus: 'Culicoides', subgenus: 'Culicoides' },
    { id: 'oxystoma',     zh: '嗜牛庫蠓', genus: 'Culicoides', subgenus: 'Remmia' },
    { id: 'palpifer',     zh: '帶鬚庫蠓', genus: 'Culicoides', subgenus: 'Trithecoides' },
    { id: 'sumatrae',     zh: '蘇島庫蠓', genus: 'Culicoides', subgenus: 'Hoffmania' },
    { id: 'tainanus',     zh: '臺南庫蠓', genus: 'Culicoides', subgenus: 'Avaritia' },
  ];

  // 原始描述（特徵矩陣原文），物種介紹與檢索結果會顯示
  const notes = {
    actoni: {
      '翅長': '0.66–0.74 mm', '第1前緣淡斑': '覆蓋徑中橫脈及第1徑室基部約1/2', '第2前緣淡斑': '位於第2徑室外側，未抵第1中脈',
      '第3前緣淡斑': '位於翅緣，未抵第1中脈', 'M1室': '基部及端部各有一淡斑', 'M2室': '自基部帶狀淡斑延伸至翅緣',
      'M4室': '中部至端部具大淡斑', '翅基淡區': '大，延伸至臀室' },
    arakawae: {
      '翅長': '0.97–1.04 mm', '第1前緣淡斑': '覆蓋徑中橫脈、基室末端與第5徑室基部', '第2前緣淡斑': '覆蓋第5徑室近第2徑室處，不覆蓋第2徑室',
      '第3前緣淡斑': '小而圓，位於第5徑室近翅端，抵於翅緣', 'M1室': '中部及近端部各具一小淡斑', 'M2室': '中部及近端部各具一小淡斑',
      'M4室': '端部具淡斑', '翅基淡區': '小而圓，僅基室基部和中室基部' },
    homotomus: {
      '翅長': '1.48 mm', '第1前緣淡斑': '覆蓋徑中橫脈、基室末端與第5徑室基部', '第2前緣淡斑': '覆蓋第5徑室近第2徑室處，不覆蓋第2徑室',
      '第3前緣淡斑': '不抵翅緣', 'M1室': '中部及近端部各具一小淡斑，中央部具大淡斑', 'M2室': '中部及近端部各具一小淡斑',
      'M4室': '端部具淡斑', '翅基淡區': '大，由基室延伸至臀室中間' },
    jacobsoni: {
      '翅長': '0.84–0.99 mm', '第1前緣淡斑': '覆蓋徑中橫脈及第1徑室基部', '第2前緣淡斑': '覆蓋第2徑室端部，未抵第1中脈',
      '第3前緣淡斑': '位於翅緣內側，未抵第1中脈', 'M1室': '中部及近端部各具一小淡斑', 'M2室': '自基部細長帶狀淡斑延伸至近翅緣',
      'M4室': '端部具淡斑', '翅基淡區': '小而不規則，僅基室和中室基部' },
    lungchiensis: {
      '翅長': '1.64 mm', '第1前緣淡斑': '覆蓋徑中橫脈、基室末端與第5徑室基部', '第2前緣淡斑': '覆蓋第2徑室端部約1/2',
      '第3前緣淡斑': '形狀不規則，中段略收縮，抵翅緣', 'M1室': '中部及近端部各具一小淡斑', 'M2室': '中部連接中肘叉脈一淡斑',
      'M4室': '端部具淡斑', '翅基淡區': '延伸至臀室基部' },
    oxystoma: {
      '翅長': '0.86 mm', '第1前緣淡斑': '覆蓋徑中橫脈、基室末端與第5徑室基部', '第2前緣淡斑': '包圍第2徑室外緣（模糊淡色帶）',
      '第3前緣淡斑': '形狀不規則，中段略收縮，抵翅緣', 'M1室': '中部及近端部各具一小淡斑', 'M2室': '基部與中部各具一小淡斑',
      'M4室': '端部具淡斑', '翅基淡區': '小，僅基室1/2與中室基部' },
    palpifer: {
      '翅長': '1.06 mm', '第1前緣淡斑': '覆蓋徑中橫脈及第1徑室基部約1/2', '第2前緣淡斑': '覆蓋第2徑室端部1/2',
      '第3前緣淡斑': '翅端大弧形淡斑，跨 R5／M1／M2', 'M1室': '有模糊淡色帶', 'M2室': '中部至端部3個小淡斑',
      'M4室': '端部具淡斑（不明顯）', '翅基淡區': '延伸至臀室基部' },
    sumatrae: {
      '翅長': '1.19–1.23 mm', '第1前緣淡斑': '狹窄，覆蓋徑中橫脈及第1徑室1/3', '第2前緣淡斑': '小，覆蓋第2徑室端部1/2',
      '第3前緣淡斑': '位於翅緣內側，未抵翅緣', 'M1室': '中部與接近端部各有一小淡斑', 'M2室': '中部至端部3個小淡斑',
      'M4室': '端部具小圓形淡斑', '翅基淡區': '大、不規則，由基室延伸至臀室' },
    tainanus: {
      '翅長': '0.85–1.16 mm', '第1前緣淡斑': '覆蓋徑中橫脈及第1徑室基部', '第2前緣淡斑': '覆蓋第2徑室端部，幾乎抵第1中脈',
      '第3前緣淡斑': '大，抵第1中脈且抵翅緣', 'M1室': '中部及近端部各具一大淡斑', 'M2室': '自基部細長帶狀淡斑延伸至近翅緣',
      'M4室': '端部具淡斑', '翅基淡區': '大，由基室延伸至臀室' },
  };
  // 雌蟲精囊數（非翅膀特徵，可在玻片上看到）
  const sperm = { actoni: 2, arakawae: 1, homotomus: 1, jacobsoni: 2, lungchiensis: 2, oxystoma: 2, palpifer: 3, sumatrae: 2, tainanus: 2 };

  // 檢索題目：region 對應 key.html 翅膀示意圖上要標亮的位置
  const chars = [
    { id: 'r2', title: '第2前緣淡斑和「第2徑室」', region: 'r2',
      hint: '翅膀前緣中段那個細長的小格子（第2徑室）有沒有被淡斑蓋到？',
      options: [
        { label: '沒蓋到，淡斑在它外側', sp: ['actoni', 'arakawae', 'homotomus'] },
        { label: '蓋住第2徑室的末端',     sp: ['jacobsoni', 'lungchiensis', 'palpifer', 'sumatrae', 'tainanus'] },
        { label: '只有外緣一圈模糊淡色帶', sp: ['oxystoma'] },
      ] },
    { id: 'tip', title: '翅端的第3前緣淡斑', region: 'tip',
      hint: '翅膀尖端附近（第5徑室）的淡斑有沒有碰到翅膀邊緣？',
      options: [
        { label: '碰到翅緣',           sp: ['actoni', 'arakawae', 'lungchiensis', 'oxystoma', 'tainanus'] },
        { label: '沒碰到，在翅緣內側', sp: ['homotomus', 'jacobsoni', 'sumatrae'] },
      ] },
    { id: 'base', title: '翅基淡區', region: 'base',
      hint: '翅膀靠身體那一端的淡色區有多大？',
      options: [
        { label: '小，只在基室、中室基部', sp: ['arakawae', 'jacobsoni', 'oxystoma'] },
        { label: '大，延伸到臀室',         sp: ['actoni', 'homotomus', 'lungchiensis', 'palpifer', 'sumatrae', 'tainanus'] },
      ] },
    { id: 'm2', title: 'M2 室的淡斑', region: 'm2',
      hint: '第2中脈和第3+4中脈之間那一格（M2 室）的淡斑是什麼樣子？',
      options: [
        { label: '從基部延伸出一條細長淡帶', sp: ['actoni', 'jacobsoni', 'tainanus'] },
        { label: '幾個分開的小淡斑',         sp: ['arakawae', 'homotomus', 'oxystoma', 'palpifer', 'sumatrae'] },
        { label: '中段一個淡斑，連到中肘叉脈', sp: ['lungchiensis'] },
      ] },
    { id: 'm1', title: 'M1 室的淡斑', region: 'm1',
      hint: '第1中脈和第2中脈之間那一格（M1 室）的淡斑',
      options: [
        { label: '中段、近末端各一個小淡斑', sp: ['arakawae', 'jacobsoni', 'lungchiensis', 'oxystoma', 'sumatrae'] },
        { label: '中段、近末端各一個大淡斑', sp: ['tainanus'] },
        { label: '基部、末端各一個淡斑',     sp: ['actoni'] },
        { label: '兩個小淡斑，中央另有大淡斑', sp: ['homotomus'] },
        { label: '只有模糊的淡色帶',         sp: ['palpifer'] },
      ] },
    { id: 'r1', title: '第1前緣淡斑', region: 'r1',
      hint: '徑中橫脈（翅膀前半、第1徑室旁的短橫脈）上的淡斑延伸到哪裡？',
      options: [
        { label: '往後延伸到第5徑室基部', sp: ['arakawae', 'homotomus', 'lungchiensis', 'oxystoma'] },
        { label: '只蓋住徑中橫脈與第1徑室基部', sp: ['actoni', 'jacobsoni', 'palpifer', 'sumatrae', 'tainanus'] },
      ] },
    { id: 'm4', title: 'M4 室的淡斑', region: 'm4',
      hint: '中肘叉脈的兩條脈之間（M4 室）',
      options: [
        { label: '中段到末端一大片淡斑', sp: ['actoni'] },
        { label: '只有末端有淡斑',       sp: ['arakawae', 'homotomus', 'jacobsoni', 'lungchiensis', 'oxystoma', 'palpifer', 'sumatrae', 'tainanus'] },
      ] },
    { id: 'len', title: '翅長', region: '',
      hint: '翅膀從基部到翅端的長度（需要比例尺）',
      options: [
        { label: '小於 0.8 mm',    sp: ['actoni'] },
        { label: '0.8 – 1.25 mm', sp: ['arakawae', 'jacobsoni', 'oxystoma', 'palpifer', 'sumatrae', 'tainanus'] },
        { label: '大於 1.25 mm',   sp: ['homotomus', 'lungchiensis'] },
      ] },
    { id: 'sperm', title: '精囊數（雌蟲，非翅膀特徵）', region: '', extra: true,
      hint: '雌蟲腹部末端玻片上可見的精囊數目',
      options: [
        { label: '1 個', sp: ['arakawae', 'homotomus'] },
        { label: '2 個', sp: ['actoni', 'jacobsoni', 'lungchiensis', 'oxystoma', 'sumatrae', 'tainanus'] },
        { label: '3 個', sp: ['palpifer'] },
      ] },
  ];

  // 物種介紹用：依「屬 種名」（可帶「?」）找到翅斑描述，回傳 HTML
  function byKey(spKey) {
    const m = (spKey || '').replace(/\?/g, '').trim().split(/\s+/);
    return species.find(s => s.genus === m[0] && s.id === m[m.length - 1]) || null;
  }
  function describe(spKey) {
    const s = byKey(spKey);
    if (!s) return '';
    const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const n = notes[s.id] || {};
    return `<span class="wk-desc">${Object.entries(n).map(([k, v]) => `<span><em>${esc(k)}</em>${esc(v)}</span>`).join('')}` +
      `<span><em>精囊</em>${sperm[s.id]} 個（雌）</span></span><a class="wk-go" href="key.html">用翅斑檢索比對 →</a>`;
  }

  return { species, notes, sperm, chars, byKey, describe };
})();
