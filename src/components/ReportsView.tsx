import {useState} from 'react';
import {Copy, FileText, Send} from 'lucide-react';
import type {DashboardSnapshot} from '../types';

interface ReportsViewProps {
  data: DashboardSnapshot;
  onGenerateReport: (sendToTelegram: boolean) => Promise<void>;
}

export function ReportsView({data, onGenerateReport}: ReportsViewProps) {
  const [selectedId, setSelectedId] = useState<number | null>(data.reports[0]?.id ?? null);
  const [busy, setBusy] = useState<'save' | 'send' | null>(null);
  const [notice, setNotice] = useState<{kind: 'ok' | 'err'; text: string} | null>(null);
  const [copied, setCopied] = useState(false);

  const activeReport =
    data.reports.find((r) => r.id === selectedId) ?? data.reports[0] ?? null;

  async function handleRun(send: boolean) {
    setNotice(null);
    setBusy(send ? 'send' : 'save');
    try {
      await onGenerateReport(send);
      setNotice({
        kind: 'ok',
        text: send
          ? 'Morning report generated. Check delivery status in the list below.'
          : 'Morning report snapshot saved to SQLite history.',
      });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to generate report.',
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleCopy() {
    if (!activeReport) return;
    try {
      await navigator.clipboard.writeText(activeReport.bodyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#F1F5F9]">Morning reports</h2>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Scheduled daily delivery at <span className="font-mono tabular-nums text-[#E2E8F0]">{data.schedule.morningReportTime}</span> ({data.schedule.timezone}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleRun(false)}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1A2433] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            {busy === 'save' ? 'Generating...' : 'Generate preview'}
          </button>
          <button
            type="button"
            onClick={() => handleRun(true)}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {busy === 'send' ? 'Sending...' : 'Send to Telegram now'}
          </button>
        </div>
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

      {data.reports.length === 0 ? (
        <div className="rounded-xl border border-[#1E293B] bg-[#111822] px-6 py-12 text-center">
          <p className="text-sm font-medium text-[#F1F5F9]">No morning reports generated yet</p>
          <p className="mt-1.5 text-xs text-[#94A3B8] max-w-md mx-auto">
            Reports compile new panel names, versions, source channels, post links, publication times, reported working claims, patched/expired alerts, scam warnings, and duplicates.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 rounded-xl border border-[#1E293B] bg-[#111822] divide-y divide-[#1E293B] overflow-hidden">
            {data.reports.map((report) => {
              const selected = activeReport?.id === report.id;
              return (
                <button
                  key={report.id}
                  type="button"
                  onClick={() => setSelectedId(report.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    selected ? 'bg-[#162233]' : 'hover:bg-[#16202E]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-medium text-[#F1F5F9] tabular-nums">
                      {report.reportDate}
                    </span>
                    <span
                      className={`text-xs ${
                        report.sentToTelegram ? 'text-[#4ADE80]' : 'text-[#94A3B8]'
                      }`}
                    >
                      {report.sentToTelegram ? 'Sent' : 'Saved locally'}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#94A3B8] tabular-nums">
                    {report.totalDetections} detected · {report.newPanels} new · {report.suspiciousCount} warnings
                  </div>
                  {report.deliveryError && (
                    <div className="mt-1 text-xs text-[#FCA5A5] truncate">
                      {report.deliveryError}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {activeReport && (
            <div className="lg:col-span-8 rounded-xl border border-[#1E293B] bg-[#111822] p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1E293B] pb-4">
                <div>
                  <h3 className="text-base font-semibold text-[#F1F5F9]">
                    Report — {activeReport.reportDate}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#94A3B8] tabular-nums">
                    {activeReport.windowLabel} · {activeReport.duplicatesCount} duplicates · {activeReport.patchedOrExpiredCount} patched/expired
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:bg-[#1A2433] transition-colors"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {copied ? 'Copied' : 'Copy text'}
                </button>
              </div>
              <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#CBD5E1] bg-[#0B1017] rounded-lg border border-[#1E293B] p-4 max-h-[520px] overflow-y-auto">
                {activeReport.bodyText}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
