import {useState} from 'react';
import {Download, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({compact = false}: PWAInstallButtonProps) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  async function handleClick() {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#111822] px-3 py-2 text-xs font-medium text-[#E2E8F0] hover:bg-[#1A2433] transition-colors whitespace-nowrap shrink-0'
            : 'w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Install app</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[#1E293B] bg-[#111822] p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <h2 id="install-guide-title" className="text-base font-semibold text-[#F1F5F9]">
                Install PanelWatch on your device
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="rounded-md p-1 text-[#94A3B8] hover:bg-[#1A2433] hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-sm text-[#CBD5E1] list-decimal list-inside leading-relaxed">
                <li>Open PanelWatch in Safari.</li>
                <li>Tap the Share button in the Safari toolbar.</li>
                <li>Scroll down and tap Add to Home Screen.</li>
              </ol>
            ) : (
              <div className="space-y-3 text-sm text-[#CBD5E1] leading-relaxed">
                <p>
                  Open this app in its own browser tab (Chrome, Edge, or Brave on Android or desktop), then select the browser menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </p>
                <p className="text-xs text-[#94A3B8]">
                  To run the Telegram monitor 24/7 even when your phone is turned off, download and deploy the worker files from the <strong>Python Worker</strong> tab.
                </p>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
