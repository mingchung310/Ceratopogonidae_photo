#!/usr/bin/env python3
"""
在各網頁的 <script src> 與 <link href> 後面加上 ?v=<檔案內容指紋>。

檔案內容一改，網址就跟著變，手機與瀏覽器就不會繼續用舊的快取。
維護工具「同步到 GitHub」時會自動執行；也可單獨執行：
    python tools/stamp_versions.py
"""
import hashlib, pathlib, re, sys

BASE = pathlib.Path(__file__).resolve().parent.parent

# src="lib/x.js" / src="lib/x.js?v=..." / href="style.css?v=..."
_ATTR = re.compile(r'''\b(src|href)=(["'])([^"'?#]+\.(?:js|css))(?:\?v=[^"']*)?\2''')


def _fingerprint(path: pathlib.Path) -> str:
    return hashlib.sha1(path.read_bytes()).hexdigest()[:8]


def stamp_html(html_path: pathlib.Path) -> bool:
    with open(html_path, encoding="utf-8", newline="") as fh:   # 保留原本的換行格式
        text = fh.read()
    cache = {}

    def repl(m):
        attr, q, url = m.group(1), m.group(2), m.group(3)
        if re.match(r"^(?:[a-z]+:|//|/)", url, re.I):   # 外部網址或 /__editor__/ 不動
            return m.group(0)
        f = (html_path.parent / url)
        if not f.is_file():
            return m.group(0)
        if url not in cache:
            cache[url] = _fingerprint(f)
        return f"{attr}={q}{url}?v={cache[url]}{q}"

    new = _ATTR.sub(repl, text)
    if new != text:
        with open(html_path, "w", encoding="utf-8", newline="") as fh:
            fh.write(new)
        return True
    return False


def stamp_all(base: pathlib.Path = BASE) -> list:
    return [p.name for p in sorted(base.glob("*.html")) if stamp_html(p)]


if __name__ == "__main__":
    changed = stamp_all(pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else BASE)
    print("已更新版本號：" + ("、".join(changed) if changed else "（無變更）"))
