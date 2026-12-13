# TokCapture

Record TikTok LIVE broadcast sources directly at the highest stream quality available — producing clean FastStart MP4 files with zero burned-in comments, notification banners, or phone UI, ready for Premiere Pro, CapCut, Final Cut Pro, and archival.

## Features

- **Broadcast Source Capture**: Resolves TikTok LIVE share links (`tiktok.com/@creator/live`, `vm.tiktok.com/...`, `vt.tiktok.com/...`, `@username`) or direct `.m3u8`/`.flv` feeds and captures the raw broadcast packets via FFmpeg (`-c copy`) without re-encoding.
- **Highest Quality Auto-Selection**: Inspects available stream tiers (`origin`, `uhd`, `hd`, `sd`) and automatically locks onto the highest available resolution and bitrate.
- **Instant Preview & Download**: Remuxes captures into `-movflags +faststart` MP4 files with HTTP Range (`206`) playback in the browser and 1-click MP4 export.
- **GitHub Ready**: Run locally on Node.js 22+, in Docker, or bridge a static GitHub Pages frontend to your own self-hosted backend.

## Prerequisites

- **Node.js 22+** (supports native TypeScript execution for `npm start`)
- **FFmpeg & FFprobe** installed on your system `PATH`

## Run Locally from GitHub

```bash
git clone https://github.com/your-username/tokcapture.git
cd tokcapture
npm install
npm run build
npm start
```

Open `http://localhost:3000`.

For development with live middleware:

```bash
npm run dev
```

## Run with Docker

```bash
docker build -t tokcapture .
docker run -p 3000:3000 -v $(pwd)/recordings:/app/recordings tokcapture
```

## GitHub Pages + Local Server Bridge

GitHub Pages serves static files only and cannot run `ffmpeg` on GitHub's CDN, and raw TypeScript/JSX files in `src/` must be built before GitHub Pages can display them:

1. In your GitHub repository, open **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions** (do **not** select *Deploy from a branch*, which serves raw unbuilt files and results in a blank white page).
3. Push to `main` (or trigger **Actions → Deploy Static UI to GitHub Pages**) to publish the built site.
4. Point the **Custom Recorder Server URL** field in the **GitHub Setup** section to your local or self-hosted TokCapture instance (e.g., `http://localhost:3000`).

