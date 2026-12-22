import {useEffect, useState} from 'react';
import {Copy, Download} from 'lucide-react';
import {api} from '../api';

export function PythonWorkerView() {
  const [files, setFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>('README.md');
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .listPythonFiles()
      .then((res) => {
        if (!active) return;
        setFiles(res.files);
        if (res.files.includes('README.md')) {
          setSelectedFile('README.md');
        } else if (res.files[0]) {
          setSelectedFile(res.files[0]);
        }
      })
      .catch(() => {
        if (active) setFiles([]);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedFile) return;
    let active = true;
    setLoading(true);
    api
      .getPythonFile(selectedFile)
      .then((res) => {
        if (active) setContent(res.content);
      })
      .catch(() => {
        if (active) setContent('Unable to load file preview.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedFile]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-3xl space-y-2">
          <h2 className="text-lg font-semibold text-[#F1F5F9]">
            24/7 Python cloud worker & step-by-step setup
          </h2>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            For continuous overnight monitoring that stays online even when your mobile phone is switched off or your browser is closed, deploy the included Python worker (<span className="font-mono text-[#E2E8F0]">python_bot/</span>) using Telethon, SQLite, APScheduler, and FastAPI on a persistent host such as Render, Railway, Docker VPS, or Linux systemd.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/api/python-files/archive/download"
            download="panelwatch-python-worker.zip"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Python worker (.zip)
          </a>
          <a
            href="/api/export/project-zip"
            download="panelwatch-project.zip"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#111822] px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1A2433] hover:text-white transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Full project (.zip)
          </a>
        </div>
      </div>

      {/* Step-by-step guide */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-b border-[#1E293B] py-6">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[#F1F5F9]">1. Create Telegram credentials</h3>
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            Use <span className="font-mono text-[#CBD5E1]">@BotFather</span> for your morning report Bot Token and <span className="font-mono text-[#CBD5E1]">@userinfobot</span> for your Chat ID. To read groups you already joined without adding a bot, create <span className="font-mono text-[#CBD5E1]">api_id</span> and <span className="font-mono text-[#CBD5E1]">api_hash</span> at <span className="font-mono text-[#CBD5E1]">my.telegram.org</span>.
          </p>
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[#F1F5F9]">2. Generate authorized session</h3>
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            Run <span className="font-mono text-[#CBD5E1]">python generate_session.py</span> once on your computer to produce <span className="font-mono text-[#CBD5E1]">TELEGRAM_STRING_SESSION</span>. Store it only in server secrets — never share it or commit it to Git.
          </p>
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[#F1F5F9]">3. Deploy continuously</h3>
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            Use <span className="font-mono text-[#CBD5E1]">render.yaml</span> (persistent disk at <span className="font-mono text-[#CBD5E1]">/app/data</span>), <span className="font-mono text-[#CBD5E1]">docker compose up -d --build</span> (<span className="font-mono text-[#CBD5E1]">restart: unless-stopped</span>), or <span className="font-mono text-[#CBD5E1]">panelwatch.service</span> with <span className="font-mono text-[#CBD5E1]">Restart=always</span>.
          </p>
        </div>
      </section>

      {/* File browser */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-3 rounded-xl border border-[#1E293B] bg-[#111822] divide-y divide-[#1E293B] overflow-hidden">
          {files.map((file) => {
            const active = file === selectedFile;
            return (
              <button
                key={file}
                type="button"
                onClick={() => setSelectedFile(file)}
                className={`w-full text-left px-4 py-2.5 text-xs font-mono transition-colors truncate ${
                  active
                    ? 'bg-[#162233] text-[#F1F5F9] font-medium'
                    : 'text-[#94A3B8] hover:bg-[#16202E]/60 hover:text-[#F1F5F9]'
                }`}
              >
                {file}
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-9 rounded-xl border border-[#1E293B] bg-[#111822] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#1E293B]">
            <span className="font-mono text-xs font-medium text-[#E2E8F0]">
              python_bot/{selectedFile}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] px-3 py-1.5 text-xs text-[#CBD5E1] hover:bg-[#1A2433] transition-colors"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {copied ? 'Copied' : 'Copy'}
              </button>
              <a
                href={`/api/python-files/${encodeURIComponent(selectedFile)}/download`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download
              </a>
            </div>
          </div>
          <pre className="p-4 text-xs font-mono leading-relaxed text-[#CBD5E1] bg-[#0B1017] overflow-x-auto max-h-[560px] overflow-y-auto">
            {loading ? 'Loading file...' : content}
          </pre>
        </div>
      </section>
    </div>
  );
}
