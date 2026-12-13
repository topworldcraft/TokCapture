import { execFile, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { assertSafePublicUrl } from './ssrfGuard.ts';
import { DESKTOP_USER_AGENT } from './tiktokResolver.ts';

const execFileAsync = promisify(execFile);

export const RECORDINGS_DIR = path.resolve(process.cwd(), 'recordings');
const INDEX_FILE = path.join(RECORDINGS_DIR, 'index.json');
const ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export type RecordingStatus = 'connecting' | 'recording' | 'finalizing' | 'ready' | 'error';

export interface RecordingMetadata {
  id: string;
  username: string;
  nickname: string;
  title: string;
  roomUrl: string;
  qualityLabel: string;
  resolution: string;
  format: 'flv' | 'hls';
  status: RecordingStatus;
  startedAt: string;
  endedAt: string | null;
  elapsedSeconds: number;
  durationSeconds: number | null;
  fileSizeBytes: number;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  bitrateKbps: number | null;
  fileName: string;
  errorMessage: string | null;
}

interface ActiveJob {
  id: string;
  process: ChildProcess;
  tsPath: string;
  mp4Path: string;
  startedAtMs: number;
  stopping: boolean;
  stderrTail: string[];
}

const activeJobs = new Map<string, ActiveJob>();
let recordsCache: RecordingMetadata[] = [];
let initialized = false;

export function assertValidId(id: string): string {
  if (!ID_REGEX.test(id)) {
    throw new Error('Invalid recording identifier.');
  }
  return id;
}

export function resolveSafeRecordingPath(fileName: string): string {
  const safeName = path.basename(fileName);
  const resolved = path.resolve(RECORDINGS_DIR, safeName);
  if (!resolved.startsWith(RECORDINGS_DIR + path.sep)) {
    throw new Error('Invalid file path.');
  }
  return resolved;
}

async function saveIndex(): Promise<void> {
  await fsp.mkdir(RECORDINGS_DIR, { recursive: true });
  await fsp.writeFile(INDEX_FILE, JSON.stringify(recordsCache, null, 2), 'utf8');
}

export async function initRecorderStorage(): Promise<void> {
  if (initialized) return;
  await fsp.mkdir(RECORDINGS_DIR, { recursive: true });
  try {
    const raw = await fsp.readFile(INDEX_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      recordsCache = parsed.map((rec: RecordingMetadata) => {
        if (rec.status === 'connecting' || rec.status === 'recording' || rec.status === 'finalizing') {
          const mp4Path = resolveSafeRecordingPath(`${rec.id}.mp4`);
          if (fs.existsSync(mp4Path)) {
            return { ...rec, status: 'ready' as RecordingStatus };
          }
          return {
            ...rec,
            status: 'error' as RecordingStatus,
            errorMessage: 'Recording interrupted when server restarted.',
          };
        }
        return rec;
      });
    }
  } catch {
    recordsCache = [];
  }
  initialized = true;
}

function runFfmpegRemux(tsPath: string, mp4Path: string, withAacBsf: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      tsPath,
      '-c',
      'copy',
      ...(withAacBsf ? ['-bsf:a', 'aac_adtstoasc'] : []),
      '-movflags',
      '+faststart',
      mp4Path,
    ];
    const proc = spawn('ffmpeg', args, { shell: false });
    let errText = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      errText += chunk.toString('utf8');
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(errText.trim() || `FFmpeg remux exited with code ${code}`));
    });
  });
}

async function probeMediaFile(mp4Path: string): Promise<{
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  bitrateKbps: number | null;
  fileSizeBytes: number;
}> {
  const stat = await fsp.stat(mp4Path);
  const { stdout } = await execFileAsync(
    'ffprobe',
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', mp4Path],
    { shell: false }
  );
  const info = JSON.parse(stdout) as {
    format?: { duration?: string; bit_rate?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
    }>;
  };

  const videoStream = info.streams?.find((s) => s.codec_type === 'video');
  const audioStream = info.streams?.find((s) => s.codec_type === 'audio');

  let fps: number | null = null;
  if (videoStream?.avg_frame_rate && videoStream.avg_frame_rate.includes('/')) {
    const [numStr, denStr] = videoStream.avg_frame_rate.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (den > 0 && num > 0) {
      fps = Math.round((num / den) * 100) / 100;
    }
  }

  const durationSeconds = info.format?.duration ? Math.round(Number(info.format.duration) * 10) / 10 : null;
  const bitrateKbps = info.format?.bit_rate ? Math.round(Number(info.format.bit_rate) / 1000) : null;

  return {
    durationSeconds,
    width: videoStream?.width ?? null,
    height: videoStream?.height ?? null,
    fps,
    videoCodec: videoStream?.codec_name ? videoStream.codec_name.toUpperCase() : null,
    audioCodec: audioStream?.codec_name ? audioStream.codec_name.toUpperCase() : null,
    bitrateKbps,
    fileSizeBytes: stat.size,
  };
}

