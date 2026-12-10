#!/usr/bin/env python3
"""
資料完整度檢查：讀 data.js（Google Sheets 資料 + 照片索引），
產生「資料檢查報告.html」（只在本機，不上傳 GitHub）。

維護工具「資料完整度檢查」按鈕會先同步 Sheets 再執行；也可單獨執行：
    python tools/data_check.py
"""
import csv, html, io, json, pathlib, re, sys, datetime
from collections import defaultdict

BASE = pathlib.Path(__file__).resolve().parent.parent
REPORT = BASE / "資料檢查報告.html"
BLANK = {"", "NA", "N/A", "na", "n/a", "-"}


def load_data(base=BASE):
    s = (base / "data.js").read_text(encoding="utf-8-sig")
    body = s[s.index("{"):s.rindex("}") + 1]
    body = re.sub(r"^\{\s*csv\s*:", '{"csv":', body)
    body = re.sub(r",\s*manifest\s*:", ', "manifest":', body, count=1)
    d = json.loads(body)
    rows = list(csv.DictReader(io.StringIO(d["csv"])))
    return rows, d.get("manifest") or {}


class Safe(str):
    """已經轉義過、可直接放進 HTML 的文字"""


def blank(v):
    return (v or "").strip() in BLANK


def sid(r):
    return (r.get("Cd") or "").strip() + (r.get("No.") or "").strip()


def sci(r):
    g = (r.get("Genus") or "").strip()
    sg = (r.get("Subgenus") or "").strip()
    sp = (r.get("Species") or "").strip()
    sg = "" if sg in BLANK else sg
    sp = "" if sp in BLANK else sp
    return " ".join(x for x in [g, f"({sg})" if sg else "", sp] if x)


def clean_seq(s):
    return re.sub(r"[^ACGT]", "", (s or "").upper())


def overlap_identity(a, b, k=25, min_overlap=100):
    """不加缺口的重疊比對：用 a、b 開頭的 25 鹼基當錨點找位置，回傳 (相同%, 重疊長度) 或 None。"""
    best = None
    for x, y in ((a, b), (b, a)):
        anchor = x[:k]
        if len(anchor) < k:
            continue
        p = y.find(anchor)
        while p != -1:
            n = min(len(x), len(y) - p)
            if n >= min_overlap:
                same = sum(1 for i in range(n) if x[i] == y[p + i])
                pct = same * 100.0 / n
                if best is None or pct > best[0]:
                    best = (pct, n)
            p = y.find(anchor, p + 1)
    return best


