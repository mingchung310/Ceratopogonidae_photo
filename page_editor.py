#!/usr/bin/env python3
"""
網頁內容編輯器（像改簡報一樣直接改網頁）

在維護工具按「開啟網頁編輯器」啟動。瀏覽器會打開網站，點文字即可修改，
按「儲存」或 Ctrl+S 會直接寫回 index.html 等檔案。
按編輯器下方的「結束編輯器」關閉；關掉分頁幾分鐘後也會自動結束。

- 只在本機執行（127.0.0.1），不對外開放
- 每次儲存前，原檔會先備份到 editor_backups/
- 由 data.js（Google Sheets）產生的標本資料不在這裡改
- 「物種介紹／翅斑」頁（/__editor__/species.html）改 lib/species-notes.js 與 lib/wing-key-data.js
- 只需 Python 3；有安裝 Pillow 時，換圖會自動縮小過大的照片
"""

import base64
import datetime
import functools
import hashlib
import http.server
import io
import json
import pathlib
import re
import secrets
import shutil
import socketserver
import sys
import threading
import time
import urllib.request
import webbrowser
from html.parser import HTMLParser

BASE = pathlib.Path(__file__).resolve().parent
EDITOR_DIR = BASE / "editor"
BACKUP_DIR = BASE / "editor_backups"
UPLOAD_DIR = BASE / "image_for_web"
PORT = 8090
TOKEN = secrets.token_hex(16)
IDLE_EXIT_SECONDS = 180      # 所有編輯分頁都關掉後，過多久自動結束
PING_REPLY = b"page-editor-ok"

_last_ping = time.monotonic()
_server = None


def log(msg):
    """用 pythonw 啟動時沒有主控台，print 會出錯，所以先確認。"""
    if sys.stdout is not None:
        try:
            print(msg, flush=True)
        except Exception:
            pass

VOID_TAGS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
    "meta", "param", "source", "track", "wbr",
}
IMG_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp"}
MAX_IMG_SIDE = 1600


# ── 解析 HTML：找出每個元素在原始檔中的位置 ─────────────────────────────────

class Element:
    __slots__ = ("idx", "tag", "start", "tag_end", "inner_end", "end")

    def __init__(self, idx, tag, start, tag_end):
        self.idx = idx
        self.tag = tag
        self.start = start          # "<" 的位置
        self.tag_end = tag_end      # 起始標籤 ">" 之後
        self.inner_end = None       # 結束標籤 "</" 的位置
        self.end = None             # 結束標籤 ">" 之後


class Locator(HTMLParser):
    """依出現順序替每個起始標籤編號，並記錄其在原始文字中的範圍。"""

    def __init__(self, text):
        super().__init__(convert_charrefs=False)
        self.text = text
        self.line_starts = [0]
        for i, ch in enumerate(text):
            if ch == "\n":
                self.line_starts.append(i + 1)
        self.elements = []
        self.stack = []
        self.feed(text)
        self.close()

    def _offset(self):
        line, col = self.getpos()
        return self.line_starts[line - 1] + col

    def _start(self, tag, closed):
        start = self._offset()
        raw = self.get_starttag_text() or ""
        el = Element(len(self.elements), tag, start, start + len(raw))
        self.elements.append(el)
        if closed or tag in VOID_TAGS:
            el.inner_end = el.end = el.tag_end
        else:
            self.stack.append(el)

    def handle_starttag(self, tag, attrs):
        self._start(tag, False)

    def handle_startendtag(self, tag, attrs):
        self._start(tag, True)

    def handle_endtag(self, tag):
        pos = self._offset()
        close = self.text.find(">", pos)
        end = close + 1 if close != -1 else len(self.text)
        # 找最近的同名元素；中間未關閉的元素（不規則 HTML）就不允許編輯
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i].tag == tag:
                el = self.stack[i]
                el.inner_end = pos
                el.end = end
                del self.stack[i:]
                return


def stamp(text, elements):
    """在每個 <body> 內元素的起始標籤加上 data-ed-id，讓瀏覽器端知道對應位置。"""
    body_seen = False
    inserts = []
    for el in elements:
        if el.tag == "body":
            body_seen = True
            continue
        if not body_seen or el.tag in ("script", "style"):
            continue
        p = el.tag_end - 1                      # 指向 ">"
        if text[p - 1] == "/":
            p -= 1
        inserts.append((p, f' data-ed-id="{el.idx}"'))
    out = []
    last = 0
    for p, s in inserts:
        out.append(text[last:p])
        out.append(s)
        last = p
    out.append(text[last:])
    return "".join(out)