async function finalizeJob(job: ActiveJob): Promise<RecordingMetadata> {
  activeJobs.delete(job.id);
  const record = recordsCache.find((r) => r.id === job.id);
  if (!record) {
    throw new Error('Recording metadata missing.');
  }

  record.status = 'finalizing';
  record.endedAt = new Date().toISOString();
  record.elapsedSeconds = Math.max(1, Math.round((Date.now() - job.startedAtMs) / 1000));
  await saveIndex();

  try {
    const tsStat = await fsp.stat(job.tsPath).catch(() => null);
    if (!tsStat || tsStat.size < 1024) {
      await fsp.rm(job.tsPath, { force: true });
      record.status = 'error';
      record.errorMessage =
        job.stderrTail.slice(-3).join(' ').trim() ||
        'No video frames were received from the broadcast stream.';
      await saveIndex();
      return record;
    }

    try {
      await runFfmpegRemux(job.tsPath, job.mp4Path, true);
    } catch {
      await runFfmpegRemux(job.tsPath, job.mp4Path, false);
    }

    await fsp.rm(job.tsPath, { force: true });

    const probed = await probeMediaFile(job.mp4Path);
    record.status = 'ready';
    record.durationSeconds = probed.durationSeconds ?? record.elapsedSeconds;
    record.fileSizeBytes = probed.fileSizeBytes;
    record.width = probed.width;
    record.height = probed.height;
    record.fps = probed.fps;
    record.videoCodec = probed.videoCodec;
    record.audioCodec = probed.audioCodec;
    record.bitrateKbps = probed.bitrateKbps;
    if (probed.width && probed.height) {
      record.resolution = `${probed.width}×${probed.height}`;
    }
    record.errorMessage = null;
    await saveIndex();
    return record;
  } catch (err) {
    await fsp.rm(job.tsPath, { force: true });
    record.status = 'error';
    record.errorMessage = err instanceof Error ? err.message : 'Failed to finalize MP4 file.';
    await saveIndex();
    return record;
  }
}