def check(rows, manifest):
    """回傳 [(標題, 說明, 表頭, 資料列)]"""
    secs = []
    name = lambda r: (r.get("中文名") or "").strip()

    def add(title, note, head, items):
        secs.append((title, note, head, items))

    # 1. 編號重複
    seen = defaultdict(list)
    for i, r in enumerate(rows):
        seen[sid(r)].append(i + 2)
    add("標本編號重複", "Cd + No. 相同的列（網站只會顯示其中一筆）。",
        ["編號", "試算表列號"],
        [[k, "、".join(map(str, v))] for k, v in seen.items() if len(v) > 1])

    # 2. 照片
    ids = {sid(r) for r in rows}
    lower = {k.lower(): k for k in manifest}
    nophoto, casebad = [], []
    for r in rows:
        k = sid(r)
        if k in manifest:
            continue
        if k.lower() in lower:
            casebad.append([k, name(r), "images/" + lower[k.lower()]])
        else:
            nophoto.append([k, name(r), sci(r)])
    add("沒有照片的標本", "試算表有這筆，但 images/ 裡沒有同名資料夾。", ["編號", "中文名", "學名"], nophoto)
    add("照片資料夾大小寫不符", "線上網站分大小寫，這些標本線上會顯示不出照片。", ["編號", "中文名", "資料夾"], casebad)
    add("照片資料夾沒有對應的標本", "images/ 裡有資料夾，但試算表找不到同名編號。",
        ["資料夾", "照片數"],
        [[k, str(len(v))] for k, v in sorted(manifest.items()) if k not in ids and k.lower() not in {i.lower() for i in ids}])

    # 3. 座標
    nocoord, badcoord = [], []
    for r in rows:
        la, lo = (r.get("LATDD") or "").strip(), (r.get("LONDD") or "").strip()
        if blank(la) or blank(lo):
            nocoord.append([sid(r), name(r), (r.get("Locality") or "").strip()])
            continue
        try:
            fla, flo = float(la), float(lo)
            if not (-90 <= fla <= 90 and -180 <= flo <= 180):
                raise ValueError
            if (r.get("Country") or "").strip() == "Taiwan" and not (21 <= fla <= 27 and 117 <= flo <= 123):
                badcoord.append([sid(r), name(r), f"{la}, {lo}", "不在臺灣範圍（緯度、經度是否填反？）"])
        except ValueError:
            badcoord.append([sid(r), name(r), f"{la}, {lo}", "不是數字或超出範圍"])
    add("缺少座標", "LATDD 或 LONDD 空白，不會出現在地圖上。", ["編號", "中文名", "採集地點（Locality）"], nocoord)
    add("座標可能有誤", "", ["編號", "中文名", "座標", "原因"], badcoord)

    # 4. 其他必要欄位
    for col, title, note in [
        ("Col. Date", "缺少採集日期", ""),
        ("Locality", "缺少採集地點", ""),
        ("Collector", "缺少採集者", ""),
        ("sex", "缺少性別", ""),
    ]:
        add(title, note, ["編號", "中文名"], [[sid(r), name(r)] for r in rows if blank(r.get(col))])

    baddate = []
    for r in rows:
        v = (r.get("Col. Date") or "").strip()
        if v and not blank(v) and not re.fullmatch(r"\d{4}\.[A-Z][a-z]{2}\.\d{1,2}", v):
            baddate.append([sid(r), name(r), v])
    add("採集日期格式不一致", "大多數日期寫成「2025.Apr.14」，這些寫法不同。", ["編號", "中文名", "日期"], baddate)

    # 5. 名稱一致性
    n2s, s2n = defaultdict(lambda: defaultdict(list)), defaultdict(lambda: defaultdict(list))
    for r in rows:
        n, s = name(r), sci(r)
        if n and s:
            n2s[n][s].append(sid(r))
            s2n[s][n].append(sid(r))

    def multi(d):
        out = []
        for k, v in sorted(d.items()):
            if len(v) > 1:
                out.append([k, Safe("<br>".join(html.escape(x) + f"（{len(ids_)} 筆，如 {html.escape(ids_[0])}）"
                                           for x, ids_ in v.items()))])
        return out
    add("同一中文名對應不同學名", "可能是學名打錯，或中文名需要區分。", ["中文名", "學名"], multi(n2s))
    add("同一學名對應不同中文名", "", ["學名", "中文名"], multi(s2n))

    spaces = []
    for r in rows:
        for col in ("中文名", "Genus", "Subgenus", "Species", "Locality", "Collector", "Host"):
            v = r.get(col) or ""
            if v != v.strip() or "\t" in v or "  " in v:
                spaces.append([sid(r), col, repr(v)])
    add("儲存格有多餘空白或 Tab", "網站會自動去掉頭尾空白，但匯出資料時可能出問題。", ["編號", "欄位", "內容"], spaces)

    # 6. DNA
    seqs = []
    short, odd = [], []
    for r in rows:
        raw = (r.get("DNA_Coi") or "").strip()
        if blank(raw):
            continue
        letters = re.sub(r"\s", "", raw.upper())
        s = clean_seq(letters)
        other = len(letters) - len(s)
        if len(s) < 100:
            short.append([sid(r), name(r), str(len(s))])
            continue
        if other:
            odd.append([sid(r), name(r), str(len(s)), str(other)])
        seqs.append((sid(r), name(r), s))
    add("DNA 序列太短", "少於 100 個鹼基，DNA 比對頁不會使用。", ["編號", "中文名", "鹼基數"], short)
    add("DNA 序列有 A/C/G/T 以外的字元", "例如 N、R、Y 或其他符號，比對時會被略過。",
        ["編號", "中文名", "鹼基數", "其他字元數"], odd)

    pairs = defaultdict(list)
    for i in range(len(seqs)):
        for j in range(i + 1, len(seqs)):
            a, b = seqs[i], seqs[j]
            if a[1] == b[1]:
                continue
            res = overlap_identity(a[2], b[2])
            if res and res[0] >= 99.0:
                key = tuple(sorted([a[1], b[1]]))
                pairs[key].append((res[0], res[1], a[0], b[0]))
    dna_rows = []
    for (n1, n2), lst in sorted(pairs.items(), key=lambda kv: -max(x[0] for x in kv[1])):
        lst.sort(key=lambda x: -x[0])
        ex = "、".join(f"{p[2]}–{p[3]}（{p[0]:.1f}%，{p[1]} bp）" for p in lst[:4])
        if len(lst) > 4:
            ex += f" 等 {len(lst)} 對"
        dna_rows.append([f"{n1} ↔ {n2}", ex])
    add("DNA 序列幾乎相同（≥99%）但名稱不同",
        "以不加缺口的重疊區比較（重疊至少 100 bp）。可能是同一種、鑑定需再確認，或序列貼錯列。",
        ["中文名", "標本對（相同%，重疊長度）"], dna_rows)

    return secs


