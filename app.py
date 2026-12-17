"""Rakam - personal TikTok LIVE recorder. Runs only on your own computer."""
import json, os, re, subprocess, sys, threading, time, uuid, webbrowser
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from flask import Flask, abort, jsonify, request, send_from_directory

BASE = Path(__file__).resolve().parent
OUT = BASE / "recordings"
OUT.mkdir(exist_ok=True)
WATCH_FILE = BASE / "watchlist.json"
COOKIES = BASE / "cookies.txt"          # optional: your own TikTok login
PORT = int(os.environ.get("PORT", 8765))
CHECK_EVERY = 45                        # seconds between auto-record checks
CODESPACE = os.environ.get("CODESPACE_NAME")
HOSTS = {"127.0.0.1", "localhost"}
if CODESPACE:                           # your private GitHub Codespaces address
    domain = os.environ.get("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN", "app.github.dev")
    HOSTS.add(f"{CODESPACE}-{PORT}.{domain}")

app = Flask(__name__, static_folder=None)
jobs, lock = {}, threading.Lock()


def username_from(text):
    """Accepts @name, name, a profile/LIVE link or a vt.tiktok.com share link."""
    text = (text or "").strip()
    link = re.search(r"https?://\S+", text)
    if link:
        url = link.group(0)
        for _ in range(2):
            p = urlparse(url)
            host = p.hostname or ""
            if host != "tiktok.com" and not host.endswith(".tiktok.com"):
                return None
            m = re.match(r"/@([\w.]{2,24})", p.path)
            if m:
                return m.group(1)
            try:  # follow a short share link
                url = urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=15).geturl()
            except Exception:
                return None
        return None
    m = re.fullmatch(r"@?([\w.]{2,24})", text)
    return m.group(1) if m else None


def probe(user):
    """Return (stream, None) if live, else (None, reason)."""
    cmd = [sys.executable, "-m", "yt_dlp", "-J", "--no-warnings"]
    if COOKIES.exists():
        cmd += ["--cookies", str(COOKIES)]
    cmd.append(f"https://www.tiktok.com/@{user}/live")
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
        if r.returncode:
            return None, (r.stderr.strip().splitlines() or ["Could not reach TikTok"])[-1]
        info = json.loads(r.stdout)
        fmt = info if info.get("url") else info["formats"][-1]  # sorted worst -> best
        return {"url": fmt["url"], "headers": fmt.get("http_headers", {})}, None
    except Exception as e:
        return None, str(e)


def remux(ts):
    """Lossless .ts -> .mp4. Keeps the .ts if conversion fails."""
    mp4 = ts.with_suffix(".mp4")
    r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(ts), "-c", "copy",
                        "-movflags", "+faststart", str(mp4)], capture_output=True)
    if r.returncode == 0 and mp4.exists():
        ts.unlink()
        return True
    mp4.unlink(missing_ok=True)
    return False


def capture(job, stream):
    ts = OUT / f"{job['user']}_{datetime.now():%Y%m%d_%H%M%S}.ts"
    cmd = ["ffmpeg", "-y", "-loglevel", "error"]
    if stream["url"].startswith("http"):
        cmd += ["-rw_timeout", "30000000", "-reconnect", "1", "-reconnect_streamed", "1",
                "-reconnect_delay_max", "10"]
        if stream["headers"]:
            cmd += ["-headers", "".join(f"{k}: {v}\r\n" for k, v in stream["headers"].items())]
    cmd += ["-i", stream["url"], "-c", "copy", "-f", "mpegts", str(ts)]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    job.update(state="recording", started=time.time(), file=ts.name, size=0, note="")
    while proc.poll() is None:
        if job["stop"].is_set():
            try:
                proc.communicate(b"q", timeout=15)
            except Exception:
                proc.kill()
                proc.wait()
            break
        job["size"] = ts.stat().st_size if ts.exists() else 0
        time.sleep(1)
    if not ts.exists() or ts.stat().st_size < 10_000:
        ts.unlink(missing_ok=True)
        return False
    job.update(state="saving")
    remux(ts)
    return True


