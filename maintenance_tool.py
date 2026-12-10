#!/usr/bin/env python3
"""
蠓科標本影像維護工具
"""

import tkinter as tk
from tkinter import ttk, filedialog, messagebox, scrolledtext
import pathlib, io, subprocess, threading, json, sys, datetime, webbrowser
try:
    from PIL import Image
except ImportError:
    # 用 pythonw 啟動時沒有黑色視窗可顯示錯誤，改用對話框提醒
    _r = tk.Tk(); _r.withdraw()
    messagebox.showerror("缺少 Pillow",
                         "維護工具需要 Pillow 套件。\n\n請在命令提示字元執行：\n  pip install pillow")
    sys.exit(1)

# Windows 上執行 git / PowerShell 時不要跳出黑色視窗
_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def _run(cmd, **kw):
    kw.setdefault("creationflags", _NO_WINDOW)
    kw.setdefault("stdin", subprocess.DEVNULL)
    return subprocess.run(cmd, **kw)

BASE         = pathlib.Path(__file__).parent
sys.path.insert(0, str(BASE / "tools"))
import stamp_versions  # noqa: E402
import data_check  # noqa: E402
IMG_DIR      = BASE / "images"
THUMB_DIR    = BASE / "thumbs"
THUMB_MAX    = 480          # 縮圖長邊（像素）
BUILD_PS     = BASE / "build.ps1"
MAX_BYTES    = 200 * 1024
IMG_EXTS     = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp"}

# ── 影像工具 ──────────────────────────────────────────────────────────────────

def compress(img):
    img  = img.convert("RGB")
    w, h = img.size
    buf  = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    if buf.tell() <= MAX_BYTES:
        return buf.getvalue()
    while True:
        buf = io.BytesIO()
        try:
            q = img.quantize(256, method=Image.Quantize.FASTOCTREE)
            q.save(buf, "PNG", optimize=True)
        except Exception:
            img.save(buf, "PNG", optimize=True)
        if buf.tell() <= MAX_BYTES or w <= 800:
            return buf.getvalue()
        w, h = round(w * 0.9), round(h * 0.9)
        img  = img.resize((w, h), Image.LANCZOS)

def rebuild_manifest():
    exts = {".jpg", ".jpeg", ".png", ".gif", ".webp"}
    manifest = {}
    if IMG_DIR.exists():
        for folder in sorted(IMG_DIR.iterdir()):
            if not folder.is_dir():
                continue
            files = [f"images/{folder.name}/{p.name}"
                     for p in sorted(folder.iterdir())
                     if p.suffix.lower() in exts]
            if files:
                manifest[folder.name] = files
    (BASE / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=4), encoding="utf-8"
    )
    return len(manifest)


def sync_thumbnails(log=None) -> tuple[int, int]:
    """
    讓 thumbs/ 與 images/ 一一對應：images/<標本>/<檔名>.png → thumbs/<標本>/<檔名>.jpg。
    網頁列表與看圖視窗的縮圖列只載入這些小圖（約 20–40 KB），點開才看原圖。

    - 缺少或比原圖舊的縮圖 → 重新產生
    - 原圖已刪除（或資料夾大小寫改過）的縮圖 → 刪除
    回傳 (新增或更新數, 刪除數)。
    """
    exts = {".jpg", ".jpeg", ".png", ".gif", ".webp"}
    wanted = {}   # 縮圖相對路徑（區分大小寫）→ 原圖
    if IMG_DIR.exists():
        for folder in IMG_DIR.iterdir():
            if not folder.is_dir():
                continue
            for p in folder.iterdir():
                if p.is_file() and p.suffix.lower() in exts:
                    wanted[f"{folder.name}/{p.stem}.jpg"] = p

    removed = 0
    if THUMB_DIR.exists():
        for t in list(THUMB_DIR.rglob("*")):
            if t.is_file() and t.relative_to(THUMB_DIR).as_posix() not in wanted:
                t.unlink()
                removed += 1
        for d in sorted(THUMB_DIR.iterdir(), reverse=True):
            if d.is_dir() and not any(d.iterdir()):
                d.rmdir()

    made = 0
    for rel, src in sorted(wanted.items()):
        dst = THUMB_DIR / rel
        if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
            continue
        try:
            with Image.open(src) as im:
                im = im.convert("RGB")
                im.thumbnail((THUMB_MAX, THUMB_MAX), Image.LANCZOS)
                dst.parent.mkdir(parents=True, exist_ok=True)
                im.save(dst, "JPEG", quality=80, optimize=True, progressive=True)
            made += 1
        except Exception as e:
            if log:
                log(f"  [略過縮圖] {src.relative_to(BASE).as_posix()}：{e}")
    return made, removed


