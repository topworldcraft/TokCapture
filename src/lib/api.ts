import type { HealthResponse, RecordingMetadata, ResolvedLiveInfo } from '../types.ts';

const BACKEND_STORAGE_KEY = 'tokcapture_backend_url';

export function getStoredBackendUrl(): string {
  try {
    const saved = localStorage.getItem(BACKEND_STORAGE_KEY);
    if (saved && /^https?:\/\//i.test(saved)) {
      return saved.replace(/\/+$/, '');
    }
  } catch {
    // ignore storage access issues
  }
  return '';
}

export function setStoredBackendUrl(url: string): string {
  const cleaned = url.trim().replace(/\/+$/, '');
  if (!cleaned) {
    localStorage.removeItem(BACKEND_STORAGE_KEY);
    return '';
  }
  const parsed = new URL(cleaned);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Backend URL must start with http:// or https://');
  }
  const normalized = parsed.toString().replace(/\/+$/, '');
  localStorage.setItem(BACKEND_STORAGE_KEY, normalized);
  return normalized;
}

function apiUrl(path: string): string {
  const base = getStoredBackendUrl();
  return base ? `${base}${path}` : path;
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(apiUrl('/api/health'));
  return handleJson<HealthResponse>(res);
}

export async function inspectLiveUrl(url: string): Promise<ResolvedLiveInfo> {
  const res = await fetch(apiUrl('/api/inspect'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  return handleJson<ResolvedLiveInfo>(res);
}

export async function fetchRecordings(): Promise<RecordingMetadata[]> {
  const res = await fetch(apiUrl('/api/recordings'));
  const data = await handleJson<{ recordings: RecordingMetadata[] }>(res);
  return data.recordings;
}

export async function startRecording(
  url: string,
  qualityId?: string
): Promise<{ recording: RecordingMetadata; resolved: ResolvedLiveInfo }> {
  const res = await fetch(apiUrl('/api/recordings/start'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, qualityId }),
  });
  return handleJson<{ recording: RecordingMetadata; resolved: ResolvedLiveInfo }>(res);
}

export async function stopRecording(id: string): Promise<RecordingMetadata> {
  const res = await fetch(apiUrl(`/api/recordings/${encodeURIComponent(id)}/stop`), {
    method: 'POST',
  });
  const data = await handleJson<{ recording: RecordingMetadata }>(res);
  return data.recording;
}

export async function deleteRecording(id: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/recordings/${encodeURIComponent(id)}`), {
    method: 'DELETE',
  });
  await handleJson<{ ok: boolean }>(res);
}

export function getVideoPreviewUrl(id: string): string {
  return apiUrl(`/api/recordings/${encodeURIComponent(id)}/video`);
}

export function getDownloadUrl(id: string): string {
  return apiUrl(`/api/recordings/${encodeURIComponent(id)}/download`);
}
