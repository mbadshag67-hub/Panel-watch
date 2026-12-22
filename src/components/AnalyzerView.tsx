import {useState, type FormEvent} from 'react';
import {AlertTriangle, Save, ScanSearch} from 'lucide-react';
import {api} from '../api';
import type {AnalysisOutput} from '../types';

interface AnalyzerViewProps {
  onSaveDetection: (payload: {
    text: string;
    attachments: string[];
    sourceTitle: string;
    sourceIdentifier: string;
  }) => Promise<void>;
}

const SAMPLE_POST = `FF Headshot Panel OB48 v2.4 Updated
100% safe anti-ban claim — working today
Download: https://bit.ly/example-redirect-only
Warning: test only, never install unknown APKs`;

export function AnalyzerView({onSaveDetection}: AnalyzerViewProps) {
  const [text, setText] = useState('');
  const [attachmentsText, setAttachmentsText] = useState('');
  const [sourceTitle, setSourceTitle] = useState('Manual Analyzer Test');
  const [sourceIdentifier, setSourceIdentifier] = useState('@manual_test');
  const [result, setResult] = useState<{
    analysis: AnalysisOutput;
    isDuplicate: boolean;
    duplicateOfId: number | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{kind: 'ok' | 'err'; text: string} | null>(null);

  function parseAttachments(): string[] {
    return attachmentsText
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async function handleAnalyze(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.testAnalyzer(text, parseAttachments());
      setResult(res);
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to analyze message.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSave() {
    setNotice(null);
    setSaving(true);
    try {
      await onSaveDetection({
        text,
        attachments: parseAttachments(),
        sourceTitle,
        sourceIdentifier,
      });
      setNotice({
        kind: 'ok',
        text: 'Saved to SQLite detections as a manual analyzer test entry.',
      });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to save entry.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-lg font-semibold text-[#F1F5F9]">Post detection & safety analyzer</h2>
        <p className="mt-1 text-sm text-[#94A3B8] leading-relaxed">
          Inspect any Telegram post text and optional attachment filenames using the exact same rules running in the background worker. External files and links are never downloaded or opened.
        </p>
      </div>

      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            notice.kind === 'ok'
              ? 'border-[#16A34A]/40 bg-[#16A34A]/10 text-[#86EFAC]'
              : 'border-[#DC2626]/40 bg-[#DC2626]/10 text-[#FCA5A5]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <form
        onSubmit={handleAnalyze}
        className="rounded-xl border border-[#1E293B] bg-[#111822] p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="an-text" className="text-xs font-medium text-[#CBD5E1]">
            Telegram message text
          </label>
          <button
            type="button"
            onClick={() => {
              setText(SAMPLE_POST);
              setAttachmentsText('ff_panel_v2.4.apk');
            }}
            className="text-xs text-[#38BDF8] hover:text-[#7DD3FC] transition-colors"
          >
            Load sample test text
          </button>
        </div>

        <textarea
          id="an-text"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste a Telegram channel post or message to inspect..."
          className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm font-mono text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-1">
            <label htmlFor="an-files" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Attachment names (optional)
            </label>
            <input
              id="an-files"
              type="text"
              value={attachmentsText}
              onChange={(e) => setAttachmentsText(e.target.value)}
              placeholder="e.g. mod_v3.apk, patch.zip"
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2 text-sm font-mono text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="an-title" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Source label
            </label>
            <input
              id="an-title"
              type="text"
              value={sourceTitle}
              onChange={(e) => setSourceTitle(e.target.value)}
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="an-id" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Source identifier
            </label>
            <input
              id="an-id"
              type="text"
              value={sourceIdentifier}
              onChange={(e) => setSourceIdentifier(e.target.value)}
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2 text-sm font-mono text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <button
            type="submit"
            disabled={busy || (!text.trim() && !attachmentsText.trim())}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors"
          >
            <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
            {busy ? 'Analyzing...' : 'Analyze post'}
          </button>
        </div>
      </form>

      {result && (
        <section className="rounded-xl border border-[#1E293B] bg-[#111822] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E293B] pb-4">
            <div>
              <h3 className="text-base font-semibold text-[#F1F5F9]">
                {result.analysis.isRelevant
                  ? result.analysis.panelName
                  : 'No Free Fire panel indicators detected'}
              </h3>
              <p className="mt-0.5 text-xs text-[#94A3B8] font-mono tabular-nums">
                {result.analysis.isRelevant
                  ? `${result.analysis.version} · hash ${result.analysis.contentHash} · ${
                      result.isDuplicate
                        ? `duplicate of #${result.duplicateOfId}`
                        : 'unique entry'
                    }`
                  : 'Message would be ignored during automated night monitoring.'}
              </p>
            </div>

            {result.analysis.isRelevant && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1A2433] transition-colors whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {saving ? 'Saving...' : 'Save to detections'}
              </button>
            )}
          </div>

          {result.analysis.isRelevant && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#94A3B8]">Status claim & evidence tier</p>
                <p className="text-[#F1F5F9] capitalize">
                  {result.analysis.statusClaim.replace(/_/g, ' ')} —{' '}
                  <span className="text-[#94A3B8]">
                    {result.analysis.evidenceTier.replace(/_/g, ' ')}
                  </span>
                </p>
                <p className="text-xs text-[#64748B]">
                  Automated analysis never marks a panel as verified working from post text alone.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[#94A3B8]">Safety & scam warnings</p>
                {result.analysis.riskReasons.length === 0 &&
                result.analysis.blockedFiles.length === 0 ? (
                  <p className="text-[#CBD5E1] text-xs">No suspicious claims or blocked files found.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {result.analysis.riskReasons.map((reason, idx) => (
                      <li key={idx} className="flex items-start gap-1.5 text-[#FCA5A5]">
                        <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                        <span>{reason}</span>
                      </li>
                    ))}
                    {result.analysis.blockedFiles.map((file, idx) => (
                      <li key={`f-${idx}`} className="text-[#FBBF24]">
                        {file}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
