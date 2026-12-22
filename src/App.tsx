import {useCallback, useEffect, useRef, useState} from 'react';
import {
  CalendarClock,
  FileText,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquareText,
  Pause,
  Play,
  Radio,
  ScanSearch,
  TerminalSquare,
  X,
} from 'lucide-react';
import {api, ApiError} from './api';
import {AnalyzerView} from './components/AnalyzerView';
import {AssistantView} from './components/AssistantView';
import {OfflineBanner} from './components/OfflineBanner';
import {OverviewView} from './components/OverviewView';
import {PasscodeModal} from './components/PasscodeModal';
import {PWAInstallButton} from './components/PWAInstallButton';
import {PythonWorkerView} from './components/PythonWorkerView';
import {ReportsView} from './components/ReportsView';
import {ScheduleView} from './components/ScheduleView';
import {SourcesView} from './components/SourcesView';
import {VerifyModal} from './components/VerifyModal';
import type {
  AuthMode,
  DashboardSnapshot,
  EvidenceTier,
  NavView,
  PanelDetection,
  ScheduleConfig,
  SourceType,
  StatusClaim,
} from './types';

const NAV_ITEMS: Array<{key: NavView; label: string; icon: typeof LayoutDashboard}> = [
  {key: 'overview', label: 'Overview', icon: LayoutDashboard},
  {key: 'sources', label: 'Telegram & Sources', icon: Radio},
  {key: 'schedule', label: 'Night Schedule', icon: CalendarClock},
  {key: 'reports', label: 'Morning Reports', icon: FileText},
  {key: 'analyzer', label: 'Post Analyzer', icon: ScanSearch},
  {key: 'assistant', label: 'Problem Solver AI', icon: MessageSquareText},
  {key: 'python', label: 'Python Worker', icon: TerminalSquare},
];

const VIEW_TITLES: Record<NavView, string> = {
  overview: 'Overview',
  sources: 'Telegram & Sources',
  schedule: 'Night Schedule',
  reports: 'Morning Reports',
  analyzer: 'Post Analyzer',
  assistant: 'Problem Solver AI',
  python: '24/7 Python Worker',
};

