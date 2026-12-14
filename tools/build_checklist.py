#!/usr/bin/env python3
"""
從結案報告 Word 檔的「附表一、臺灣庫蠓亞屬與物種異名表」產生 lib/checklist-data.js
（種類紀錄頁 checklist.html 用的資料）。內容逐字照搬，只保留斜體與段落結構。

用法（需要 pip install python-docx）：
    python tools/build_checklist.py "第一年 2026 結案報告-20261030.docx"
報告改了表格內容後重跑一次，再用維護工具同步到 GitHub 即可。
"""
import html, json, pathlib, re, sys

import docx

BASE = pathlib.Path(__file__).resolve().parent.parent
OUT = BASE / "lib" / "checklist-data.js"
TITLE_START = "附表一、臺灣庫蠓"
REFS_START = "(五) 參考文獻"
# 附表一裡引用到的文獻：（報告參考文獻開頭字樣, 年份），從報告的參考文獻章節逐字取出
REFS_USED = [
    ("林飛棧與陳錦生", "1999"), ("Arnaud", "1956"), ("Chen, C.-S.", "1983"), ("Chen, C. S.", "1988"),
    ("Chen, C.S.", "1979"), ("Fox", "1948"), ("Howarth", "1985"), ("Kieffer", "1916"),
    ("Kitaoka S.", "1980"), ("Kitaoka, S., & Tanaka", "1985"), ("Lee, T.-S.", "1988"),
    ("Lien", "1996"), ("Lien", "1997"), ("Lien", "1998a"), ("Lien", "1998b"),
    ("McDonald", "1972"), ("Shiraki", "1913"), ("Tokunaga", "1937"),
    ("Wirth", "1959"), ("Wirth", "1961"), ("Wirth", "1989"), ("Yu, Y.", "2005"),
]
CJK2 = r"[一-鿿]{2}"


def para_lines(p):
    """段落 → 多行，每行是 [(文字, 斜體, 粗體)]（Word 的換行拆成不同行）。"""
    lines, cur = [], []
    for r in p.runs:
        it = bool(r.italic)
        b = bool(r.bold)
        parts = r.text.split("\n")
        for k, t in enumerate(parts):
            if k:
                lines.append(cur)
                cur = []
            if t:
                cur.append((t, it, b))
    lines.append(cur)
    return [l for l in lines if "".join(t for t, _, _ in l).strip()]


def to_html(runs, bold=False):
    out = []
    for t, it, b in runs:
        s = html.escape(t, quote=False)
        if it:
            s = "<i>" + s + "</i>"
        if bold and b:
            s = "<b>" + s + "</b>"
        out.append(s)
    return re.sub(r"</i><i>", "", "".join(out)).strip()


def plain(runs):
    return "".join(t for t, _, _ in runs).strip()


def split_dist(line):
    """「Distribution. 基隆 (…)、臺北 (…)」→ 標籤 + 每個地點一列。"""
    first_b = []
    rest = list(line)
    while rest and rest[0][2]:            # 開頭的粗體 = Distribution.
        first_b.append(rest.pop(0))
    if rest and rest[0][0].startswith("."):    # 「Distribution」粗體、句點沒粗體
        t, it, b = rest.pop(0)
        first_b.append((".", it, True))
        if t[1:]:
            rest.insert(0, (t[1:], it, b))
    label = plain(first_b)
    body = to_html(rest)
    rows = []
    for seg in re.split(r"、(?=%s\s*\()" % CJK2, body):
        seg = seg.strip()
        m = re.match(r"^([一-鿿]{2,})\s*(\(.*)$", seg, re.S)
        rows.append({"place": m.group(1), "html": m.group(2)} if m else {"place": "", "html": seg})
    return label, rows


def main(src):
    d = docx.Document(src)
    ps = d.paragraphs
    start = next(i for i, p in enumerate(ps) if p.text.strip().startswith(TITLE_START))
    end = next((i for i, p in enumerate(ps) if i > start and p.text.strip().startswith("附表")), len(ps))
    title = ps[start].text.strip()
    groups, counters = [], {}
    sp = None
    for p in ps[start + 1:end]:
        lines = para_lines(p)
        if not lines:
            continue
        pPr = p._p.pPr
        num = pPr.numPr if pPr is not None else None
        lvl = num.ilvl.val if (num is not None and num.ilvl is not None) else None
        nid = num.numId.val if (num is not None and num.numId is not None) else None
        if lvl == 0:                                   # 亞屬
            counters[nid] = counters.get(nid, 0) + 1
            groups.append({
                "no": counters[nid],
                "head": to_html(lines[0]),
                "name": plain([r for r in lines[0] if r[1]]).strip() or plain(lines[0]),
                "unplaced": "unplaced" in plain(lines[0]),
                "desc": [to_html(l) for l in lines[1:]],
                "species": [],
            })
            sp = None
        elif lvl == 1:                                 # 種
            g = groups[-1]
            ep = next((t for t, _, b in lines[0] if b and t.strip()), plain(lines[0]))   # 第一段粗體 = 種小名
            sp = {"no": len(g["species"]) + 1, "ep": ep.split()[0],
                  "head": to_html(lines[0]), "syn": [], "distLabel": "", "dist": []}
            g["species"].append(sp)
            for l in lines[1:]:
                if l[0][2] and plain(l[:1]).startswith("Distrib"):
                    sp["distLabel"], sp["dist"] = split_dist(l)
                else:
                    sp["syn"].append(to_html(l))
        else:                                          # 沒有編號的段落：接在上一種後面
            for l in lines:
                if sp is not None and plain(l).startswith("Distrib"):
                    sp["distLabel"], sp["dist"] = split_dist(l)
                elif sp is not None:
                    sp["syn"].append(to_html(l))
    refs = []
    rs = next((i for i, p in enumerate(ps) if p.text.strip().startswith(REFS_START)), None)
    if rs is not None:
        for p in ps[rs + 1:start]:
            t = p.text.strip()
            if any(t.startswith(a) and (f"({y})" in t or f" {y}." in t or f"{y}." in t[:40]) for a, y in REFS_USED):
                refs.append(to_html([(r.text, bool(r.italic), False) for r in p.runs if r.text]))
    missing = len(REFS_USED) - len(refs)
    if missing:
        print(f"注意：有 {missing} 筆引用文獻在報告參考文獻裡找不到")
    data = {"title": title, "source": pathlib.Path(src).name, "groups": groups, "refs": refs}
    js = ("// 由 tools/build_checklist.py 從結案報告附表一自動產生，請勿手動修改\n"
          "window.CHECKLIST = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n")
    OUT.write_text(js, encoding="utf-8")
    n = sum(len(g["species"]) for g in groups)
    print(f"已產生 {OUT.relative_to(BASE)}：{len(groups)} 個亞屬／種群，{n} 種")


if __name__ == "__main__":
    main(sys.argv[1])
