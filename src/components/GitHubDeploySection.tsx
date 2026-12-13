import { Check, Copy, Server, Terminal } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { getStoredBackendUrl, setStoredBackendUrl } from '../lib/api.ts';

interface GitHubDeploySectionProps {
  backendConnected: boolean | null;
  onBackendUrlUpdated: () => void;
}

const RUN_COMMANDS = `git clone https://github.com/your-username/tokcapture.git
cd tokcapture
npm install
npm run build && npm start`;

const DOCKER_COMMANDS = `docker build -t tokcapture .
docker run -p 3000:3000 -v $(pwd)/recordings:/app/recordings tokcapture`;

export function GitHubDeploySection({
  backendConnected,
  onBackendUrlUpdated,
}: GitHubDeploySectionProps) {
  const [copiedKey, setCopiedKey] = useState<'node' | 'docker' | null>(null);
  const [endpointInput, setEndpointInput] = useState(() => getStoredBackendUrl());
  const [endpointMsg, setEndpointMsg] = useState<string | null>(null);
  const [endpointErr, setEndpointErr] = useState<string | null>(null);

  const handleCopy = async (key: 'node' | 'docker', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveEndpoint = (e: FormEvent) => {
    e.preventDefault();
    setEndpointErr(null);
    setEndpointMsg(null);
    try {
      const saved = setStoredBackendUrl(endpointInput);
      setEndpointInput(saved);
      setEndpointMsg(saved ? `Connected endpoint set to ${saved}` : 'Reset to same-origin server.');
      onBackendUrlUpdated();
    } catch (err) {
      setEndpointErr(err instanceof Error ? err.message : 'Invalid server URL.');
    }
  };

  return (
    <section id="github" className="border-t border-white/10 bg-[#0E1014]">
      <div className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              Run directly from GitHub
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-neutral-400">
              TokCapture ships as a self-contained Node.js and FFmpeg web application. Clone the repository to run locally on your own IP (recommended for reliable TikTok LIVE access), launch in GitHub Codespaces, or deploy with Docker.
            </p>

            <div className="mt-6 border-t border-white/10 pt-5">
              <form onSubmit={handleSaveEndpoint} className="space-y-2.5">
                <label
                  htmlFor="backend-endpoint"
                  className="flex items-center gap-2 text-xs font-medium text-neutral-300"
                >
                  <Server className="h-3.5 w-3.5 text-neutral-400" />
                  <span>Custom Recorder Server URL (optional for GitHub Pages)</span>
                </label>
                <div className="flex gap-2">
                  <input
                    id="backend-endpoint"
                    type="url"
                    value={endpointInput}
                    onChange={(e) => setEndpointInput(e.target.value)}
                    placeholder="http://localhost:3000"
                    className="h-10 flex-1 rounded-lg border border-white/12 bg-[#0B0C0F] px-3 font-mono text-xs text-white placeholder:text-neutral-600 focus:border-rose-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-10 rounded-lg border border-white/14 bg-white/[0.05] px-3.5 text-xs font-medium text-white hover:bg-white/10 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Apply
                  </button>
                </div>
                <p className="text-xs text-neutral-500">
                  Server status:{' '}
                  <span
                    className={
                      backendConnected ? 'text-emerald-400 font-medium' : 'text-amber-300 font-medium'
                    }
                  >
                    {backendConnected === null
                      ? 'Checking...'
                      : backendConnected
                        ? 'Connected and ready'
                        : 'No recorder backend reachable'}
                  </span>
                </p>
                {endpointMsg && <p className="text-xs text-emerald-400">{endpointMsg}</p>}
                {endpointErr && <p className="text-xs text-rose-400">{endpointErr}</p>}
              </form>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-lg border border-white/10 bg-[#0B0C0F]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                <span className="flex items-center gap-2 text-xs font-medium text-neutral-300">
                  <Terminal className="h-3.5 w-3.5 text-neutral-400" />
                  Node.js 22+ &amp; FFmpeg
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('node', RUN_COMMANDS)}
                  className="flex items-center gap-1.5 rounded px-2 py-1 text-xs text-neutral-400 hover:bg-white/8 hover:text-white cursor-pointer"
                >
                  {copiedKey === 'node' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-neutral-200">
                <code>{RUN_COMMANDS}</code>
              </pre>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#0B0C0F]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                <span className="flex items-center gap-2 text-xs font-medium text-neutral-300">
                  <Terminal className="h-3.5 w-3.5 text-neutral-400" />
                  Docker Container (includes FFmpeg)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('docker', DOCKER_COMMANDS)}
                  className="flex items-center gap-1.5 rounded px-2 py-1 text-xs text-neutral-400 hover:bg-white/8 hover:text-white cursor-pointer"
                >
                  {copiedKey === 'docker' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-neutral-200">
                <code>{DOCKER_COMMANDS}</code>
              </pre>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