def fix_case_mismatches() -> list[str]:
    """
    修正 git 索引裡 images/ 路徑的大小寫，
    和磁碟上實際檔名／資料夾名不一致的情況。

    起因：Windows 檔案系統不分大小寫，若資料夾整個改過大小寫
    （例如 cer158 → Cer158），一般的 `git add` 在 Windows 上偵測不到
    純大小寫的差異，git 內部仍會記成舊的大小寫。本機測試因為系統不分
    大小寫所以看起來正常，但 GitHub Pages 伺服器分大小寫，會導致圖片
    顯示不出來（曾在 Cer158／Cer173／Cer178 發生過）。

    每次同步到 GitHub 前自動執行，回傳修正過的路徑清單（供記錄用），
    沒有問題時回傳空清單。
    """
    tracked = _run(
        ["git", "-c", "core.quotepath=false", "ls-files", "--",
         "images", "thumbs"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
        cwd=str(BASE)
    ).stdout.splitlines()

    # 建立「小寫路徑 → 磁碟上實際大小寫路徑」對照表
    disk_by_lower = {}
    for root_name in ("images", "thumbs"):
        root = BASE / root_name
        if not root.exists():
            continue
        for p in root.rglob("*"):
            if p.is_file():
                rel = p.relative_to(BASE).as_posix()
                disk_by_lower[rel.lower()] = rel

    fixed = []
    for git_path in tracked:
        if not git_path:
            continue
        disk_path = disk_by_lower.get(git_path.lower())
        if disk_path is None or disk_path == git_path:
            continue   # 磁碟上找不到對應檔案，或大小寫本來就一致
        # 大小寫不一致：Windows 不能一步把大小寫改回去，用兩段式改名
        tmp_path = disk_path + ".casefix_tmp"
        r1 = _run(["git", "mv", git_path, tmp_path],
                            capture_output=True, text=True, cwd=str(BASE))
        if r1.returncode != 0:
            continue
        r2 = _run(["git", "mv", tmp_path, disk_path],
                            capture_output=True, text=True, cwd=str(BASE))
        if r2.returncode == 0:
            fixed.append(f"{git_path} → {disk_path}")
    return fixed


# ── 檔名衝突對話框 ────────────────────────────────────────────────────────────

class ConflictDialog(tk.Toplevel):
    """
    檔名衝突時彈出，讓使用者選擇處置方式。
    result: ('skip'|'skip_all'|'overwrite'|'overwrite_all'|'rename', new_filename_or_None)
    """
    def __init__(self, parent, spec_id: str, filename: str):
        super().__init__(parent)
        self.result = ('skip', None)
        self.title("檔名衝突")
        self.resizable(False, False)
        self.grab_set()
        self.focus_set()

        ttk.Label(self, text="目標檔案已存在：",
                  font=("", 10, "bold")).pack(padx=24, pady=(18, 4))
        ttk.Label(self, text=f"{spec_id}/{filename}",
                  foreground="#c9a84c").pack(padx=24, pady=(0, 14))

        # ── 改名區 ──────────────────────────────────────────────────────
        rf = ttk.LabelFrame(self, text=" 改名後上傳 ", padding=10)
        rf.pack(fill="x", padx=24, pady=(0, 10))
        ttk.Label(rf, text="新檔名（不含 .png）：").pack(anchor="w")
        self._new_name = tk.StringVar(value=pathlib.Path(filename).stem)
        entry = ttk.Entry(rf, textvariable=self._new_name, width=30)
        entry.pack(fill="x", pady=(4, 6))
        entry.select_range(0, "end")
        entry.focus_set()
        ttk.Button(rf, text="確認改名", command=self._rename).pack(anchor="e")

        # ── 其他選項 ─────────────────────────────────────────────────────
        bf = ttk.Frame(self)
        bf.pack(padx=24, pady=(0, 18))
        ttk.Button(bf, text="覆蓋",      width=10, command=self._overwrite    ).grid(row=0, column=0, padx=4, pady=3)
        ttk.Button(bf, text="覆蓋全部",  width=10, command=self._overwrite_all).grid(row=0, column=1, padx=4, pady=3)
        ttk.Button(bf, text="略過",      width=10, command=self._skip         ).grid(row=1, column=0, padx=4, pady=3)
        ttk.Button(bf, text="略過全部",  width=10, command=self._skip_all     ).grid(row=1, column=1, padx=4, pady=3)

        self.protocol("WM_DELETE_WINDOW", self._skip)
        self.wait_window()

    def _rename(self):
        stem = self._new_name.get().strip()
        if stem:
            self.result = ('rename', stem + '.png')
            self.destroy()

    def _overwrite(self):
        self.result = ('overwrite', None); self.destroy()

    def _overwrite_all(self):
        self.result = ('overwrite_all', None); self.destroy()

    def _skip(self):
        self.result = ('skip', None); self.destroy()

    def _skip_all(self):
        self.result = ('skip_all', None); self.destroy()


# ── GUI ───────────────────────────────────────────────────────────────────────

class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("蠓科標本影像維護工具")
        self.minsize(560, 420)
        self._files:   list[pathlib.Path] = []   # 單一資料夾模式
        self._batches: dict[str, list]    = {}   # 批次模式 {spec_id: [files]}
        self._build_ui()
        # 開窗高度不超過螢幕（避免內容超出畫面、底部看不到）
        h = min(820, self.winfo_screenheight() - 80)
        self.geometry(f"600x{h}")

    def _build_ui(self):
        P = dict(padx=12, pady=6)

        # ── 底部固定區：進度 + 執行日誌（無論視窗多小都保持可見）─────────
        bottom = ttk.Frame(self)
        bottom.pack(side="bottom", fill="x")

        pf = ttk.Frame(bottom)
        pf.pack(fill="x", padx=12, pady=(4, 2))
        self.status_lbl = ttk.Label(pf, text="待命", foreground="gray", font=("", 9))
        self.status_lbl.pack(anchor="w")
        self.progress = ttk.Progressbar(pf, mode="indeterminate")
        self.progress.pack(fill="x", pady=(2, 0))

        lf2 = ttk.LabelFrame(bottom, text=" 執行日誌 ", padding=6)
        lf2.pack(fill="x", padx=12, pady=(4, 2))
        self.log = scrolledtext.ScrolledText(
            lf2, height=9, state="disabled", font=("Consolas", 9), wrap="word")
        self.log.pack(fill="both", expand=True)
        ttk.Button(bottom, text="清除日誌", command=self._clear
                   ).pack(anchor="e", padx=12, pady=(0, 6))

        # ── 上方可捲動區：各功能按鈕（視窗太矮時用右側捲軸/滾輪查看）──────
        sa = ttk.Frame(self)
        sa.pack(side="top", fill="both", expand=True)
        canvas = tk.Canvas(sa, highlightthickness=0)
        vsb = ttk.Scrollbar(sa, orient="vertical", command=canvas.yview)
        canvas.configure(yscrollcommand=vsb.set)
        vsb.pack(side="right", fill="y")
        canvas.pack(side="left", fill="both", expand=True)
        inner = ttk.Frame(canvas)
        win = canvas.create_window((0, 0), window=inner, anchor="nw")
        canvas.bind("<Configure>", lambda e: canvas.itemconfig(win, width=e.width))
        inner.bind("<Configure>",
                   lambda e: canvas.configure(scrollregion=canvas.bbox("all")))
        # 滑鼠指標在捲動區內時，滾輪可捲動（離開時解除，讓日誌區滾輪正常）
        canvas.bind("<Enter>", lambda e: canvas.bind_all(
            "<MouseWheel>", lambda ev: canvas.yview_scroll(int(-ev.delta / 120), "units")))
        canvas.bind("<Leave>", lambda e: canvas.unbind_all("<MouseWheel>"))

        # ── 1. Google Sheets 同步 ────────────────────────────────────────
        f1 = ttk.LabelFrame(inner, text=" 1. 同步 Google Sheets ", padding=10)
        f1.pack(fill="x", **P)
        ttk.Label(f1, text="下載最新資料，更新本機離線版的標本資料。",
                  foreground="gray").pack(anchor="w")
        ttk.Button(f1, text="立即同步", width=14,
                   command=lambda: self._bg(self._sync_sheets)
                   ).pack(anchor="w", pady=(8, 0))

        # ── 2. 壓縮照片 ──────────────────────────────────────────────────
        f2 = ttk.LabelFrame(inner, text=" 2. 壓縮照片並放入 images/ ", padding=10)
        f2.pack(fill="x", **P)

        top = ttk.Frame(f2)
        top.pack(fill="x")
        ttk.Label(top, text="目標資料夾：").pack(side="left")
        self.spec_var = tk.StringVar()
        self.spec_entry = ttk.Entry(top, textvariable=self.spec_var, width=10)
        self.spec_entry.pack(side="left", padx=6)
        ttk.Label(top, text="（如 Cer55）", foreground="gray").pack(side="left")
        ttk.Button(top, text="批次（上層資料夾）",
                   command=self._pick_parent).pack(side="right", padx=(4, 0))
        ttk.Button(top, text="選取照片資料夾",
                   command=self._pick_folder).pack(side="right")

        self.folder_lbl = ttk.Label(f2, text="尚未選取", foreground="gray")
        self.folder_lbl.pack(anchor="w", pady=4)

        lf = ttk.Frame(f2)
        lf.pack(fill="both", expand=True)
        self.listbox = tk.Listbox(lf, height=6, activestyle="none")
        sb = ttk.Scrollbar(lf, orient="vertical", command=self.listbox.yview)
        self.listbox.config(yscrollcommand=sb.set)
        self.listbox.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")

        self.compress_btn = ttk.Button(
            f2, text="壓縮並放入 images/", state="disabled",
            command=lambda: self._bg(self._compress))
        self.compress_btn.pack(anchor="w", pady=(8, 0))

        # ── 3. 同步到 GitHub ─────────────────────────────────────────────
        f3 = ttk.LabelFrame(inner, text=" 3. 同步到 GitHub ", padding=10)
        f3.pack(fill="x", **P)
        ttk.Label(f3, text="將 images/ 的新增與刪除，以及網頁編輯器改過的內容推送到 GitHub。",
                  foreground="gray").pack(anchor="w")
        ttk.Button(f3, text="同步到 GitHub", width=14,
                   command=lambda: self._bg(self._sync_github)
                   ).pack(anchor="w", pady=(8, 0))

        # ── 4. 編輯網頁內容 ──────────────────────────────────────────────
        f4 = ttk.LabelFrame(inner, text=" 4. 編輯網頁內容 ", padding=10)
        f4.pack(fill="x", **P)
        ttk.Label(f4, text="在瀏覽器中直接點文字、換圖片，像改簡報一樣修改網頁。\n"
                           "改好按儲存後，再按上面的「同步到 GitHub」發布。",
                  foreground="gray").pack(anchor="w")
        ttk.Button(f4, text="開啟網頁編輯器", width=14,
                   command=self._open_editor
                   ).pack(anchor="w", pady=(8, 0))

        # ── 5. 資料完整度檢查 ────────────────────────────────────────────
        f5 = ttk.LabelFrame(inner, text=" 5. 資料完整度檢查 ", padding=10)
        f5.pack(fill="x", **P)
        ttk.Label(f5, text="先同步 Google Sheets，再列出缺座標、缺照片、名稱不一致、\n"
                           "DNA 幾乎相同但名稱不同等需要整理的資料。報告只在這台電腦，不會上傳。",
                  foreground="gray").pack(anchor="w")
        ttk.Button(f5, text="產生檢查報告", width=14,
                   command=lambda: self._bg(self._data_check)
                   ).pack(anchor="w", pady=(8, 0))

    # ── 工具 ──────────────────────────────────────────────────────────────────

    def _bg(self, fn):
        threading.Thread(target=fn, daemon=True).start()

    def _log(self, msg):
        def _():
            self.log.config(state="normal")
            self.log.insert("end", msg + "\n")
            self.log.see("end")
            self.log.config(state="disabled")
        self.after(0, _)

    def _clear(self):
        self.log.config(state="normal")
        self.log.delete("1.0", "end")
        self.log.config(state="disabled")

    def _set_state(self, btn, state):
        self.after(0, lambda: btn.config(state=state))

    def _busy(self, msg: str):
        """開始不定進度（跑馬燈）"""
        def _():
            self.status_lbl.config(text=msg, foreground="#c9a84c")
            self.progress.config(mode="indeterminate")
            self.progress.start(12)
        self.after(0, _)

    def _set_progress(self, value: int, total: int, msg: str = ""):
        """切換為確定進度並更新值"""
        pct = round(value / total * 100) if total else 0
        def _():
            self.progress.stop()
            self.progress.config(mode="determinate", maximum=total, value=value)
            label = f"{msg}  {pct}%" if msg else f"{value}/{total}  {pct}%"
            self.status_lbl.config(text=label, foreground="#c9a84c")
        self.after(0, _)

    def _idle(self, msg: str = "待命"):
        """操作結束，重置進度條"""
        def _():
            self.progress.stop()
            self.progress.config(mode="determinate", value=0)
            self.status_lbl.config(text=msg, foreground="gray")
        self.after(0, _)

    def _run_ps(self) -> bool:
        r = _run(
            ["powershell", "-ExecutionPolicy", "Bypass", "-File", str(BUILD_PS)],
            capture_output=True, text=True, cwd=str(BASE))
        for line in r.stdout.strip().splitlines():
            self._log(f"  {line}")
        if r.returncode != 0:
            self._log(f"  [錯誤] {r.stderr.strip()}")
        return r.returncode == 0

    def _git(self, *args) -> bool:
        r = _run(["git"] + list(args), capture_output=True,
                           text=True, encoding="utf-8", errors="replace",
                           cwd=str(BASE))
        out = (r.stdout or "") + (r.stderr or "")
        for line in out.strip().splitlines():
            self._log(f"  {line}")
        return r.returncode == 0

    def _stamp_lastupdated(self):
        """把今天日期寫入 lastupdated.js（頁尾「最後更新」用，純本機、不對外）。"""
        d = datetime.date.today().isoformat()
        (BASE / "lastupdated.js").write_text(
            f'window.LAST_UPDATED = "{d}";\n', encoding="utf-8")

    # ── 1. Google Sheets 同步 ────────────────────────────────────────────────

    def _sync_sheets(self):
        self._busy("同步 Google Sheets 中…")
        self._log("\n▶ 同步 Google Sheets …")
        ok = self._run_ps()
        if ok:
            self._log("✓ 完成，本機離線版已更新")
        else:
            self._log("✗ 失敗，請確認網路連線")
        self._idle("✓ 同步完成" if ok else "✗ 同步失敗")

    # ── 2. 壓縮照片 ──────────────────────────────────────────────────────────

    def _pick_folder(self):
        """單一資料夾模式"""
        folder = filedialog.askdirectory(title="選取包含照片的資料夾")
        if not folder:
            return
        folder = pathlib.Path(folder)
        files  = sorted(f for f in folder.iterdir() if f.suffix.lower() in IMG_EXTS)
        if not files:
            messagebox.showwarning("無圖片", "資料夾中找不到 JPG / PNG / TIF / BMP 圖片")
            return
        self._files   = files
        self._batches = {}
        if not self.spec_var.get():
            self.spec_var.set(folder.name)
        self.spec_entry.config(state="normal")
        self.folder_lbl.config(
            text=f"{folder.name}/  （{len(files)} 張）", foreground="black")
        self.listbox.delete(0, "end")
        for f in files:
            self.listbox.insert("end", f.name)
        self._set_state(self.compress_btn, "normal")
        self._log(f"▶ 已選取：{folder}（{len(files)} 張）")

    def _pick_parent(self):
        """批次模式：選上層資料夾，每個子資料夾視為一個標本"""
        parent = filedialog.askdirectory(title="選取上層資料夾（每個子資料夾為一個標本）")
        if not parent:
            return
        parent = pathlib.Path(parent)
        batches = {}
        for sub in sorted(parent.iterdir()):
            if not sub.is_dir() or sub.name.lower() == "output":
                continue
            try:
                files = sorted(f for f in sub.iterdir() if f.suffix.lower() in IMG_EXTS)
            except PermissionError:
                continue
            if files:
                batches[sub.name] = files

        if not batches:
            messagebox.showwarning("無子資料夾", "所選資料夾中找不到含圖片的子資料夾")
            return

        self._batches = batches
        self._files   = []
        self.spec_var.set("")
        self.spec_entry.config(state="disabled")   # 批次模式不需輸入 ID

        total = sum(len(v) for v in batches.values())
        self.folder_lbl.config(
            text=f"批次：{parent.name}/  （{len(batches)} 個標本，共 {total} 張）",
            foreground="black")
        self.listbox.delete(0, "end")
        for spec_id, files in batches.items():
            self.listbox.insert("end", f"── {spec_id}/ ──")
            for f in files:
                self.listbox.insert("end", f"   {f.name}")
        self._set_state(self.compress_btn, "normal")
        self._log(f"▶ 批次選取：{parent}（{len(batches)} 個標本，共 {total} 張）")

    # ── 衝突詢問（在主執行緒顯示對話框）────────────────────────────────────────

    def _ask_conflict(self, spec_id: str, filename: str):
        """從背景執行緒呼叫，阻塞直到使用者在對話框做出選擇。"""
        result = [('skip', None)]
        event  = threading.Event()

        def show():
            dlg = ConflictDialog(self, spec_id, filename)
            result[0] = dlg.result
            event.set()

        self.after(0, show)
        event.wait()
        return result[0]

    # ── 壓縮核心（單一標本）────────────────────────────────────────────────────

    def _do_compress_one(self, spec_id: str, files: list, on_progress=None) -> int:
        """壓縮並放入 images/<spec_id>/，回傳新增數量。
        以檔名判斷重複；衝突時彈出對話框讓使用者決定。"""
        self._log(f"\n  ── {spec_id} ──")
        out_folder = IMG_DIR / spec_id
        ok = skip = err = 0

        for i, raw in enumerate(files):
            if on_progress:
                on_progress(spec_id, i)
            out_name = raw.stem + ".png"
            out_path = out_folder / out_name
            tag      = f"{spec_id}/{out_name}"

            # ── 檔名衝突：詢問使用者 ────────────────────────────────────
            if out_path.exists():
                if self._conflict_all == 'skip_all':
                    self._log(f"  SKIP  {tag}（略過全部）")
                    skip += 1
                    continue
                elif self._conflict_all == 'overwrite_all':
                    self._log(f"  OVR   {tag}（覆蓋）")
                    # fall through to compress
                else:
                    action, new_name = self._ask_conflict(spec_id, out_name)
                    if action == 'skip':
                        self._log(f"  SKIP  {tag}（略過）")
                        skip += 1
                        continue
                    elif action == 'skip_all':
                        self._log(f"  SKIP  {tag}（略過）")
                        skip += 1
                        self._conflict_all = 'skip_all'
                        continue
                    elif action == 'rename':
                        out_name = new_name
                        out_path = out_folder / out_name
                        tag      = f"{spec_id}/{out_name}"
                    elif action == 'overwrite':
                        self._log(f"  OVR   {tag}（覆蓋）")
                    elif action == 'overwrite_all':
                        self._log(f"  OVR   {tag}（覆蓋）")
                        self._conflict_all = 'overwrite_all'

            # ── 壓縮並寫入 ──────────────────────────────────────────────
            try:
                img = Image.open(raw)
            except Exception as e:
                self._log(f"  ERR   {raw.name}: {e}")
                err += 1
                continue

            try:
                out_folder.mkdir(parents=True, exist_ok=True)
                data = compress(img)
                out_path.write_bytes(data)
                self._log(f"  OK    {tag}（{len(data)//1024} KB）")
                ok += 1
            except Exception as e:
                self._log(f"  ERR   {tag}: {e}")
                err += 1

        self._log(f"  新增 {ok}  |  略過 {skip}  |  錯誤 {err}")
        return ok

    def _compress(self):
        self._conflict_all = None   # 每次壓縮重置「全部略過/覆蓋」狀態
        self._set_state(self.compress_btn, "disabled")

        if self._batches:
            # ── 批次模式 ────────────────────────────────────────────────
            total_files = sum(len(v) for v in self._batches.values())
            self._log(f"\n▶ 批次壓縮 {len(self._batches)} 個標本（共 {total_files} 張）…")
            done = [0]
            def on_progress(spec_id, i):
                done[0] += 1
                self._set_progress(done[0], total_files,
                                   f"壓縮中：{spec_id}  {done[0]}/{total_files}")
            total_ok = sum(
                self._do_compress_one(spec_id, files, on_progress)
                for spec_id, files in self._batches.items()
            )
        else:
            # ── 單一模式 ────────────────────────────────────────────────
            spec_id = self.spec_var.get().strip()
            if not spec_id:
                self.after(0, lambda: messagebox.showerror(
                    "缺少名稱", "請輸入目標資料夾名稱（例如 Cer55）"))
                self._set_state(self.compress_btn, "normal")
                return
            total_files = len(self._files)
            self._log(f"\n▶ 壓縮照片 → images/{spec_id}/（共 {total_files} 張）")
            done = [0]
            def on_progress(sid, i):
                done[0] += 1
                self._set_progress(done[0], total_files,
                                   f"壓縮中：{sid}  {done[0]}/{total_files}")
            total_ok = self._do_compress_one(spec_id, self._files, on_progress)

        if total_ok > 0:
            n = rebuild_manifest()
            self._log(f"\n  manifest.json 已更新（{n} 個資料夾）")
            made, _ = sync_thumbnails(self._log)
            self._log(f"  網頁縮圖已更新（新增 {made} 張）")
            self._log("✓ 完成，可前往步驟 3 同步到 GitHub")
            self._idle("✓ 壓縮完成")
        else:
            self._idle("完成（無新增）")

        self._set_state(self.compress_btn, "normal")

    # ── 5. 資料完整度檢查 ────────────────────────────────────────────────────

    def _data_check(self):
        self._busy("同步 Google Sheets 並檢查資料中…")
        self._log("\n▶ 資料完整度檢查：先同步 Google Sheets …")
        if not self._run_ps():
            self._log("  [提醒] 同步失敗，改用上次下載的資料檢查")
        try:
            path, n, k = data_check.run(BASE)
        except Exception as e:
            self._log(f"✗ 檢查失敗：{e}")
            self._idle("✗ 檢查失敗")
            return
        self._log(f"✓ 已檢查 {n} 筆標本，{k} 類需要注意，報告已在瀏覽器開啟：{path.name}")
        webbrowser.open(path.as_uri())
        self._idle("✓ 檢查完成")

    # ── 4. 網頁編輯器 ────────────────────────────────────────────────────────

    def _open_editor(self):
        exe = pathlib.Path(sys.executable)
        pyw = exe.with_name("pythonw.exe")
        subprocess.Popen([str(pyw if pyw.exists() else exe), str(BASE / "page_editor.py")],
                         cwd=str(BASE), creationflags=_NO_WINDOW,
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL)
        self._log("\n▶ 已開啟網頁編輯器（瀏覽器稍後會打開；按編輯器下方的「結束編輯器」即關閉）")

    # ── 3. 同步到 GitHub ─────────────────────────────────────────────────────

    def _sync_github(self):
        TOTAL  = 4
        result = ["待命"]   # finally 用

        try:
            # ── 1. 重建索引：manifest.json + data.js（25%）───────────────
            #     須同時重建 data.js 內嵌索引，否則離線版（file://）看不到新圖
            self._set_progress(1, TOTAL, "1/4 更新索引…")
            self._log("\n▶ 同步 images/ 到 GitHub …")
            self._log("  重建 manifest.json 與 data.js（含最新圖片索引）…")
            if not self._run_ps():
                self._log("  [提醒] build.ps1 失敗，改僅重建 manifest.json（data.js 未更新）")
                n = rebuild_manifest()
                self._log(f"  manifest.json 已更新（{n} 個資料夾）")

            self._log("  產生／更新網頁縮圖（thumbs/）…")
            made, removed = sync_thumbnails(self._log)
            self._log(f"  縮圖：新增或更新 {made} 張、移除 {removed} 張")

            # ── 1.5 檢查大小寫（Windows 不分大小寫，GitHub Pages 會分）──
            self._log("  檢查 images/ 路徑大小寫是否與 git 記錄一致…")
            case_fixed = fix_case_mismatches()
            if case_fixed:
                self._log(f"  [已修正] {len(case_fixed)} 個路徑大小寫與 git 記錄不符（修好才不會線上顯示不出來）：")
                for f in case_fixed:
                    self._log(f"    {f}")
            else:
                self._log("  大小寫檢查正常")

            # ── 2. 暫存所有變更（50%）──────────────────────────────────
            self._set_progress(2, TOTAL, "2/4 暫存變更…")
            self._stamp_lastupdated()
            # 網頁引用的 .js/.css 加上內容指紋，改過的檔案手機才不會一直用舊快取
            try:
                changed = stamp_versions.stamp_all(BASE)
                if changed:
                    self._log("  已更新網頁檔案版本號：" + "、".join(changed))
            except Exception as e:
                self._log(f"  [提醒] 更新版本號失敗：{e}")
            self._log("  暫存 images/ thumbs/ image_for_web/ 網頁 HTML 物種介紹／翅斑資料 manifest.json data.js lastupdated.js …")
            self._git("add", "-A", "images/", "thumbs/", "image_for_web/", "*.html",
                      "lib/species-notes.js", "lib/wing-key-data.js",
                      "manifest.json", "data.js", "lastupdated.js")

            # 顯示已暫存清單（方便診斷）
            r = _run(
                ["git", "status", "--short"],
                capture_output=True, text=True, cwd=str(BASE))
            staged_lines = [ln for ln in r.stdout.strip().splitlines()
                            if not ln.startswith("??")]
            if staged_lines:
                self._log("  已暫存的變更：")
                for ln in staged_lines:
                    self._log(f"    {ln}")
            else:
                self._log("  （無暫存變更）")

            # ── 3. 確認並提交（75%）────────────────────────────────────
            self._set_progress(3, TOTAL, "3/4 提交中…")
            self._log("  確認是否有需要提交的內容…")
            has_changes = _run(
                ["git", "diff", "--cached", "--quiet"], cwd=str(BASE)).returncode != 0
            if not has_changes:
                self._log("  沒有需要同步的變更")
                result[0] = "無需同步"
                return

            if not self._git("commit", "-m", "同步網站內容到 GitHub"):
                result[0] = "✗ commit 失敗"
                return

            # ── 4. 推送（時間不定 → 跑馬燈）──────────────────────────
            self._busy("4/4 推送到 GitHub 中…")
            self._log("  推送到 GitHub（視網路速度需數秒）…")
            ok = self._git("push")
            if ok:
                self._log("✓ 同步完成！網站約 1～2 分鐘後更新。")
                result[0] = "✓ 同步完成"
            else:
                self._log("✗ push 失敗，請確認網路與 git 設定")
                result[0] = "✗ push 失敗"

        except Exception as e:
            self._log(f"  [未預期錯誤] {e}")
            result[0] = "✗ 發生錯誤"
        finally:
            self._idle(result[0])   # 無論如何都會重置進度條

if __name__ == "__main__":
    app = App()
    app.mainloop()