export async function startRecordingJob(params: {
  sourceUrl: string;
  username: string;
  nickname: string;
  title: string;
  roomUrl: string;
  qualityLabel: string;
  resolution: string;
  format: 'flv' | 'hls';
}): Promise<RecordingMetadata> {
  await initRecorderStorage();
  const safeStreamUrl = await assertSafePublicUrl(params.sourceUrl, { allowAnyPublicDomain: true });

  const id = `rec_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const cleanUser = params.username.replace(/[^a-zA-Z0-9._-]/g, '') || 'creator';
  const tsPath = resolveSafeRecordingPath(`${id}.ts`);
  const mp4Path = resolveSafeRecordingPath(`${id}.mp4`);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const fileName = `tokcapture_${cleanUser}_${stamp}.mp4`;

  const record: RecordingMetadata = {
    id,
    username: cleanUser,
    nickname: params.nickname || cleanUser,
    title: params.title || `${cleanUser} LIVE`,
    roomUrl: params.roomUrl,
    qualityLabel: params.qualityLabel,
    resolution: params.resolution,
    format: params.format,
    status: 'connecting',
    startedAt: new Date().toISOString(),
    endedAt: null,
    elapsedSeconds: 0,
    durationSeconds: null,
    fileSizeBytes: 0,
    width: null,
    height: null,
    fps: null,
    videoCodec: null,
    audioCodec: null,
    bitrateKbps: null,
    fileName,
    errorMessage: null,
  };

  recordsCache.unshift(record);
  await saveIndex();

  const ffmpegArgs = [
    '-hide_banner',
    '-loglevel',
    'warning',
    '-y',
    '-reconnect',
    '1',
    '-reconnect_streamed',
    '1',
    '-reconnect_delay_max',
    '5',
    '-user_agent',
    DESKTOP_USER_AGENT,
    '-headers',
    'Referer: https://www.tiktok.com/\r\nOrigin: https://www.tiktok.com\r\n',
    '-i',
    safeStreamUrl.toString(),
    '-c',
    'copy',
    '-f',
    'mpegts',
    tsPath,
  ];

  const proc = spawn('ffmpeg', ffmpegArgs, { shell: false, stdio: ['pipe', 'ignore', 'pipe'] });
  const job: ActiveJob = {
    id,
    process: proc,
    tsPath,
    mp4Path,
    startedAtMs: Date.now(),
    stopping: false,
    stderrTail: [],
  };
  activeJobs.set(id, job);

  proc.stderr?.on('data', (chunk: Buffer) => {
    const lines = chunk
      .toString('utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of lines) {
      job.stderrTail.push(line);
      if (job.stderrTail.length > 10) job.stderrTail.shift();
    }
  });

  proc.on('close', () => {
    if (!job.stopping && activeJobs.has(id)) {
      void finalizeJob(job);
    }
  });

  proc.on('error', (err) => {
    job.stderrTail.push(err.message);
    if (!job.stopping && activeJobs.has(id)) {
      void finalizeJob(job);
    }
  });

  return record;
}

export async function stopRecordingJob(rawId: string): Promise<RecordingMetadata> {
  await initRecorderStorage();
  const id = assertValidId(rawId);
  const job = activeJobs.get(id);
  const existing = recordsCache.find((r) => r.id === id);

  if (!existing) {
    throw new Error('Recording not found.');
  }
  if (!job) {
    return existing;
  }

  job.stopping = true;
  existing.status = 'finalizing';

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    job.process.once('close', finish);

    try {
      job.process.stdin?.write('q\n');
      job.process.stdin?.end();
    } catch {
      // fallback to SIGINT
    }

    setTimeout(() => {
      if (!settled) {
        try {
          job.process.kill('SIGINT');
        } catch {
          // ignore
        }
      }
    }, 1200);

    setTimeout(() => {
      if (!settled) {
        try {
          job.process.kill('SIGKILL');
        } catch {
          // ignore
        }
        finish();
      }
    }, 3500);
  });

  return finalizeJob(job);
}

export async function listRecordings(): Promise<RecordingMetadata[]> {
  await initRecorderStorage();
  const updated = await Promise.all(
    recordsCache.map(async (rec) => {
      const job = activeJobs.get(rec.id);
      if (job) {
        const stat = await fsp.stat(job.tsPath).catch(() => null);
        const bytes = stat?.size ?? 0;
        const elapsed = Math.max(0, Math.round((Date.now() - job.startedAtMs) / 1000));
        if (bytes > 0 && rec.status === 'connecting') {
          rec.status = 'recording';
        }
        rec.fileSizeBytes = bytes;
        rec.elapsedSeconds = elapsed;
      }
      return { ...rec };
    })
  );
  return updated;
}

export async function getRecording(rawId: string): Promise<RecordingMetadata | null> {
  const all = await listRecordings();
  const id = assertValidId(rawId);
  return all.find((r) => r.id === id) ?? null;
}

export async function deleteRecordingJob(rawId: string): Promise<void> {
  await initRecorderStorage();
  const id = assertValidId(rawId);
  const job = activeJobs.get(id);
  if (job) {
    job.stopping = true;
    try {
      job.process.kill('SIGKILL');
    } catch {
      // ignore
    }
    activeJobs.delete(id);
    await fsp.rm(job.tsPath, { force: true });
  }
  await fsp.rm(resolveSafeRecordingPath(`${id}.mp4`), { force: true });
  await fsp.rm(resolveSafeRecordingPath(`${id}.ts`), { force: true });
  recordsCache = recordsCache.filter((r) => r.id !== id);
  await saveIndex();
}

export function getActiveRecordingCount(): number {
  return activeJobs.size;
}

export async function checkFfmpegAvailable(): Promise<{ ffmpeg: boolean; ffprobe: boolean }> {
  const checkBin = async (bin: string) => {
    try {
      await execFileAsync(bin, ['-version'], { shell: false });
      return true;
    } catch {
      return false;
    }
  };
  const [ffmpeg, ffprobe] = await Promise.all([checkBin('ffmpeg'), checkBin('ffprobe')]);
  return { ffmpeg, ffprobe };
}
