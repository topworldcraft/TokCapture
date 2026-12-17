# Rakam: personal TikTok LIVE recorder

## Run (needs Python 3.10+ and FFmpeg)
- Windows: `winget install Python.Python.3.12` and `winget install ffmpeg`, then double-click `start-windows.bat`
- Mac: `brew install python ffmpeg`, then `./start.sh`
- Linux: install python3 and ffmpeg, then `./start.sh`

It opens http://127.0.0.1:8765. MP4s are saved in `recordings/`.

## Notes
- Keep the computer on and the program running while recording.
- Auto-record remembers accounts in `watchlist.json` and checks every 45 seconds.
- If TikTok asks for a login, export your own cookies in Netscape format to `cookies.txt` here. Keep that file private.
- If it stops detecting LIVEs, run the start script again; it updates yt-dlp.
- Private, subscriber-only and region-blocked LIVEs that your account cannot watch will not record.

## Run in the browser with GitHub Codespaces
1. Keep the repository Private.
2. Code > Codespaces > Create codespace on main. Wait for the Rakam tab (or open it from the PORTS tab).
3. Keep the port visibility Private.
4. Download your recordings, then stop the codespace to save free hours.
