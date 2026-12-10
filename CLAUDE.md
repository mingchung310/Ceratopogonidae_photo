# Ceratopogonidae 標本影像網站 — 維護指南

臺大寄生蟲實驗室蠓科標本影像網站，靜態網頁部署於 GitHub Pages。

- 網站：https://mingchung310.github.io/Ceratopogonidae_photo/
- GitHub：https://github.com/mingchung310/Ceratopogonidae_photo
- Google Sheets（標本資料來源）：https://docs.google.com/spreadsheets/d/1n8A-wMmJxdwwFjKDfL1jsj-Llcz3QQDXrHnJ2fNMNJ8

## 檔案

```
index.html / specimens.html / key.html   認識庫蠓／標本影像／翅斑檢索
dna.html              DNA 序列比對（lib/dna-match.js；比對 Sheets 的 DNA_Coi 欄，在瀏覽器計算）
lib/dna-tree.js       DNA 比對頁的圓形親緣樹資料，由 `node tools/build_dna_tree.js` 產生（新增序列後要重跑才會進樹；lib/dna-tree-view.js 畫樹）
style.css             各頁共用樣式
lib/species-notes.js  物種介紹自訂文字（網頁編輯器「物種介紹／翅斑」寫入）
lib/wing-key-data.js  翅斑檢索資料（同上；lib/wing-key.js 為程式）
lib/i18n.js           中／EN 切換（每頁 <head> 載入）：介面文字對照表 DICT/PATTERNS、元素 data-en、程式用 I18N.L('中','EN')；
                      作者提供的英文內文放在中文段落後的 lang="en" 同類元素；物種介紹英文在 species-notes.js 的 intro_en/refs_en
tools/stamp_versions.py  網頁引用的 .js/.css 自動加 ?v=<內容指紋>（維護工具同步時執行；不用手動改版本號）
tools/data_check.py   資料完整度檢查 → 資料檢查報告.html（只在本機，不上傳；維護工具第 5 步）
intro.js              認識庫蠓頁的互動（目錄、學名連結、文獻連結；網頁編輯器開啟時不作用）
images/               標本圖片（每標本一個子資料夾，≤200KB PNG）
thumbs/               網頁小縮圖（維護工具自動由 images/ 產生，長邊 480px JPG；勿手動改）
image_for_web/        網頁插圖
maintenance_tool.py   維護工具（啟動維護工具.vbs）
build.ps1             產生 manifest.json + data.js
page_editor.py        網頁內容編輯器（從維護工具開啟；editor/ 為注入的 JS/CSS）
add_scalebar.py       旋轉並加比例尺（不上傳 git）
玻片標本清單 (slide mount).csv   Google Sheets 離線備援
RAW image/            原始照片（不上傳 git）
```

## 日常操作

雙擊 `啟動維護工具.vbs`（或 `python maintenance_tool.py`，需 `pip install pillow`）：

1. 同步 Google Sheets
2. 壓縮照片並放入 `images/<標本ID>/`
3. 同步到 GitHub（含網頁編輯器改過的內容）
4. 開啟網頁編輯器
5. 資料完整度檢查（缺座標、缺照片、名稱不一致、DNA 幾乎相同但名稱不同…）

只改標本資料：直接改 Google Sheets，線上版自動更新。
改網頁文字／插圖：維護工具第 4 步，或 `python page_editor.py`（本機 127.0.0.1:8090），在瀏覽器點文字直接改、存回 HTML；
備份在 `editor_backups/`（不上傳 git）。
物種介紹文字、翅斑檢索題目／特徵：網頁編輯器下方「🦟 物種介紹／翅斑」（editor/species.html）。編輯器只在本機注入，線上網站不載入 `editor/`。
本機預覽：雙擊 `index.html`，或 `launch.bat`（localhost:8080）。

## 注意事項

- `data.js`、`manifest.json`、`lastupdated.js` 由腳本產生，不要手動改
- 標本資料夾名稱須和 Sheets 的「Cd+No.」完全一致（含大小寫）
- Windows 不分大小寫、GitHub Pages 分大小寫；請用維護工具推送（會自動修正大小寫）
- 封面圖：資料夾內名稱最小者；加 `0.` 前綴可指定
- 離線開啟靠 `data.js`，不要改用 `fetch()` 讀本機檔案
- `RAW image\IMG_7000.JPG`（比例尺參考圖）勿動
- 英文版：內文（事實、說明文字）的英文必須由作者提供；介面標籤可由 Claude 翻譯。編輯器裡一律顯示中文模式
- 雲端改完 .js/.css 後執行 `python tools/stamp_versions.py` 再提交

## 舊版

2026-12-06 起 git 歷史已重設，只從目前版本開始，GitHub 上沒有舊版。
簡化前的完整版（含互動檢索表、多視窗比對、分類頁）與完整舊歷史只備份在 MiniPC：
`E:\Ceratopogonidae_git_backup_20261206\`（`full_history.bundle` 可用 `git clone` 還原；`v1-完整版.zip` 為舊版檔案）。
