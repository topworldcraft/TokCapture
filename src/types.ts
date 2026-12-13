export interface StreamQualityTier {
  id: string;
  label: string;
  resolution: string;
  bitrateKbps: number | null;
  fps: number | null;
  codec: string | null;
  flvUrl: string | null;
  hlsUrl: string | null;
  preferredUrl: string;
  format: 'flv' | 'hls';
}

export interface ResolvedLiveInfo {
  status: 'live' | 'offline' | 'direct';
  username: string;
  nickname: string;
  title: string;
  roomId: string | null;
  roomUrl: string;
  avatarUrl: string | null;
  viewerCount: number | null;
  qualities: StreamQualityTier[];
  highestQuality: StreamQualityTier | null;
  message?: string;
}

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

export interface HealthResponse {
  ok: boolean;
  ffmpeg: boolean;
  ffprobe: boolean;
  activeCount: number;
}