CSS = """
body{font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif;background:#f5f6f8;color:#222;margin:0;padding:24px;line-height:1.6}
h1{font-size:22px;margin:0 0 4px}.sub{color:#666;font-size:13px;margin-bottom:20px}
.sum{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px;margin-bottom:24px}
.sum a{display:flex;justify-content:space-between;background:#fff;border:1px solid #ddd;border-radius:6px;padding:8px 12px;text-decoration:none;color:#222}
.sum a.ok{color:#999}.sum b{color:#c0392b}.sum a.ok b{color:#2e8b57}
details{background:#fff;border:1px solid #ddd;border-radius:8px;margin:10px 0;padding:0 14px}
summary{cursor:pointer;padding:10px 0;font-weight:600}summary .n{color:#c0392b;margin-left:6px}
.note{color:#666;font-size:13px;margin:0 0 8px}
table{border-collapse:collapse;width:100%;font-size:13px;margin-bottom:14px}
th,td{border-bottom:1px solid #eee;padding:5px 8px;text-align:left;vertical-align:top}th{background:#fafafa}
td a{color:#1a6fb5}
"""


def render(secs, nrows):
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    out = [f"<!DOCTYPE html><html lang='zh-Hant'><head><meta charset='utf-8'>"
           f"<title>資料檢查報告</title><style>{CSS}</style></head><body>",
           f"<h1>資料完整度檢查報告</h1><div class='sub'>產生時間 {now}　共 {nrows} 筆標本　"
           f"（此檔只在你的電腦，不會上傳網站；點編號可開啟該標本）</div><div class='sum'>"]
    for i, (t, _, _, items) in enumerate(secs):
        out.append(f"<a href='#s{i}' class='{'ok' if not items else ''}'>{t}<b>{len(items) or '✓'}</b></a>")
    out.append("</div>")
    for i, (t, note, head, items) in enumerate(secs):
        if not items:
            continue
        out.append(f"<details id='s{i}'><summary>{t}<span class='n'>{len(items)}</span></summary>")
        if note:
            out.append(f"<p class='note'>{note}</p>")
        out.append("<table><tr>" + "".join(f"<th>{h}</th>" for h in head) + "</tr>")
        for row in items:
            cells = []
            for j, c in enumerate(row):
                if j == 0 and head[0] == "編號":
                    c = f"<a href='specimens.html#{html.escape(c)}' target='_blank'>{html.escape(c)}</a>"
                elif not isinstance(c, Safe):
                    c = html.escape(str(c))
                cells.append(f"<td>{c}</td>")
            out.append("<tr>" + "".join(cells) + "</tr>")
        out.append("</table></details>")
    out.append("</body></html>")
    return "\n".join(out)


def run(base=BASE):
    rows, manifest = load_data(base)
    secs = check(rows, manifest)
    path = base / REPORT.name
    path.write_text(render(secs, len(rows)), encoding="utf-8")
    problems = sum(1 for s in secs if s[3])
    return path, len(rows), problems


if __name__ == "__main__":
    p, n, k = run(pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else BASE)
    print(f"已產生 {p}（{n} 筆標本，{k} 類需要注意）")
