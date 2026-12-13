import { Download, Play, Trash2 } from 'lucide-react';
import { getDownloadUrl } from '../lib/api.ts';
import { formatBytes, formatDuration, formatTimestamp } from '../lib/format.ts';
import type { RecordingMetadata } from '../types.ts';

interface CaptureHistoryProps {
  recordings: RecordingMetadata[];
  loading: boolean;
  selectedPreviewId: string | null;
  onSelectPreview: (recording: RecordingMetadata) => void;
  onDelete: (id: string) => void;
}

function getStatusLabel(status: RecordingMetadata['status']): { text: string; tone: string } {
  switch (status) {
    case 'ready':
      return { text: 'Ready', tone: 'text-emerald-400' };
    case 'recording':
      return { text: 'Recording', tone: 'text-rose-400' };
    case 'connecting':
      return { text: 'Connecting', tone: 'text-amber-300' };
    case 'finalizing':
      return { text: 'Finalizing', tone: 'text-amber-300' };
    case 'error':
      return { text: 'Failed', tone: 'text-rose-400' };
  }
}

export function CaptureHistory({
  recordings,
  loading,
  selectedPreviewId,
  onSelectPreview,
  onDelete,
}: CaptureHistoryProps) {
  return (
    <section id="archive" className="mx-auto max-w-6xl px-6 py-16">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">
            Session Captures
          </h2>
          <p className="mt-1 text-sm text-neutral-400">
            Clean broadcast MP4 files saved on this host, ready to preview or download.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-neutral-400">
          {recordings.length} {recordings.length === 1 ? 'file' : 'files'}
        </span>
      </div>

      {loading ? (
        <div className="mt-4 space-y-2.5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-14 animate-pulse rounded-lg border border-white/8 bg-[#13151A]"
            />
          ))}
        </div>
      ) : recordings.length === 0 ? (
        <div className="mt-6 rounded-lg border border-white/10 bg-[#13151A] px-6 py-10 text-center">
          <p className="text-sm font-medium text-neutral-300">
            No recordings captured yet
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Paste a TikTok LIVE link above and press Record Highest Quality to create your first clean MP4.
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-lg border border-white/10 bg-[#13151A]">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs font-medium text-neutral-400">
                <th className="px-4 py-3">Broadcast</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Quality</th>
                <th className="px-4 py-3 text-right">Duration</th>
                <th className="px-4 py-3 text-right">Size</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {recordings.map((rec) => {
                const statusInfo = getStatusLabel(rec.status);
                const isSelected = selectedPreviewId === rec.id;
                return (
                  <tr
                    key={rec.id}
                    className={`transition-colors hover:bg-white/[0.03] ${
                      isSelected ? 'bg-white/[0.04]' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-white">@{rec.username}</div>
                      <div className="max-w-xs truncate text-xs text-neutral-400">
                        {rec.errorMessage || rec.title} · {formatTimestamp(rec.startedAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-medium ${statusInfo.tone}`}>
                        {statusInfo.text}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-neutral-300 tabular-nums">
                      {rec.resolution || rec.qualityLabel}
                      {rec.fps ? ` · ${rec.fps}fps` : ''}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-neutral-200 tabular-nums">
                      {formatDuration(rec.durationSeconds ?? rec.elapsedSeconds)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-neutral-300 tabular-nums">
                      {formatBytes(rec.fileSizeBytes)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        {rec.status === 'ready' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onSelectPreview(rec)}
                              className="flex items-center gap-1.5 rounded-md border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-neutral-200 hover:bg-white/10 cursor-pointer whitespace-nowrap"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              <span>Preview</span>
                            </button>
                            <a
                              href={getDownloadUrl(rec.id)}
                              download={rec.fileName}
                              className="flex items-center gap-1.5 rounded-md bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
                            >
                              <Download className="h-3 w-3" />
                              <span>MP4</span>
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onDelete(rec.id)}
                          aria-label={`Delete recording from @${rec.username}`}
                          className="flex h-7 w-7 items-center justify-center rounded-md text-neutral-400 hover:bg-white/8 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
