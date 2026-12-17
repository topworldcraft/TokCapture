@echo off
cd /d "%~dp0"
where ffmpeg >nul 2>nul || (echo FFmpeg is missing. Run: winget install ffmpeg & pause & exit /b)
py -m pip install -U -r requirements.txt
py app.py
pause