def file_hash(data: bytes) -> str:
    return hashlib.sha1(data).hexdigest()


# ── 套用瀏覽器傳回的修改 ──────────────────────────────────────────────────────

def _line_indent(text, pos):
    ls = text.rfind("\n", 0, pos) + 1
    prefix = text[ls:pos]
    return prefix if prefix.strip() == "" else ""


def _set_attr(start_tag, name, value):
    esc = (value.replace("&", "&amp;").replace('"', "&quot;")
                .replace("<", "&lt;").replace(">", "&gt;"))
    pat = re.compile(r'(\s' + re.escape(name) + r'\s*=\s*)("[^"]*"|\'[^\']*\'|[^\s>]+)',
                     re.IGNORECASE)
    if pat.search(start_tag):
        return pat.sub(lambda m: m.group(1) + '"' + esc + '"', start_tag, count=1)
    close = len(start_tag) - 1
    if start_tag.endswith("/>"):
        close -= 1
        while close > 0 and start_tag[close - 1] == " ":
            close -= 1
    return start_tag[:close] + f' {name}="{esc}"' + start_tag[close:]


class EditError(Exception):
    pass


def apply_ops(text, ops):
    loc = Locator(text)
    els = loc.elements

    def get(i):
        if not isinstance(i, int) or not (0 <= i < len(els)):
            raise EditError(f"找不到元素 #{i}")
        return els[i]

    edits = []   # (start, end, replacement)
    for op in ops:
        kind = op.get("op")
        el = get(op.get("id"))
        if kind in ("html", "delete", "before", "after") and el.inner_end is None:
            raise EditError(f"<{el.tag}> 的標籤沒有正確關閉，無法修改")
        if kind == "html":
            edits.append((el.tag_end, el.inner_end, op["html"]))
        elif kind == "attr":
            tag_text = text[el.start:el.tag_end]
            new_tag = tag_text
            for name, value in op["attrs"].items():
                if not re.fullmatch(r"[a-zA-Z-]+", name):
                    raise EditError("屬性名稱不正確")
                new_tag = _set_attr(new_tag, name, value)
            edits.append((el.start, el.tag_end, new_tag))
        elif kind == "delete":
            s, e = el.start, el.end
            ls = text.rfind("\n", 0, s) + 1
            le = text.find("\n", e)
            le = len(text) if le == -1 else le
            if text[ls:s].strip() == "" and text[e:le].strip() == "":
                s, e = ls, min(le + 1, len(text))   # 整行刪掉
            edits.append((s, e, ""))
        elif kind == "after":
            indent = _line_indent(text, el.start)
            add = "".join("\n" + indent + h for h in op["html"])
            edits.append((el.end, el.end, add))
        elif kind == "before":
            indent = _line_indent(text, el.start)
            add = "".join(h + "\n" + indent for h in op["html"])
            edits.append((el.start, el.start, add))
        else:
            raise EditError(f"未知的修改類型：{kind}")

    edits.sort(key=lambda x: (x[0], x[1]))
    for a, b in zip(edits, edits[1:]):
        if a[1] > b[0]:
            raise EditError("修改範圍重疊，請重新整理後再試")
    for s, e, rep in reversed(edits):
        text = text[:s] + rep + text[e:]
    return text


# ── 圖片 ──────────────────────────────────────────────────────────────────────

def save_upload(name: str, data: bytes) -> str:
    stem = re.sub(r"[^\w\-一-鿿]+", "_", pathlib.Path(name).stem).strip("_") or "image"
    ext = pathlib.Path(name).suffix.lower()
    if ext not in IMG_EXTS:
        raise EditError("只接受 jpg / png / gif / webp 圖片")
    try:
        from PIL import Image
        img = Image.open(io.BytesIO(data))
        if max(img.size) > MAX_IMG_SIDE and ext in (".jpg", ".jpeg", ".png"):
            img.thumbnail((MAX_IMG_SIDE, MAX_IMG_SIDE))
            buf = io.BytesIO()
            if ext == ".png":
                img.save(buf, "PNG", optimize=True)
            else:
                img.convert("RGB").save(buf, "JPEG", quality=85, optimize=True)
            data = buf.getvalue()
    except ImportError:
        pass
    except Exception:
        raise EditError("無法讀取這張圖片")
    UPLOAD_DIR.mkdir(exist_ok=True)
    target = UPLOAD_DIR / f"{stem}{ext}"
    n = 2
    while target.exists():
        target = UPLOAD_DIR / f"{stem}_{n}{ext}"
        n += 1
    target.write_bytes(data)
    return target.relative_to(BASE).as_posix()


