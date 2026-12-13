import {
  AlertCircle,
  ClipboardPaste,
  Download,
  Film,
  Loader2,
  Play,
  Radio,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent, type RefObject } from 'react';
import { getDownloadUrl, getVideoPreviewUrl } from '../lib/api.ts';
import { formatBytes, formatDuration } from '../lib/format.ts';
import type { RecordingMetadata, ResolvedLiveInfo } from '../types.ts';

interface RecorderConsoleProps {
  inputRef: RefObject<HTMLInputElement | null>;
  urlInput: string;
  onUrlInputChange: (value: string) => void;
  backendConnected: boolean | null;
  inspecting: boolean;
  starting: boolean;
  stoppingId: string | null;
  errorMsg: string | null;
  resolvedInfo: ResolvedLiveInfo | null;
  selectedQualityId: string;
  onSelectQualityId: (id: string) => void;
  activeRecording: RecordingMetadata | null;
  previewRecording: RecordingMetadata | null;
  onInspect: () => void;
  onStartRecording: () => void;
  onStopRecording: (id: string) => void;
  onDeleteRecording: (id: string) => void;
  onResetPreview: () => void;
}

const HERO_BROADCAST_IMG = `${import.meta.env.BASE_URL}src/assets/images/clean_broadcast_frame_1797171955951.jpg`;

