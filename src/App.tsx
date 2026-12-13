import { Check, Film } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CaptureHistory } from './components/CaptureHistory.tsx';
import { GitHubDeploySection } from './components/GitHubDeploySection.tsx';
import { RecorderConsole } from './components/RecorderConsole.tsx';
import { TopBar } from './components/TopBar.tsx';
import {
  deleteRecording,
  fetchHealth,
  fetchRecordings,
  inspectLiveUrl,
  startRecording,
  stopRecording,
} from './lib/api.ts';
import type { RecordingMetadata, ResolvedLiveInfo } from './types.ts';

const EDITING_SUITE_IMG = `${import.meta.env.BASE_URL}src/assets/images/editing_timeline_suite_1797171956743.jpg`;

export default function App() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [backendConnected, setBackendConnected] = useState<boolean | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [resolvedInfo, setResolvedInfo] = useState<ResolvedLiveInfo | null>(null);
  const [selectedQualityId, setSelectedQualityId] = useState<string>('');
  const [recordings, setRecordings] = useState<RecordingMetadata[]>([]);
  const [selectedPreviewId, setSelectedPreviewId] = useState<string | null>(null);
  const [suiteImgFailed, setSuiteImgFailed] = useState(false);

  const activeRecording =
    recordings.find(
      (r) => r.status === 'connecting' || r.status === 'recording' || r.status === 'finalizing'
    ) ?? null;

  const previewRecording =
    recordings.find((r) => r.id === selectedPreviewId && r.status === 'ready') ?? null;

  const loadBackendState = useCallback(async () => {
    try {
      const health = await fetchHealth();
      setBackendConnected(health.ok);
      const list = await fetchRecordings();
      setRecordings(list);
    } catch {
      setBackendConnected(false);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadBackendState();
  }, [loadBackendState]);

  // Poll live recording stats every 1s while a capture is active
  useEffect(() => {
    if (!activeRecording) return;
    const timer = setInterval(async () => {
      try {
        const list = await fetchRecordings();
        setRecordings(list);
        const updated = list.find((r) => r.id === activeRecording.id);
        if (updated && updated.status === 'ready') {
          setSelectedPreviewId(updated.id);
        } else if (updated && updated.status === 'error' && updated.errorMessage) {
          setErrorMsg(updated.errorMessage);
        }
      } catch {
        // ignore transient poll errors
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [activeRecording]);

  const handleFocusRecorder = () => {
    const el = document.getElementById('recorder');
    el?.scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => inputRef.current?.focus(), 200);
  };

  const handleInspect = async () => {
    if (!urlInput.trim()) return;
    setErrorMsg(null);
    setInspecting(true);
    setSelectedPreviewId(null);
    try {
      const info = await inspectLiveUrl(urlInput);
      setResolvedInfo(info);
      setSelectedQualityId(info.highestQuality?.id ?? '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to inspect TikTok LIVE stream.');
    } finally {
      setInspecting(false);
    }
  };

  const handleStartRecording = async () => {
    if (!urlInput.trim()) return;
    setErrorMsg(null);
    setStarting(true);
    setSelectedPreviewId(null);
    try {
      const { recording, resolved } = await startRecording(urlInput, selectedQualityId || undefined);
      setResolvedInfo(resolved);
      setSelectedQualityId(resolved.highestQuality?.id ?? '');
      setRecordings((prev) => [recording, ...prev.filter((item) => item.id !== recording.id)]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to start broadcast capture.');
    } finally {
      setStarting(false);
    }
  };

  const handleStopRecording = async (id: string) => {
    setErrorMsg(null);
    setStoppingId(id);
    try {
      const finished = await stopRecording(id);
      setRecordings((prev) => prev.map((r) => (r.id === finished.id ? finished : r)));
      if (finished.status === 'ready') {
        setSelectedPreviewId(finished.id);
      } else if (finished.errorMessage) {
        setErrorMsg(finished.errorMessage);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to finalize recording.');
    } finally {
      setStoppingId(null);
    }
  };

  const handleDeleteRecording = async (id: string) => {
    setErrorMsg(null);
    try {
      await deleteRecording(id);
      setRecordings((prev) => prev.filter((r) => r.id !== id));
      if (selectedPreviewId === id) {
        setSelectedPreviewId(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete recording.');
    }
  };

  const handleSelectPreview = (rec: RecordingMetadata) => {
    setSelectedPreviewId(rec.id);
    setErrorMsg(null);
    document.getElementById('recorder')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#0B0C0F] text-[#F4F5F7]">
      <TopBar onFocusRecorder={handleFocusRecorder} />

      <main>
        {/* Hero & Primary Recorder Console */}
        <section id="recorder" className="mx-auto max-w-6xl px-6 pt-12 pb-16 sm:pt-16">
          <div className="max-w-3xl">
            <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] font-bold leading-[1.08] tracking-tight text-white [text-wrap:balance]">
              The stream itself. Not a screen recording.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-neutral-300">
              TokCapture records the broadcast source, so your file stays clean and ready for Premiere, CapCut, Final Cut, or your archive.
            </p>
            <p className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-neutral-400">
              <span>No comments burned into the video</span>
              <span aria-hidden="true">·</span>
              <span>No notification banners</span>
              <span aria-hidden="true">·</span>
              <span>No browser or phone interface</span>
            </p>
          </div>

          <div className="mt-8">
            <RecorderConsole
              inputRef={inputRef}
              urlInput={urlInput}
              onUrlInputChange={setUrlInput}
              backendConnected={backendConnected}
              inspecting={inspecting}
              starting={starting}
              stoppingId={stoppingId}
              errorMsg={errorMsg}
              resolvedInfo={resolvedInfo}
              selectedQualityId={selectedQualityId}
              onSelectQualityId={setSelectedQualityId}
              activeRecording={activeRecording}
              previewRecording={previewRecording}
              onInspect={handleInspect}
              onStartRecording={handleStartRecording}
              onStopRecording={handleStopRecording}
              onDeleteRecording={handleDeleteRecording}
              onResetPreview={() => setSelectedPreviewId(null)}
            />
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="border-t border-white/10">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              Three steps from live broadcast to clean MP4
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-3">
              <div className="border-t border-white/12 pt-5">
                <p className="font-mono text-xs font-semibold text-neutral-500">01.</p>
                <h3 className="mt-2 text-lg font-semibold text-white">
                  Drop the TikTok LIVE link
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-400">
                  Copy the share link from any TikTok LIVE broadcast or enter an @username. TokCapture resolves the underlying stream manifest directly.
                </p>
              </div>
              <div className="border-t border-white/12 pt-5">
                <p className="font-mono text-xs font-semibold text-neutral-500">02.</p>
                <h3 className="mt-2 text-lg font-semibold text-white">
                  Record highest available quality
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-400">
                  Selects the top origin or UHD stream tier automatically and copies video and audio packets bit-for-bit with zero re-encoding loss.
                </p>
              </div>
              <div className="border-t border-white/12 pt-5">
                <p className="font-mono text-xs font-semibold text-neutral-500">03.</p>
                <h3 className="mt-2 text-lg font-semibold text-white">
                  Stop, preview, and download
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-400">
                  End capture whenever you are ready. Scrub the clean MP4 in the browser monitor and export immediately for your editing timeline.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Source Quality & Post-Production */}
        <section id="source-quality" className="border-t border-white/10">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
              <div className="flex flex-col justify-between lg:col-span-5">
                <div>
                  <h2 className="text-2xl font-semibold tracking-tight text-white [text-wrap:balance]">
                    Built for Premiere, CapCut, and Final Cut timelines
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-neutral-400">
                    Screen recorders capture phone bezels, floating comments, and notification banners while introducing variable-frame-rate drift. TokCapture pulls the clean broadcast feed and remuxes a FastStart MP4 container.
                  </p>
                </div>

                <ul className="mt-8 divide-y divide-white/8 border-t border-b border-white/10 text-sm text-neutral-200">
                  <li className="flex items-center gap-3 py-3">
                    <Check className="h-4 w-4 shrink-0 text-rose-400" />
                    <span>Original H.264 / AAC broadcast packets preserved without re-encoding</span>
                  </li>
                  <li className="flex items-center gap-3 py-3">
                    <Check className="h-4 w-4 shrink-0 text-rose-400" />
                    <span>Zero burned-in chat comments, hearts, or gift banners</span>
                  </li>
                  <li className="flex items-center gap-3 py-3">
                    <Check className="h-4 w-4 shrink-0 text-rose-400" />
                    <span>FastStart MP4 metadata atom for instant NLE timeline scrubbing</span>
                  </li>
                  <li className="flex items-center gap-3 py-3">
                    <Check className="h-4 w-4 shrink-0 text-rose-400" />
                    <span>Crash-safe MPEG-TS capture finalized cleanly on stop</span>
                  </li>
                </ul>
              </div>

              <div className="lg:col-span-7">
                <div className="h-full min-h-[280px] overflow-hidden rounded-xl border border-white/10 bg-[#13151A]">
                  {!suiteImgFailed ? (
                    <img
                      src={EDITING_SUITE_IMG}
                      alt="Post-production video editing workstation showing a clean timeline and waveform"
                      referrerPolicy="no-referrer"
                      onError={() => setSuiteImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full min-h-[280px] flex-col items-center justify-center p-8 text-center">
                      <Film className="mb-3 h-10 w-10 text-neutral-500" />
                      <p className="text-sm font-medium text-neutral-300">
                        NLE-Ready FastStart MP4 Output
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Session Captures Archive */}
        <CaptureHistory
          recordings={recordings}
          loading={loadingHistory}
          selectedPreviewId={selectedPreviewId}
          onSelectPreview={handleSelectPreview}
          onDelete={handleDeleteRecording}
        />

        {/* GitHub & Self-Host Guide */}
        <GitHubDeploySection
          backendConnected={backendConnected}
          onBackendUrlUpdated={() => void loadBackendState()}
        />
      </main>

      <footer className="border-t border-white/10 bg-[#0B0C0F]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 py-8 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <span className="font-display text-sm font-bold text-white">TokCapture</span>
            <span className="text-xs text-neutral-500">
              Direct broadcast source capture for post-production workflows.
            </span>
          </div>
          <div className="flex items-center gap-5 text-xs text-neutral-400">
            <a href="#recorder" className="hover:text-white transition-colors">
              Recorder
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <a href="#archive" className="hover:text-white transition-colors">
              Captures
            </a>
            <a href="#github" className="hover:text-white transition-colors">
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