# ── 物種介紹／翅斑資料（lib/*.js，內容是 window.X = {JSON};）────────────────

DATA_FILES = {
    "species-notes": ("lib/species-notes.js", "SPECIES_NOTES",
                      "// 物種介紹的自訂文字。請用維護工具的「網頁編輯器 → 物種介紹／翅斑」修改；這個檔案由編輯器自動寫入。"),
    "wing-key-data": ("lib/wing-key-data.js", "WING_KEY_DATA",
                      "// 翅斑檢索的資料。請用維護工具的「網頁編輯器 → 物種介紹／翅斑」修改；這個檔案由編輯器自動寫入。"),
}


def read_data_file(key):
    rel, var, _ = DATA_FILES[key]
    f = BASE / rel
    if not f.is_file():
        return {}, ""
    raw = f.read_bytes()
    text = raw.decode("utf-8")
    m = re.search(r"window\." + var + r"\s*=\s*", text)
    if not m:
        raise EditError(f"{rel} 的格式看不懂")
    body = text[m.end():].strip()
    if body.endswith(";"):
        body = body[:-1]
    return json.loads(body), file_hash(raw)


def write_data_file(key, data, expected_hash):
    rel, var, comment = DATA_FILES[key]
    f = BASE / rel
    if f.is_file() and file_hash(f.read_bytes()) != expected_hash:
        raise EditError(f"{rel} 在您編輯期間被改過了。請重新整理頁面後再改一次。")
    if not isinstance(data, dict):
        raise EditError("資料格式不正確")
    if f.is_file():
        BACKUP_DIR.mkdir(exist_ok=True)
        stamp_ = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        shutil.copy2(f, BACKUP_DIR / f"{f.stem}_{stamp_}.js")
    out = (comment + "\nwindow." + var + " = "
           + json.dumps(data, ensure_ascii=False, indent=1) + ";\n").encode("utf-8")
    f.parent.mkdir(exist_ok=True)
    f.write_bytes(out)
    log(f"[{datetime.datetime.now():%H:%M:%S}] 已儲存 {rel}（備份於 editor_backups/）")
    return file_hash(out)


# ── 網頁伺服器 ────────────────────────────────────────────────────────────────

