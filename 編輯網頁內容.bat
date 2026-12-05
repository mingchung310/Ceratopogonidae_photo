@echo off
chcp 65001 >nul
cd /d "%~dp0"
python page_editor.py
if errorlevel 1 (
    echo.
    echo [錯誤] 請確認已安裝 Python 3
    pause
)
