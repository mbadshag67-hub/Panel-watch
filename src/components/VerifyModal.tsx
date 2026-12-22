import {useState, type FormEvent} from 'react';
import {ShieldCheck, X} from 'lucide-react';
import type {EvidenceTier, PanelDetection, StatusClaim} from '../types';

interface VerifyModalProps {
  detection: PanelDetection;
  onClose: () => void;
  onSave: (
    id: number,
    statusClaim: StatusClaim,
    evidenceTier: EvidenceTier,
    note: string
  ) => Promise<void>;
}

export function VerifyModal({detection, onClose, onSave}: VerifyModalProps) {
  const [statusClaim, setStatusClaim] = useState<StatusClaim>(detection.statusClaim);
  const [evidenceTier, setEvidenceTier] = useState<EvidenceTier>(detection.evidenceTier);
  const [note, setNote] = useState(detection.verificationNote);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (evidenceTier === 'manually_verified' && note.trim().length < 5) {
      setError('Add a short evidence note before marking this entry as manually verified.');
      return;
    }
    setSaving(true);
    try {
      await onSave(detection.id, statusClaim, evidenceTier, note.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save verification.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-dialog-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#1E293B] bg-[#111822] p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <h2 id="verify-dialog-title" className="text-lg font-semibold text-[#F1F5F9]">
              Review evidence status
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review dialog"
            className="rounded-md p-1.5 text-[#94A3B8] hover:bg-[#1A2433] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs text-[#94A3B8]">
          {detection.panelName} · {detection.version} · {detection.sourceTitle}
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="v-status" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Status claim
              </label>
              <select
                id="v-status"
                value={statusClaim}
                onChange={(e) => setStatusClaim(e.target.value as StatusClaim)}
                className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
              >
                <option value="unverified">Unverified</option>
                <option value="reported_working">Reported working</option>
                <option value="patched">Patched / detected</option>
                <option value="expired">Expired / outdated</option>
              </select>
            </div>
            <div>
              <label htmlFor="v-tier" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Evidence source
              </label>
              <select
                id="v-tier"
                value={evidenceTier}
                onChange={(e) => setEvidenceTier(e.target.value as EvidenceTier)}
                className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
              >
                <option value="user_reported_claim">User-reported claim</option>
                <option value="automated_heuristic">Automated heuristic</option>
                <option value="manually_verified">Manually verified</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="v-note" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Evidence note {evidenceTier === 'manually_verified' ? '(required)' : '(optional)'}
            </label>
            <textarea
              id="v-note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Document the reliable evidence supporting this status (do not install unknown APKs)."
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>

          {error && <p className="text-xs text-[#F87171]">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#1E293B] px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1A2433] transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {saving ? 'Saving...' : 'Save review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