def html_target(url_path: str):
    """把網址對應到網站根目錄的 .html 檔（不允許子資料夾或跳出網站資料夾）。"""
    name = url_path.split("?")[0].split("#")[0].lstrip("/")
    if name == "":
        name = "index.html"
    from urllib.parse import unquote
    name = unquote(name)
    if "/" in name or "\\" in name or not name.endswith(".html"):
        return None
    p = (BASE / name).resolve()
    if p.parent != BASE or not p.is_file():
        return None
    return p


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass   # 不在視窗裡洗版

    def _send(self, code, body: bytes, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _json(self, code, obj):
        self._send(code, json.dumps(obj, ensure_ascii=False).encode("utf-8"),
                   "application/json; charset=utf-8")

    def do_GET(self):
        global _last_ping
        path = self.path.split("?")[0]
        if path == "/__editor__/ping":
            _last_ping = time.monotonic()
            return self._send(200, PING_REPLY, "text/plain")
        if path.startswith("/__editor__/"):
            name = path[len("/__editor__/"):]
            f = EDITOR_DIR / name
            if name in ("editor.js", "editor.css", "species-editor.js") and f.is_file():
                ctype = "text/javascript" if name.endswith(".js") else "text/css"
                return self._send(200, f.read_bytes(), ctype + "; charset=utf-8")
            if name == "species.html" and f.is_file():
                # 物種介紹／翅斑編輯頁：把通行碼放進頁面，儲存時才能通過檢查
                page = f.read_text(encoding="utf-8").replace("__TOKEN__", TOKEN)
                return self._send(200, page.encode("utf-8"), "text/html; charset=utf-8")
            return self._send(404, b"not found", "text/plain")
        target = html_target(self.path)
        if target is None:
            return super().do_GET()
        raw = target.read_bytes()
        text = raw.decode("utf-8")
        page = stamp(text, Locator(text).elements)
        cfg = json.dumps({"file": target.name, "hash": file_hash(raw), "token": TOKEN},
                         ensure_ascii=False)
        # 編輯器旗標放在 <head> 最前面：lib/i18n.js 等在頁首就要知道是編輯器（一律中文、不翻譯）
        flag = f'<script>window.__PAGE_EDITOR__ = {cfg};</script>\n'
        h = page.lower().find("<head>")
        page = page[:h + 6] + "\n" + flag + page[h + 6:] if h != -1 else flag + page
        inject = ('<link rel="stylesheet" href="/__editor__/editor.css">\n'
                  '<script src="/__editor__/editor.js"></script>\n')
        i = page.lower().rfind("</body>")
        page = page[:i] + inject + page[i:] if i != -1 else page + inject
        self._send(200, page.encode("utf-8"), "text/html; charset=utf-8")

    def do_POST(self):
        # 只接受從本編輯器頁面送出的請求（防止其他網站偷偷改檔）
        origin = self.headers.get("Origin", "")
        host = self.headers.get("Host", "")
        if self.headers.get("X-Editor-Token") != TOKEN or origin != f"http://{host}":
            return self._json(403, {"error": "拒絕存取"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 40 * 1024 * 1024:
                raise EditError("檔案太大")
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            if self.path == "/__editor__/save":
                return self._json(200, self._save(body))
            if self.path == "/__editor__/load-data":
                out = {}
                for key in DATA_FILES:
                    data, h = read_data_file(key)
                    out[key] = {"data": data, "hash": h}
                return self._json(200, out)
            if self.path == "/__editor__/save-data":
                hashes = {}
                for key, item in body.get("files", {}).items():
                    if key not in DATA_FILES:
                        raise EditError("不認得的資料檔")
                    hashes[key] = write_data_file(key, item.get("data"), item.get("hash", ""))
                return self._json(200, {"ok": True, "hashes": hashes})
            if self.path == "/__editor__/quit":
                threading.Thread(target=_server.shutdown, daemon=True).start()
                return self._json(200, {"ok": True})
            if self.path == "/__editor__/upload":
                data = base64.b64decode(body["data"])
                return self._json(200, {"src": save_upload(body["name"], data)})
            return self._json(404, {"error": "not found"})
        except EditError as e:
            return self._json(400, {"error": str(e)})
        except Exception as e:
            return self._json(500, {"error": f"未預期的錯誤：{e}"})

    def _save(self, body):
        target = html_target("/" + body.get("file", ""))
        if target is None:
            raise EditError("找不到要儲存的檔案")
        raw = target.read_bytes()
        if file_hash(raw) != body.get("hash"):
            raise EditError("檔案在您編輯期間被其他程式改過了。為避免覆蓋，"
                            "請先複製您的修改，重新整理頁面後再改一次。")
        new_text = apply_ops(raw.decode("utf-8"), body.get("ops", []))
        BACKUP_DIR.mkdir(exist_ok=True)
        stamp_ = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        shutil.copy2(target, BACKUP_DIR / f"{target.stem}_{stamp_}.html")
        new_raw = new_text.encode("utf-8")
        target.write_bytes(new_raw)
        log(f"[{datetime.datetime.now():%H:%M:%S}] 已儲存 {target.name}"
            f"（{len(body.get('ops', []))} 處修改，備份於 editor_backups/）")
        return {"ok": True, "hash": file_hash(new_raw)}


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def _already_running(port):
    """編輯器已經開著時，只要再打開瀏覽器就好，不要開第二個。"""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/__editor__/ping", timeout=1) as r:
            return r.read() == PING_REPLY
    except Exception:
        return False


def _idle_watch():
    """編輯分頁每 15 秒回報一次；全部關掉一段時間後自動結束，不會一直佔著背景。"""
    while True:
        time.sleep(10)
        if time.monotonic() - _last_ping > IDLE_EXIT_SECONDS:
            log("沒有開著的編輯分頁，編輯器自動結束。")
            _server.shutdown()
            return


def main():
    global _server
    open_browser = "--no-browser" not in sys.argv
    for port in range(PORT, PORT + 20):
        if _already_running(port):
            if open_browser:
                webbrowser.open(f"http://127.0.0.1:{port}/index.html")
            return
    handler = functools.partial(Handler, directory=str(BASE))
    for port in range(PORT, PORT + 20):
        try:
            _server = Server(("127.0.0.1", port), handler)
            break
        except OSError:
            continue
    if _server is None:
        log("找不到可用的連接埠")
        sys.exit(1)
    url = f"http://127.0.0.1:{_server.server_address[1]}/index.html"
    log("=" * 56)
    log("  網頁內容編輯器已啟動")
    log(f"  網址：{url}")
    log("  點網頁上的文字就能修改，按「儲存」寫回 HTML 檔。")
    log("  改完後用維護工具「同步到 GitHub」發布到網站。")
    log("  按網頁下方的「結束編輯器」即關閉。")
    log("=" * 56)
    if open_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    threading.Thread(target=_idle_watch, daemon=True).start()
    try:
        _server.serve_forever()
    except KeyboardInterrupt:
        pass
    _server.server_close()


if __name__ == "__main__":
    main()