export default function App() {
  const [view, setView] = useState<NavView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [data, setData] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Auth bearer token stays strictly in JS memory — never localStorage/sessionStorage.
  const [authToken, setAuthToken] = useState<string>('');
  const [authMode, setAuthMode] = useState<AuthMode>('unclaimed');
  const [showPasscodeModal, setShowPasscodeModal] = useState(false);
  const pendingActionRef = useRef<((token: string) => Promise<void>) | null>(null);

  const [verifyTarget, setVerifyTarget] = useState<PanelDetection | null>(null);
  const [banner, setBanner] = useState<{kind: 'ok' | 'err'; text: string} | null>(null);

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setBanner({kind, text});
    setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const snapshot = await api.getDashboard();
      setData(snapshot);
      setAuthMode(snapshot.authMode);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load dashboard state.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [refresh]);

  const runProtected = useCallback(
    async (action: (token: string) => Promise<void>): Promise<void> => {
      if (!authToken || authMode === 'unclaimed') {
        pendingActionRef.current = action;
        setShowPasscodeModal(true);
        throw new Error(
          authMode === 'unclaimed'
            ? 'Create a dashboard passcode to save changes.'
            : 'Unlock settings with your dashboard passcode.'
        );
      }
      try {
        await action(authToken);
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          pendingActionRef.current = action;
          setShowPasscodeModal(true);
          if (err.code === 'PASSCODE_UNCLAIMED') setAuthMode('unclaimed');
        }
        throw err;
      }
    },
    [authMode, authToken]
  );

  async function handleAuthenticated(token: string, nextMode: AuthMode) {
    setAuthToken(token);
    setAuthMode(nextMode);
    setShowPasscodeModal(false);
    showToast('ok', 'Dashboard settings unlocked.');
    const pending = pendingActionRef.current;
    pendingActionRef.current = null;
    if (pending) {
      try {
        await pending(token);
      } catch (err) {
        showToast('err', err instanceof Error ? err.message : 'Action failed.');
      }
    }
    await refresh();
  }

  async function handleLogout() {
    if (authToken) {
      await api.logout(authToken).catch(() => undefined);
    }
    setAuthToken('');
    showToast('ok', 'Settings locked.');
  }

  async function handleTogglePause(paused: boolean) {
    try {
      await runProtected(async (token) => {
        await api.toggleMonitoring(token, paused);
        await refresh();
        showToast('ok', paused ? 'Monitoring paused.' : 'Monitoring resumed.');
      });
    } catch {
      // Passcode prompt or inline message already handled
    }
  }

  function handleNavigate(next: NavView) {
    setView(next);
    setMobileMenuOpen(false);
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="px-5 py-5 border-b border-[#1E293B]">
          <span className="font-display text-lg font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap">
            PanelWatch
          </span>
          <p className="mt-0.5 text-xs text-[#64748B]">Free Fire Telegram Monitor</p>
        </div>

        <nav className="p-3 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleNavigate(item.key)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#162233] text-[#F8FAFC]'
                    : 'text-[#94A3B8] hover:bg-[#141D2A] hover:text-[#E2E8F0]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#38BDF8]' : ''}`} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-[#1E293B] space-y-3">
        <div className="text-xs text-[#94A3B8] leading-relaxed">
          Safety policy: APKs and unknown files are never downloaded or executed.
        </div>
        <PWAInstallButton />
        {authToken ? (
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-[#1E293B] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#16202E] transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Lock settings
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowPasscodeModal(true)}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-[#1E293B] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#16202E] transition-colors"
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            {authMode === 'unclaimed' ? 'Set passcode' : 'Unlock settings'}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0B1017] text-[#E6EDF5] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 border-r border-[#1E293B] bg-[#0E141E] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 max-w-[82vw] bg-[#0E141E] border-r border-[#1E293B] h-full">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-4 rounded-md p-1.5 text-[#94A3B8] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#1E293B] bg-[#0B1017]/95 backdrop-blur px-4 sm:px-6 lg:px-8 h-16">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-lg border border-[#1E293B] p-2 text-[#CBD5E1] hover:bg-[#16202E]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#64748B] whitespace-nowrap">PanelWatch</span>
              <span className="hidden sm:inline text-[#334155]">/</span>
              <h1 className="font-display text-base font-semibold text-[#F8FAFC] truncate whitespace-nowrap">
                {VIEW_TITLES[view]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            {data && (
              <button
                type="button"
                onClick={() => void handleTogglePause(!data.schedule.paused)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  data.schedule.paused
                    ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                    : 'border border-[#1E293B] bg-[#111822] text-[#E2E8F0] hover:bg-[#1A2433]'
                }`}
              >
                {data.schedule.paused ? (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Resume
                  </>
                ) : (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    Pause
                  </>
                )}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {banner && (
            <div
              role="status"
              className={`rounded-lg border px-4 py-3 text-sm ${
                banner.kind === 'ok'
                  ? 'border-[#16A34A]/40 bg-[#16A34A]/10 text-[#86EFAC]'
                  : 'border-[#DC2626]/40 bg-[#DC2626]/10 text-[#FCA5A5]'
              }`}
            >
              {banner.text}
            </div>
          )}

          {authMode === 'unclaimed' && !loading && (
            <div className="rounded-xl border border-[#1E293B] bg-[#111822] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[#F1F5F9]">Secure your dashboard settings</p>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Create a passcode before storing Telegram bot tokens or modifying schedules.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPasscodeModal(true)}
                className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
              >
                Create passcode
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="h-24 rounded-xl border border-[#1E293B] bg-[#111822] animate-pulse" />
              <div className="h-64 rounded-xl border border-[#1E293B] bg-[#111822] animate-pulse" />
            </div>
          ) : loadError || !data ? (
            <div className="rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 p-6 text-sm text-[#FCA5A5]">
              {loadError || 'Unable to load dashboard.'}
            </div>
          ) : (
            <>
              {view === 'overview' && (
                <OverviewView
                  data={data}
                  onNavigate={handleNavigate}
                  onVerifyRequest={(det) => setVerifyTarget(det)}
                  onDeleteDetection={(id) =>
                    void runProtected(async (token) => {
                      await api.deleteDetection(token, id);
                      await refresh();
                      showToast('ok', 'Detection removed.');
                    }).catch(() => undefined)
                  }
                />
              )}

              {view === 'sources' && (
                <SourcesView
                  data={data}
                  onConnectTelegram={(botToken, chatId) =>
                    runProtected(async (token) => {
                      await api.connectTelegram(token, botToken, chatId);
                      await refresh();
                    })
                  }
                  onUpdateChatId={(chatId) =>
                    runProtected(async (token) => {
                      await api.updateChatId(token, chatId);
                      await refresh();
                    })
                  }
                  onDisconnectTelegram={() =>
                    runProtected(async (token) => {
                      await api.disconnectTelegram(token);
                      await refresh();
                      showToast('ok', 'Telegram bot disconnected.');
                    })
                  }
                  onPollNow={() =>
                    runProtected(async (token) => {
                      await api.pollNow(token);
                      await refresh();
                    })
                  }
                  onAddSource={(identifier, title, sourceType: SourceType) =>
                    runProtected(async (token) => {
                      await api.addSource(token, identifier, title, sourceType);
                      await refresh();
                    })
                  }
                  onToggleSource={(id, enabled) =>
                    runProtected(async (token) => {
                      await api.toggleSource(token, id, enabled);
                      await refresh();
                    })
                  }
                  onDeleteSource={(id) =>
                    runProtected(async (token) => {
                      await api.deleteSource(token, id);
                      await refresh();
                    })
                  }
                />
              )}

              {view === 'schedule' && (
                <ScheduleView
                  data={data}
                  onSaveSchedule={(config: ScheduleConfig) =>
                    runProtected(async (token) => {
                      await api.saveSchedule(token, config);
                      await refresh();
                    })
                  }
                  onTogglePause={handleTogglePause}
                />
              )}

              {view === 'reports' && (
                <ReportsView
                  data={data}
                  onGenerateReport={(sendToTelegram) =>
                    runProtected(async (token) => {
                      await api.generateReport(token, sendToTelegram);
                      await refresh();
                    })
                  }
                />
              )}

              {view === 'analyzer' && (
                <AnalyzerView
                  onSaveDetection={(payload) =>
                    runProtected(async (token) => {
                      await api.saveAnalyzerEntry(token, payload);
                      await refresh();
                    })
                  }
                />
              )}

              {view === 'assistant' && <AssistantView />}

              {view === 'python' && <PythonWorkerView />}
            </>
          )}
        </main>
      </div>

      {showPasscodeModal && (
        <PasscodeModal
          mode={authMode}
          onClose={() => {
            setShowPasscodeModal(false);
            pendingActionRef.current = null;
          }}
          onAuthenticated={(token, nextMode) => void handleAuthenticated(token, nextMode)}
        />
      )}

      {verifyTarget && (
        <VerifyModal
          detection={verifyTarget}
          onClose={() => setVerifyTarget(null)}
          onSave={(id, statusClaim: StatusClaim, evidenceTier: EvidenceTier, note) =>
            runProtected(async (token) => {
              await api.verifyDetection(token, id, statusClaim, evidenceTier, note);
              await refresh();
              showToast('ok', 'Evidence review saved.');
            })
          }
        />
      )}

      <OfflineBanner />
    </div>
  );
}
