export type StatusClaim = 'reported_working' | 'patched' | 'expired' | 'unverified';
export type EvidenceTier = 'user_reported_claim' | 'automated_heuristic' | 'manually_verified';
export type RiskLevel = 'clean' | 'suspicious' | 'scam_warning';
export type SourceType = 'group' | 'channel';
export type AuthMode = 'env' | 'claimed' | 'unclaimed';

export interface MonitoredSource {
  id: number;
  identifier: string;
  title: string;
  sourceType: SourceType;
  enabled: boolean;
  lastMessageId: number;
  lastCheckedAt: string | null;
  createdAt: string;
}

export interface PanelDetection {
  id: number;
  sourceIdentifier: string;
  sourceTitle: string;
  messageId: string;
  postLink: string;
  publishedAt: string;
  panelName: string;
  version: string;
  statusClaim: StatusClaim;
  evidenceTier: EvidenceTier;
  verificationNote: string;
  riskLevel: RiskLevel;
  riskReasons: string[];
  links: string[];
  blockedFiles: string[];
  contentHash: string;
  isDuplicate: boolean;
  duplicateOfId: number | null;
  rawExcerpt: string;
  origin: 'telegram' | 'analyzer_test';
  createdAt: string;
}

export interface MorningReport {
  id: number;
  reportDate: string;
  windowLabel: string;
  totalDetections: number;
  newPanels: number;
  duplicatesCount: number;
  suspiciousCount: number;
  patchedOrExpiredCount: number;
  bodyText: string;
  sentToTelegram: boolean;
  deliveryError: string | null;
  createdAt: string;
}

export interface ScheduleConfig {
  paused: boolean;
  startTime: string;
  endTime: string;
  monitorDays: string[];
  morningReportTime: string;
  timezone: string;
  pollIntervalSeconds: number;
}

export interface SchedulerRuntime {
  withinNightWindow: boolean;
  localDate: string;
  localTime: string;
  lastMorningReportDate: string | null;
}

export interface TelegramPublicStatus {
  configured: boolean;
  source: 'env' | 'dashboard' | 'none';
  maskedToken: string;
  botUsername: string | null;
  botName: string | null;
  chatId: string;
  lastVerifiedAt: string | null;
  lastPollAt: string | null;
  lastPollError: string | null;
}

export interface DashboardSnapshot {
  authMode: AuthMode;
  telegram: TelegramPublicStatus;
  schedule: ScheduleConfig;
  runtime: SchedulerRuntime;
  sources: MonitoredSource[];
  detections: PanelDetection[];
  reports: MorningReport[];
  stats: {
    totalDetections: number;
    uniqueCount: number;
    duplicateCount: number;
    suspiciousCount: number;
    reportedWorkingCount: number;
    patchedOrExpiredCount: number;
    blockedFilesCount: number;
    sourcesCount: number;
    enabledSourcesCount: number;
  };
}

export interface AnalysisOutput {
  isRelevant: boolean;
  panelName: string;
  version: string;
  statusClaim: StatusClaim;
  evidenceTier: EvidenceTier;
  riskLevel: RiskLevel;
  riskReasons: string[];
  links: string[];
  blockedFiles: string[];
  contentHash: string;
}

export interface AssistantTurn {
  role: 'user' | 'assistant';
  text: string;
}

export type NavView =
  | 'overview'
  | 'sources'
  | 'schedule'
  | 'reports'
  | 'analyzer'
  | 'assistant'
  | 'python';
