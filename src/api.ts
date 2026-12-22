import type {
  AnalysisOutput,
  AuthMode,
  DashboardSnapshot,
  EvidenceTier,
  MonitoredSource,
  MorningReport,
  PanelDetection,
  ScheduleConfig,
  SchedulerRuntime,
  SourceType,
  StatusClaim,
  TelegramPublicStatus,
} from './types';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {...options, headers});
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      typeof data.code === 'string' ? data.code : undefined
    );
  }
  return data as T;
}

export const api = {
  getAuthStatus: (token?: string) =>
    request<{mode: AuthMode; authenticated: boolean}>('/api/auth/status', {}, token),

  setupPasscode: (passcode: string) =>
    request<{token: string; mode: AuthMode; authenticated: boolean}>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({passcode}),
    }),

  login: (passcode: string) =>
    request<{token: string; mode: AuthMode; authenticated: boolean}>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({passcode}),
    }),

  logout: (token: string) =>
    request<{ok: boolean}>('/api/auth/logout', {method: 'POST'}, token),

  getDashboard: () => request<DashboardSnapshot>('/api/dashboard'),

  connectTelegram: (token: string, botToken: string, chatId: string) =>
    request<{telegram: TelegramPublicStatus}>(
      '/api/telegram/connect',
      {method: 'PUT', body: JSON.stringify({botToken, chatId})},
      token
    ),

  updateChatId: (token: string, chatId: string) =>
    request<{telegram: TelegramPublicStatus}>(
      '/api/telegram/chat-id',
      {method: 'PUT', body: JSON.stringify({chatId})},
      token
    ),

  disconnectTelegram: (token: string) =>
    request<{telegram: TelegramPublicStatus}>(
      '/api/telegram/disconnect',
      {method: 'POST'},
      token
    ),

  pollNow: (token: string) =>
    request<{saved: number; error: string | null; telegram: TelegramPublicStatus}>(
      '/api/telegram/poll-now',
      {method: 'POST'},
      token
    ),

  addSource: (token: string, identifier: string, title: string, sourceType: SourceType) =>
    request<{source: MonitoredSource}>(
      '/api/sources',
      {method: 'POST', body: JSON.stringify({identifier, title, sourceType})},
      token
    ),

  toggleSource: (token: string, id: number, enabled: boolean) =>
    request<{source: MonitoredSource}>(
      `/api/sources/${id}`,
      {method: 'PATCH', body: JSON.stringify({enabled})},
      token
    ),

  deleteSource: (token: string, id: number) =>
    request<{deleted: boolean}>(`/api/sources/${id}`, {method: 'DELETE'}, token),

  saveSchedule: (token: string, config: ScheduleConfig) =>
    request<{schedule: ScheduleConfig; runtime: SchedulerRuntime}>(
      '/api/schedule',
      {method: 'PUT', body: JSON.stringify(config)},
      token
    ),

  toggleMonitoring: (token: string, paused: boolean) =>
    request<{schedule: ScheduleConfig; runtime: SchedulerRuntime}>(
      '/api/monitoring/toggle',
      {method: 'POST', body: JSON.stringify({paused})},
      token
    ),

  testAnalyzer: (text: string, attachments: string[]) =>
    request<{analysis: AnalysisOutput; isDuplicate: boolean; duplicateOfId: number | null}>(
      '/api/analyzer/test',
      {method: 'POST', body: JSON.stringify({text, attachments})}
    ),

  saveAnalyzerEntry: (
    token: string,
    payload: {text: string; attachments: string[]; sourceTitle: string; sourceIdentifier: string}
  ) =>
    request<{detection: PanelDetection}>(
      '/api/analyzer/save',
      {method: 'POST', body: JSON.stringify(payload)},
      token
    ),

  verifyDetection: (
    token: string,
    id: number,
    statusClaim: StatusClaim,
    evidenceTier: EvidenceTier,
    verificationNote: string
  ) =>
    request<{detection: PanelDetection}>(
      `/api/detections/${id}/verify`,
      {
        method: 'PATCH',
        body: JSON.stringify({statusClaim, evidenceTier, verificationNote}),
      },
      token
    ),

  deleteDetection: (token: string, id: number) =>
    request<{deleted: boolean}>(`/api/detections/${id}`, {method: 'DELETE'}, token),

  generateReport: (token: string, sendToTelegram: boolean) =>
    request<{report: MorningReport}>(
      '/api/reports/generate',
      {method: 'POST', body: JSON.stringify({sendToTelegram})},
      token
    ),

  listPythonFiles: () => request<{files: string[]}>('/api/python-files'),

  getPythonFile: (name: string) =>
    request<{name: string; content: string}>(`/api/python-files/${encodeURIComponent(name)}`),

  askAssistant: (question: string, history: Array<{role: 'user' | 'assistant'; text: string}>) =>
    request<{reply: string}>('/api/assistant/ask', {
      method: 'POST',
      body: JSON.stringify({question, history}),
    }),
};