def worker(job):
    saved = failures = 0
    while not job["stop"].is_set():
        job.update(state="checking")
        stream, reason = probe(job["user"])
        if job["stop"].is_set():
            break
        if stream:
            if capture(job, stream):
                saved, failures = saved + 1, 0
            else:
                failures += 1
            if failures >= 3 and not job["auto"]:
                job.update(state="error", note="Stream opened but no video arrived.")
                return
            job["stop"].wait(5 if not failures else 20)
        elif job["auto"]:
            job.update(state="waiting", note=reason)
            job["stop"].wait(CHECK_EVERY)
        else:
            job.update(state="done" if saved else "error", note="" if saved else reason)
            return
    job.update(state="done", note="")


def save_watchlist():
    users = sorted({j["user"] for j in jobs.values() if j["auto"] and not j["stop"].is_set()})
    WATCH_FILE.write_text(json.dumps(users))


def start(user, auto):
    with lock:
        for j in jobs.values():
            if j["user"].lower() == user.lower() and j["thread"].is_alive():
                return None
        jid = uuid.uuid4().hex[:8]
        job = {"id": jid, "user": user, "auto": auto, "state": "checking", "note": "",
               "size": 0, "started": None, "file": None, "stop": threading.Event()}
        job["thread"] = threading.Thread(target=worker, args=(job,), daemon=True)
        jobs[jid] = job
        job["thread"].start()
        save_watchlist()
        return job


@app.before_request
def local_only():
    # Blocks other websites in your browser from controlling the recorder.
    if request.host.split(":")[0] not in HOSTS:
        abort(403)
    if request.method != "GET" and request.headers.get("X-Rakam") != "1":
        abort(403)


@app.get("/")
def index():
    return send_from_directory(BASE, "index.html")


@app.get("/api/state")
def state():
    keys = ("id", "user", "auto", "state", "note", "size", "started")
    files = [{"name": p.name, "size": p.stat().st_size, "time": p.stat().st_mtime}
             for p in OUT.glob("*.mp4")]
    busy = {j["file"].replace(".ts", ".mp4") for j in jobs.values()
            if j["file"] and j["state"] in ("recording", "saving")}
    return jsonify(
        jobs=[{k: j[k] for k in keys} for j in list(jobs.values())],
        files=sorted((f for f in files if f["name"] not in busy), key=lambda f: -f["time"]))


@app.post("/api/record")
def record():
    data = request.get_json(silent=True) or {}
    user = username_from(data.get("target"))
    if not user:
        return jsonify(error="Enter a TikTok username or LIVE link."), 400
    if not start(user, bool(data.get("auto"))):
        return jsonify(error=f"@{user} is already in the list."), 409
    return jsonify(ok=True)


@app.post("/api/jobs/<jid>/stop")
def stop(jid):
    job = jobs.get(jid) or abort(404)
    if job["thread"].is_alive():
        job["stop"].set()
    else:
        jobs.pop(jid, None)
    save_watchlist()
    return jsonify(ok=True)


@app.get("/files/<name>")
def get_file(name):
    return send_from_directory(OUT, name, as_attachment="dl" in request.args)


@app.delete("/files/<name>")
def delete_file(name):
    path = OUT / Path(name).name
    if path.suffix != ".mp4" or not path.is_file():
        abort(404)
    path.unlink()
    return jsonify(ok=True)


if __name__ == "__main__":
    ignore = BASE / ".gitignore"        # keep videos and login cookies off GitHub
    if not ignore.exists():
        ignore.write_text("recordings/\ncookies.txt\nwatchlist.json\n.venv/\n__pycache__/\n")
    for leftover in OUT.glob("*.ts"):   # recover recordings cut off by a crash
        remux(leftover)
    if WATCH_FILE.exists():
        for u in json.loads(WATCH_FILE.read_text() or "[]"):
            start(u, True)
    if not CODESPACE:
        threading.Timer(1, webbrowser.open, [f"http://127.0.0.1:{PORT}"]).start()
    try:
        app.run("127.0.0.1", PORT, threaded=True)
    except KeyboardInterrupt:
        pass
    finally:
        for j in list(jobs.values()):
            j["stop"].set()
        for j in list(jobs.values()):
            j["thread"].join(60)
