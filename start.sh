#!/bin/sh
cd "$(dirname "$0")"
command -v ffmpeg >/dev/null || { echo "Install FFmpeg first (Mac: brew install ffmpeg)"; exit 1; }
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q -U -r requirements.txt && exec .venv/bin/python app.py
