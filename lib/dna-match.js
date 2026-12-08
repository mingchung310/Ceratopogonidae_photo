// DNA 序列比對（在瀏覽器裡直接算，不用伺服器）
// 方法：兩條序列做「重疊比對」（overlap / semi-global alignment，兩端多出來的部分不扣分），
// 相似度 = 相同鹼基數 ÷ 重疊範圍內的比對欄數（含中間的缺口；N 等模糊鹼基不計）。
// 會自動判斷貼上的序列是正股還是反股（反向互補）。
(function () {
  'use strict';
  const MATCH = 2, MISMATCH = -3, GAP = -5;
  const COMP = { A: 'T', C: 'G', G: 'C', T: 'A', N: 'N', R: 'Y', Y: 'R', S: 'S', W: 'W', K: 'M', M: 'K', B: 'V', V: 'B', D: 'H', H: 'D' };
  const ACGT = c => c === 65 || c === 67 || c === 71 || c === 84;   // A C G T

  // 清理輸入：FASTA 只取第一條，去掉標題列、數字、空白；U → T
  function cleanQuery(text) {
    const lines = String(text || '').split(/\r?\n/);
    const out = []; let seenHeader = false, started = false;
    for (const ln of lines) {
      if (/^\s*>/.test(ln)) { if (started) break; seenHeader = true; continue; }
      const s = ln.toUpperCase().replace(/U/g, 'T').replace(/[^ACGTNRYSWKMBDHV]/g, '');
      if (s) { out.push(s); started = true; }
    }
    return { seq: out.join(''), fasta: seenHeader };
  }
  // 多條序列：FASTA（每條前面一行 >名稱）分別比對；沒有 > 時，以空白行分開的多段（每段 ≥100 bp）也視為多條
  function parseQueries(text) {
    const clean = t => t.toUpperCase().replace(/U/g, 'T').replace(/[^ACGTNRYSWKMBDHV]/g, '');
    const lines = String(text || '').split(/\r?\n/), out = [];
    if (lines.some(l => /^\s*>/.test(l))) {
      let cur = null;
      lines.forEach(l => {
        if (/^\s*>/.test(l)) { cur = { name: l.replace(/^\s*>\s*/, '').trim(), seq: '' }; out.push(cur); }
        else { if (!cur) { cur = { name: '', seq: '' }; out.push(cur); } cur.seq += clean(l); }
      });
    } else {
      const blocks = String(text || '').split(/\r?\n\s*\r?\n/).map(clean).filter(Boolean);
      if (blocks.length > 1 && blocks.every(b => b.length >= 100)) blocks.forEach(b => out.push({ name: '', seq: b }));
      else out.push({ name: '', seq: blocks.join('') });
    }
    return out.filter(q => q.seq).map((q, i) => ({ name: q.name || `序列 ${i + 1}`, seq: q.seq }));
  }
  const cleanRef = s => String(s || '').toUpperCase().replace(/U/g, 'T').replace(/[^ACGTNRYSWKMBDHV]/g, '');
  const revComp = s => s.split('').reverse().map(c => COMP[c] || 'N').join('');

  // 用 10 個鹼基的短片段判斷要用正股還是反股
  function kmers(s, k) { const set = new Set(); for (let i = 0; i + k <= s.length; i++) set.add(s.substr(i, k)); return set; }
  function pickStrand(q, refs) {
    const k = 10, fw = kmers(q, k), rv = kmers(revComp(q), k);
    let a = 0, b = 0;
    refs.forEach(r => { for (let i = 0; i + k <= r.seq.length; i += 3) { const w = r.seq.substr(i, k); if (fw.has(w)) a++; if (rv.has(w)) b++; } });
    return b > a ? 'rev' : 'fwd';
  }

  let TB = new Uint8Array(0);
  // 重疊比對。回傳相同數、不同數、缺口數、重疊長度、兩條序列的對應範圍；withText 時另回傳比對文字
  function align(q, r, withText) {
    const n = q.length, m = r.length, W = m + 1;
    if (TB.length < (n + 1) * W) TB = new Uint8Array((n + 1) * W);
    let prev = new Int32Array(W), cur = new Int32Array(W);
    for (let j = 0; j <= m; j++) { prev[j] = 0; TB[j] = 2; }
    let best = -1e9, bi = 0, bj = 0;
    for (let i = 1; i <= n; i++) {
      const qc = q.charCodeAt(i - 1), qok = ACGT(qc), row = i * W;
      cur[0] = 0; TB[row] = 1;
      for (let j = 1; j <= m; j++) {
        const rc = r.charCodeAt(j - 1);
        const s = (qok && ACGT(rc)) ? (qc === rc ? MATCH : MISMATCH) : 0;
        let v = prev[j - 1] + s, t = 0;
        const up = prev[j] + GAP; if (up > v) { v = up; t = 1; }
        const lf = cur[j - 1] + GAP; if (lf > v) { v = lf; t = 2; }
        cur[j] = v; TB[row + j] = t;
      }
      if (cur[m] > best) { best = cur[m]; bi = i; bj = m; }     // 參考序列先結束
      const tmp = prev; prev = cur; cur = tmp;
    }
    for (let j = 0; j <= m; j++) if (prev[j] > best) { best = prev[j]; bi = n; bj = j; }   // 查詢序列先結束
    // 回溯
    let i = bi, j = bj, same = 0, diff = 0, gaps = 0, amb = 0;
    const qa = [], ra = [];
    while (i > 0 && j > 0) {
      const t = TB[i * W + j];
      if (t === 0) {
        const qc = q.charCodeAt(i - 1), rc = r.charCodeAt(j - 1);
        if (!ACGT(qc) || !ACGT(rc)) amb++; else if (qc === rc) same++; else diff++;
        if (withText) { qa.push(q[i - 1]); ra.push(r[j - 1]); }
        i--; j--;
      } else if (t === 1) { gaps++; if (withText) { qa.push(q[i - 1]); ra.push('-'); } i--; }
      else { gaps++; if (withText) { qa.push('-'); ra.push(r[j - 1]); } j--; }
    }
    const cols = same + diff + gaps;
    const res = { same, diff, gaps, amb, overlap: cols + amb, id: cols ? same / cols : 0,
      qFrom: i + 1, qTo: bi, rFrom: j + 1, rTo: bj };
    if (withText) { res.qText = qa.reverse().join(''); res.rText = ra.reverse().join(''); }
    return res;
  }

  // 對所有參考序列比對；分批算，讓畫面不卡住。onProgress(完成數, 總數)
  function search(query, refs, onProgress) {
    return new Promise(resolve => {
      const strand = pickStrand(query, refs);
      const q = strand === 'rev' ? revComp(query) : query;
      const hits = []; let k = 0;
      const step = () => {
        const end = Math.min(refs.length, k + 8);
        for (; k < end; k++) hits.push({ ref: refs[k], ...align(q, refs[k].seq, false) });
        if (onProgress) onProgress(k, refs.length);
        if (k < refs.length) setTimeout(step, 0);
        else {
          const minOv = Math.min(100, Math.floor(query.length * 0.5));
          hits.forEach(h => { h.short = h.overlap < minOv; });
          hits.sort((a, b) => (a.short - b.short) || (b.id - a.id) || (b.overlap - a.overlap));
          resolve({ strand, query: q, hits });
        }
      };
      setTimeout(step, 0);
    });
  }

  window.DNA_MATCH = { cleanQuery, parseQueries, cleanRef, revComp, align, search };
})();