export function RecorderConsole({
  inputRef,
  urlInput,
  onUrlInputChange,
  backendConnected,
  inspecting,
  starting,
  stoppingId,
  errorMsg,
  resolvedInfo,
  selectedQualityId,
  onSelectQualityId,
  activeRecording,
  previewRecording,
  onInspect,
  onStartRecording,
  onStopRecording,
  onDeleteRecording,
  onResetPreview,
}: RecorderConsoleProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const isBusy = inspecting || starting || Boolean(activeRecording);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || isBusy) return;
    onStartRecording();
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        onUrlInputChange(text.trim());
      }
    } catch {
      inputRef.current?.focus();
    }
  };

  const selectedTier =
    resolvedInfo?.qualities.find((q) => q.id === selectedQualityId) ??
    resolvedInfo?.highestQuality ??
    null;

  return (
    <div className="rounded-xl border border-white/10 bg-[#13151A]">
      {/* Top Input Strip */}
      <form
        onSubmit={handleSubmit}
        className="border-b border-white/10 p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <label htmlFor="tiktok-live-url" className="sr-only">
              TikTok LIVE Share Link or Username
            </label>
            <input
              ref={inputRef}
              id="tiktok-live-url"
              type="text"
              value={urlInput}
              onChange={(e) => onUrlInputChange(e.target.value)}
              disabled={Boolean(activeRecording)}
              placeholder="Paste TikTok LIVE share link (tiktok.com/@creator/live, vm.tiktok.com/...) or @username"
              className="h-12 w-full rounded-lg border border-white/12 bg-[#0B0C0F] pr-20 pl-4 text-sm text-white placeholder:text-neutral-500 transition-colors focus:border-rose-500 focus:outline-none disabled:opacity-60"
            />
            <div className="absolute inset-y-0 right-2 flex items-center gap-1">
              {urlInput && !activeRecording && (
                <button
                  type="button"
                  onClick={() => onUrlInputChange('')}
                  aria-label="Clear link"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-400 hover:bg-white/8 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              {!activeRecording && (
                <button
                  type="button"
                  onClick={handlePaste}
                  title="Paste from clipboard"
                  className="flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-neutral-300 hover:bg-white/8 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Paste</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onInspect}
              disabled={!urlInput.trim() || isBusy}
              className="flex h-12 items-center justify-center gap-2 rounded-lg border border-white/14 bg-white/[0.04] px-4 text-sm font-medium text-neutral-200 transition-colors hover:bg-white/[0.09] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
            >
              {inspecting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              <span>Inspect Stream</span>
            </button>

            <button
              type="submit"
              disabled={!urlInput.trim() || isBusy}
              className="flex h-12 items-center justify-center gap-2 rounded-lg bg-rose-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-rose-500 active:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
            >
              {starting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Radio className="h-4 w-4" />
              )}
              <span>{starting ? 'Connecting...' : 'Record Highest Quality'}</span>
            </button>
          </div>
        </div>

        {backendConnected === false && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
              Static preview mode detected — no recording server is attached to this origin yet.
            </span>
            <a
              href="#github"
              className="font-semibold text-white underline underline-offset-4 hover:text-amber-100 whitespace-nowrap"
            >
              Connect or run server from GitHub
            </a>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}
      </form>

      {/* Main Split Console: Monitor (Left) + Specs & Controls (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left Monitor Viewport */}
        <div className="lg:col-span-7 border-b border-white/10 lg:border-r lg:border-b-0 p-4 sm:p-5">
          <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-[#07080A]">
            {activeRecording ? (
              <div className="flex h-full w-full flex-col items-center justify-between p-6 text-center">
                <div className="flex w-full items-center justify-between text-xs text-neutral-400">
                  <span className="flex items-center gap-2 font-medium text-white">
                    {activeRecording.status === 'recording' ? (
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
                    ) : (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
                    )}
                    {activeRecording.status === 'connecting'
                      ? 'Connecting to broadcast feed'
                      : activeRecording.status === 'finalizing'
                        ? 'Finalizing FastStart MP4'
                        : 'Capturing live broadcast source'}
                  </span>
                  <span className="font-mono tabular-nums text-neutral-300">
                    @{activeRecording.username}
                  </span>
                </div>

                <div className="my-auto flex flex-col items-center">
                  <div className="font-mono text-4xl font-semibold tracking-tight text-white tabular-nums sm:text-5xl">
                    {formatDuration(activeRecording.elapsedSeconds)}
                  </div>
                  <div className="mt-3 flex items-center gap-3 text-xs text-neutral-400 font-mono tabular-nums">
                    <span>{formatBytes(activeRecording.fileSizeBytes)} captured</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeRecording.qualityLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeRecording.format.toUpperCase()} source</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onStopRecording(activeRecording.id)}
                  disabled={stoppingId === activeRecording.id || activeRecording.status === 'finalizing'}
                  className="flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-neutral-950 transition-colors hover:bg-neutral-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {stoppingId === activeRecording.id || activeRecording.status === 'finalizing' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Square className="h-4 w-4 fill-current" />
                  )}
                  <span>
                    {activeRecording.status === 'finalizing'
                      ? 'Remuxing MP4...'
                      : 'Stop & Preview Recording'}
                  </span>
                </button>
              </div>
            ) : previewRecording && previewRecording.status === 'ready' ? (
              <video
                key={previewRecording.id}
                src={getVideoPreviewUrl(previewRecording.id)}
                controls
                playsInline
                preload="metadata"
                className="h-full w-full bg-black object-contain"
              />
            ) : (
              <>
                {!heroImgFailed ? (
                  <img
                    src={HERO_BROADCAST_IMG}
                    alt="Clean studio broadcast frame with zero comments or interface overlays"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#161922] to-[#0B0C0F] p-6 text-center">
                    <Film className="mb-3 h-10 w-10 text-neutral-500" />
                    <p className="text-sm font-medium text-neutral-300">Clean Broadcast Source</p>
                  </div>
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                <div className="absolute right-0 bottom-0 left-0 flex flex-wrap items-end justify-between gap-3 p-4 sm:p-5">
                  <div>
                    <p className="text-xs font-medium text-neutral-300">
                      Direct Source Feed · H.264 / AAC MP4
                    </p>
                    <p className="mt-1 text-base font-semibold text-white">
                      {resolvedInfo && resolvedInfo.status !== 'offline'
                        ? `@${resolvedInfo.username} is live and ready to record`
                        : 'Ready for Premiere, CapCut, Final Cut, or archive'}
                    </p>
                  </div>
                  {resolvedInfo && resolvedInfo.status !== 'offline' && (
                    <button
                      type="button"
                      onClick={onStartRecording}
                      disabled={starting}
                      className="flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500 cursor-pointer whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Start Recording Now</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right Stream Specs & Controls Panel */}
        <div className="lg:col-span-5 flex flex-col justify-between p-4 sm:p-5">
          {previewRecording && previewRecording.status === 'ready' ? (
            <div className="flex h-full flex-col justify-between gap-5">
              <div>
                <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-emerald-400">
                      Capture Ready for Editing
                    </p>
                    <h2 className="mt-1 truncate text-lg font-semibold text-white">
                      @{previewRecording.username}
                    </h2>
                    <p className="truncate text-xs text-neutral-400">
                      {previewRecording.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onResetPreview}
                    className="rounded-md px-2.5 py-1.5 text-xs font-medium text-neutral-400 hover:bg-white/8 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                  >
                    New Capture
                  </button>
                </div>

                <dl className="mt-4 divide-y divide-white/8 text-sm">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-neutral-400">Duration</dt>
                    <dd className="font-mono tabular-nums text-white">
                      {formatDuration(previewRecording.durationSeconds ?? previewRecording.elapsedSeconds)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-neutral-400">Resolution</dt>
                    <dd className="font-mono tabular-nums text-white">
                      {previewRecording.resolution || 'Source'}
                      {previewRecording.fps ? ` · ${previewRecording.fps} fps` : ''}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-neutral-400">Codecs</dt>
                    <dd className="font-mono tabular-nums text-white">
                      {[previewRecording.videoCodec, previewRecording.audioCodec]
                        .filter(Boolean)
                        .join(' / ') || 'MP4 Copy'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-neutral-400">File Size</dt>
                    <dd className="font-mono tabular-nums text-white">
                      {formatBytes(previewRecording.fileSizeBytes)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <a
                  href={getDownloadUrl(previewRecording.id)}
                  download={previewRecording.fileName}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-500 whitespace-nowrap"
                >
                  <Download className="h-4 w-4" />
                  <span>Download MP4</span>
                </a>
                <button
                  type="button"
                  onClick={() => onDeleteRecording(previewRecording.id)}
                  aria-label="Delete recording"
                  className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3.5 text-xs font-medium text-neutral-300 transition-colors hover:border-rose-500/40 hover:text-rose-300 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ) : resolvedInfo ? (
            <div className="flex h-full flex-col justify-between gap-5">
              <div>
                <div className="flex items-center gap-3 border-b border-white/10 pb-3.5">
                  {resolvedInfo.avatarUrl && !avatarFailed ? (
                    <img
                      src={resolvedInfo.avatarUrl}
                      alt={resolvedInfo.nickname}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="h-10 w-10 rounded-full object-cover border border-white/15 shrink-0"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/5 text-sm font-semibold text-white shrink-0">
                      {resolvedInfo.username.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-white">
                      {resolvedInfo.nickname}
                    </h2>
                    <p className="truncate text-xs text-neutral-400">
                      @{resolvedInfo.username}
                      {resolvedInfo.viewerCount !== null
                        ? ` · ${resolvedInfo.viewerCount.toLocaleString()} watching`
                        : ''}
                    </p>
                  </div>
                </div>

                <p className="mt-3 text-sm text-neutral-300 line-clamp-2">
                  {resolvedInfo.title}
                </p>

                {resolvedInfo.status === 'offline' ? (
                  <p className="mt-4 text-sm text-amber-300">
                    {resolvedInfo.message || 'This creator is currently offline.'}
                  </p>
                ) : (
                  <div className="mt-4">
                    <label
                      htmlFor="quality-select"
                      className="block text-xs font-medium text-neutral-400"
                    >
                      Stream Quality (auto-selected highest)
                    </label>
                    <select
                      id="quality-select"
                      value={selectedTier?.id ?? ''}
                      onChange={(e) => onSelectQualityId(e.target.value)}
                      disabled={Boolean(activeRecording)}
                      className="mt-1.5 h-10 w-full rounded-lg border border-white/12 bg-[#0B0C0F] px-3 text-sm text-white focus:border-rose-500 focus:outline-none"
                    >
                      {resolvedInfo.qualities.map((tier, idx) => (
                        <option key={tier.id} value={tier.id}>
                          {idx === 0 ? `Highest — ${tier.label}` : tier.label} ({tier.resolution}
                          {tier.bitrateKbps ? ` · ${tier.bitrateKbps} kbps` : ''} · {tier.format.toUpperCase()})
                        </option>
                      ))}
                    </select>

                    {selectedTier && (
                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-400 font-mono tabular-nums">
                        <span>{selectedTier.resolution}</span>
                        {selectedTier.fps && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{selectedTier.fps} fps</span>
                          </>
                        )}
                        {selectedTier.bitrateKbps && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{selectedTier.bitrateKbps} kbps</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{selectedTier.format.toUpperCase()} source</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {resolvedInfo.status !== 'offline' && !activeRecording && (
                <button
                  type="button"
                  onClick={onStartRecording}
                  disabled={starting}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {starting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Radio className="h-4 w-4" />
                  )}
                  <span>Record Highest Quality</span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Broadcast Capture Workflow
                </h2>
                <ol className="mt-4 space-y-3.5 text-sm text-neutral-300">
                  <li className="flex gap-3">
                    <span className="font-mono text-xs font-semibold text-neutral-500 pt-0.5">
                      01.
                    </span>
                    <span>
                      Copy the share link from a TikTok LIVE and drop it into the recorder.
                    </span>
                  </li>
                  <li className="flex gap-3">
                    <span className="font-mono text-xs font-semibold text-neutral-500 pt-0.5">
                      02.
                    </span>
                    <span>
                      Records the highest stream quality available from that moment.
                    </span>
                  </li>
                  <li className="flex gap-3">
                    <span className="font-mono text-xs font-semibold text-neutral-500 pt-0.5">
                      03.
                    </span>
                    <span>
                      Stop when you are ready, preview the result, and download it for editing.
                    </span>
                  </li>
                </ol>
              </div>

              <div className="border-t border-white/10 pt-3.5 text-xs text-neutral-400">
                Supports <span className="font-mono text-neutral-300">tiktok.com/@user/live</span>,{' '}
                <span className="font-mono text-neutral-300">vm.tiktok.com</span> short links,{' '}
                <span className="font-mono text-neutral-300">@username</span>, and direct{' '}
                <span className="font-mono text-neutral-300">.m3u8 / .flv</span> feeds.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
