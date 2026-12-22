import {useState, type FormEvent} from 'react';
import {Lock, X} from 'lucide-react';
import type {AuthMode} from '../types';
import {api, ApiError} from '../api';

interface PasscodeModalProps {
  mode: AuthMode;
  onClose: () => void;
  onAuthenticated: (token: string, nextMode: AuthMode) => void;
}

export function PasscodeModal({mode, onClose, onAuthenticated}: PasscodeModalProps) {
  const isSetup = mode === 'unclaimed';
  const [passcode, setPasscode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (passcode.trim().length < (isSetup ? 6 : 1)) {
      setError(isSetup ? 'Use at least 6 characters.' : 'Enter your passcode.');
      return;
    }
    if (isSetup && passcode !== confirm) {
      setError('Passcodes do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = isSetup
        ? await api.setupPasscode(passcode.trim())
        : await api.login(passcode.trim());
      onAuthenticated(res.token, res.mode);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to authenticate.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="passcode-dialog-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#1E293B] bg-[#111822] p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <h2 id="passcode-dialog-title" className="text-lg font-semibold text-[#F1F5F9]">
              {isSetup ? 'Create dashboard passcode' : 'Unlock dashboard settings'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close passcode dialog"
            className="rounded-md p-1.5 text-[#94A3B8] hover:bg-[#1A2433] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-sm text-[#94A3B8] leading-relaxed">
          {isSetup
            ? 'Protect Telegram bot tokens, authorized sources, and schedule controls. Your session stays in memory only.'
            : 'Enter your dashboard passcode to modify credentials, sources, or schedule settings.'}
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="pw-passcode" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Passcode
            </label>
            <input
              id="pw-passcode"
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              autoFocus
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              placeholder={isSetup ? 'Minimum 6 characters' : 'Enter passcode'}
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/30"
            />
          </div>

          {isSetup && (
            <div>
              <label htmlFor="pw-confirm" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Confirm passcode
              </label>
              <input
                id="pw-confirm"
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                placeholder="Re-enter passcode"
                className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/30"
              />
            </div>
          )}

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
              disabled={submitting}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {submitting ? 'Saving...' : isSetup ? 'Save passcode' : 'Unlock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
