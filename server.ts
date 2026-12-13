import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  assertValidId,
  checkFfmpegAvailable,
  deleteRecordingJob,
  getActiveRecordingCount,
  getRecording,
  initRecorderStorage,
  listRecordings,
  resolveSafeRecordingPath,
  startRecordingJob,
  stopRecordingJob,
} from './server/recorderManager.ts';
import { resolveTikTokInput } from './server/tiktokResolver.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  await initRecorderStorage();
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Optional CORS bridge for static GitHub Pages frontend connecting to self-hosted backend
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:') ||
        /^https:\/\/[a-z0-9-]+\.github\.io$/i.test(origin))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', async (_req, res) => {
    const tools = await checkFfmpegAvailable();
    res.json({
      ok: true,
      ffmpeg: tools.ffmpeg,
      ffprobe: tools.ffprobe,
      activeCount: getActiveRecordingCount(),
    });
  });

  app.post('/api/inspect', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    try {
      const info = await resolveTikTokInput(rawUrl);
      res.json(info);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to inspect TikTok LIVE link.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/recordings', async (_req, res) => {
    const list = await listRecordings();
    res.json({ recordings: list });
  });

  app.post('/api/recordings/start', async (req, res) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
      const requestedQualityId = typeof req.body?.qualityId === 'string' ? req.body.qualityId : '';

      if (!rawUrl.trim()) {
        res.status(400).json({ error: 'Paste a TikTok LIVE link or @username to start recording.' });
        return;
      }

      const resolved = await resolveTikTokInput(rawUrl);
      if (resolved.status === 'offline' || !resolved.highestQuality) {
        res.status(409).json({
          error: resolved.message || 'Broadcast is currently offline or has no active stream source.',
        });
        return;
      }

      const chosenTier =
        resolved.qualities.find((q) => q.id === requestedQualityId) ?? resolved.highestQuality;

      const job = await startRecordingJob({
        sourceUrl: chosenTier.preferredUrl,
        username: resolved.username,
        nickname: resolved.nickname,
        title: resolved.title,
        roomUrl: resolved.roomUrl,
        qualityLabel: chosenTier.label,
        resolution: chosenTier.resolution,
        format: chosenTier.format,
      });

      res.status(201).json({ recording: job, resolved });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to start broadcast capture.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/recordings/:id/stop', async (req, res) => {
    try {
      const recording = await stopRecordingJob(req.params.id);
      res.json({ recording });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to stop recording.';
      res.status(400).json({ error: message });
    }
  });

  app.delete('/api/recordings/:id', async (req, res) => {
    try {
      await deleteRecordingJob(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to delete recording.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/recordings/:id/video', async (req, res) => {
    try {
      const id = assertValidId(req.params.id);
      const record = await getRecording(id);
      if (!record || record.status !== 'ready') {
        res.status(404).json({ error: 'Video preview is not ready.' });
        return;
      }

      const filePath = resolveSafeRecordingPath(`${id}.mp4`);
      const stat = await fsp.stat(filePath).catch(() => null);
      if (!stat) {
        res.status(404).json({ error: 'Video file missing.' });
        return;
      }

      const total = stat.size;
      const range = req.headers.range;
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', 'video/mp4');

      if (range) {
        const match = range.match(/bytes=(\d+)-(\d*)/);
        if (!match) {
          res.status(416).end();
          return;
        }
        const start = Number.parseInt(match[1], 10);
        const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
        if (start >= total || start > end) {
          res.status(416).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }

      res.setHeader('Content-Length', String(total));
      fs.createReadStream(filePath).pipe(res);
    } catch {
      res.status(400).json({ error: 'Invalid recording request.' });
    }
  });

  app.get('/api/recordings/:id/download', async (req, res) => {
    try {
      const id = assertValidId(req.params.id);
      const record = await getRecording(id);
      if (!record || record.status !== 'ready') {
        res.status(404).json({ error: 'Recording is not ready for download.' });
        return;
      }

      const filePath = resolveSafeRecordingPath(`${id}.mp4`);
      const stat = await fsp.stat(filePath).catch(() => null);
      if (!stat) {
        res.status(404).json({ error: 'MP4 file not found.' });
        return;
      }

      const safeFileName = record.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      res.setHeader('Content-Length', String(stat.size));
      fs.createReadStream(filePath).pipe(res);
    } catch {
      res.status(400).json({ error: 'Invalid download request.' });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TokCapture server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TokCapture server:', err);
  process.exit(1);
});
