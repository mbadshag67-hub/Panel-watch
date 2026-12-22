import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import type {
  EvidenceTier,
  MonitoredSource,
  MorningReport,
  PanelDetection,
  RiskLevel,
  ScheduleConfig,
  SourceType,
  StatusClaim,
} from './types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'panelwatch.db');

fs.mkdirSync(DATA_DIR, {recursive: true});

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    identifier TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'channel',
    enabled INTEGER NOT NULL DEFAULT 1,
    last_message_id INTEGER NOT NULL DEFAULT 0,
    last_checked_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS detections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_identifier TEXT NOT NULL,
    source_title TEXT NOT NULL,
    message_id TEXT NOT NULL,
    post_link TEXT NOT NULL,
    published_at TEXT NOT NULL,
    panel_name TEXT NOT NULL,
    version TEXT NOT NULL,
    status_claim TEXT NOT NULL,
    evidence_tier TEXT NOT NULL,
    verification_note TEXT NOT NULL DEFAULT '',
    risk_level TEXT NOT NULL,
    risk_reasons_json TEXT NOT NULL,
    links_json TEXT NOT NULL,
    blocked_files_json TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    is_duplicate INTEGER NOT NULL DEFAULT 0,
    duplicate_of_id INTEGER,
    raw_excerpt TEXT NOT NULL,
    origin TEXT NOT NULL DEFAULT 'telegram',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_detections_hash ON detections(content_hash);
  CREATE INDEX IF NOT EXISTS idx_detections_published ON detections(published_at);

  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_date TEXT NOT NULL,
    window_label TEXT NOT NULL,
    total_detections INTEGER NOT NULL,
    new_panels INTEGER NOT NULL,
    duplicates_count INTEGER NOT NULL,
    suspicious_count INTEGER NOT NULL,
    patched_or_expired_count INTEGER NOT NULL,
    body_text TEXT NOT NULL,
    sent_to_telegram INTEGER NOT NULL DEFAULT 0,
    delivery_error TEXT,
    created_at TEXT NOT NULL
  );
`);

function nowIso(): string {
  return new Date().toISOString();
}

export function getSetting(key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | {value: string}
    | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, nowIso());
}

export function deleteSetting(key: string): void {
  db.prepare('DELETE FROM settings WHERE key = ?').run(key);
}

export function storeSession(tokenHash: string, ttlMs: number): void {
  const expiresAt = Date.now() + ttlMs;
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions (token_hash, expires_at, created_at) VALUES (?, ?, ?)').run(
    tokenHash,
    expiresAt,
    nowIso()
  );
}

export function hasValidSession(tokenHash: string): boolean {
  const row = db.prepare('SELECT expires_at FROM sessions WHERE token_hash = ?').get(tokenHash) as
    | {expires_at: number}
    | undefined;
  if (!row) return false;
  if (row.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return false;
  }
  return true;
}

export function revokeSession(tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function getScheduleConfig(): ScheduleConfig {
  const defaultTz = process.env.PANELWATCH_TIMEZONE?.trim() || 'UTC';
  const rawDays = getSetting('monitor_days', 'mon,tue,wed,thu,fri,sat,sun');
  return {
    paused: getSetting('paused', '0') === '1',
    startTime: getSetting('start_time', '23:00'),
    endTime: getSetting('end_time', '06:00'),
    monitorDays: rawDays
      .split(',')
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean),
    morningReportTime: getSetting('morning_report_time', '07:30'),
    timezone: getSetting('timezone', defaultTz),
    pollIntervalSeconds: Math.max(20, Number(getSetting('poll_interval_seconds', '45')) || 45),
  };
}

export function saveScheduleConfig(config: ScheduleConfig): void {
  setSetting('paused', config.paused ? '1' : '0');
  setSetting('start_time', config.startTime);
  setSetting('end_time', config.endTime);
  setSetting('monitor_days', config.monitorDays.join(','));
  setSetting('morning_report_time', config.morningReportTime);
  setSetting('timezone', config.timezone);
  setSetting('poll_interval_seconds', String(Math.max(20, Math.min(600, config.pollIntervalSeconds))));
}

interface RawSourceRow {
  id: number;
  identifier: string;
  title: string;
  source_type: string;
  enabled: number;
  last_message_id: number;
  last_checked_at: string | null;
  created_at: string;
}

function mapSource(row: RawSourceRow): MonitoredSource {
  return {
    id: row.id,
    identifier: row.identifier,
    title: row.title,
    sourceType: row.source_type === 'group' ? 'group' : 'channel',
    enabled: row.enabled === 1,
    lastMessageId: row.last_message_id,
    lastCheckedAt: row.last_checked_at,
    createdAt: row.created_at,
  };
}

export function listSources(): MonitoredSource[] {
  const rows = db.prepare('SELECT * FROM sources ORDER BY created_at DESC').all() as unknown as RawSourceRow[];
  return rows.map(mapSource);
}

export function addSource(identifier: string, title: string, sourceType: SourceType): MonitoredSource {
  const cleanId = identifier.trim();
  const cleanTitle = title.trim() || cleanId;
  db.prepare(
    `INSERT INTO sources (identifier, title, source_type, enabled, created_at)
     VALUES (?, ?, ?, 1, ?)
     ON CONFLICT(identifier) DO UPDATE SET title = excluded.title, source_type = excluded.source_type, enabled = 1`
  ).run(cleanId, cleanTitle, sourceType, nowIso());
  const row = db.prepare('SELECT * FROM sources WHERE identifier = ?').get(cleanId) as unknown as RawSourceRow;
  return mapSource(row);
}

export function toggleSourceEnabled(id: number, enabled: boolean): MonitoredSource | null {
  db.prepare('UPDATE sources SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);
  const row = db.prepare('SELECT * FROM sources WHERE id = ?').get(id) as unknown as RawSourceRow | undefined;
  return row ? mapSource(row) : null;
}

export function updateSourceChecked(id: number, lastMessageId?: number): void {
  if (typeof lastMessageId === 'number') {
    db.prepare('UPDATE sources SET last_message_id = ?, last_checked_at = ? WHERE id = ?').run(
      lastMessageId,
      nowIso(),
      id
    );
  } else {
    db.prepare('UPDATE sources SET last_checked_at = ? WHERE id = ?').run(nowIso(), id);
  }
}

export function deleteSource(id: number): boolean {
  const result = db.prepare('DELETE FROM sources WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}

interface RawDetectionRow {
  id: number;
  source_identifier: string;
  source_title: string;
  message_id: string;
  post_link: string;
  published_at: string;
  panel_name: string;
  version: string;
  status_claim: string;
  evidence_tier: string;
  verification_note: string;
  risk_level: string;
  risk_reasons_json: string;
  links_json: string;
  blocked_files_json: string;
  content_hash: string;
  is_duplicate: number;
  duplicate_of_id: number | null;
  raw_excerpt: string;
  origin: string;
  created_at: string;
}

function safeJsonArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function mapDetection(row: RawDetectionRow): PanelDetection {
  return {
    id: row.id,
    sourceIdentifier: row.source_identifier,
    sourceTitle: row.source_title,
    messageId: row.message_id,
    postLink: row.post_link,
    publishedAt: row.published_at,
    panelName: row.panel_name,
    version: row.version,
    statusClaim: (['reported_working', 'patched', 'expired', 'unverified'].includes(row.status_claim)
      ? row.status_claim
      : 'unverified') as StatusClaim,
    evidenceTier: (['user_reported_claim', 'automated_heuristic', 'manually_verified'].includes(row.evidence_tier)
      ? row.evidence_tier
      : 'automated_heuristic') as EvidenceTier,
    verificationNote: row.verification_note || '',
    riskLevel: (['clean', 'suspicious', 'scam_warning'].includes(row.risk_level)
      ? row.risk_level
      : 'clean') as RiskLevel,
    riskReasons: safeJsonArray(row.risk_reasons_json),
    links: safeJsonArray(row.links_json),
    blockedFiles: safeJsonArray(row.blocked_files_json),
    contentHash: row.content_hash,
    isDuplicate: row.is_duplicate === 1,
    duplicateOfId: row.duplicate_of_id,
    rawExcerpt: row.raw_excerpt,
    origin: row.origin === 'analyzer_test' ? 'analyzer_test' : 'telegram',
    createdAt: row.created_at,
  };
}

export function findDuplicateDetectionId(contentHash: string): number | null {
  const row = db
    .prepare('SELECT id FROM detections WHERE content_hash = ? ORDER BY id ASC LIMIT 1')
    .get(contentHash) as {id: number} | undefined;
  return row ? row.id : null;
}

export function insertDetection(input: Omit<PanelDetection, 'id' | 'createdAt' | 'verificationNote'>): PanelDetection {
  const result = db
    .prepare(
      `INSERT INTO detections (
        source_identifier, source_title, message_id, post_link, published_at,
        panel_name, version, status_claim, evidence_tier, verification_note,
        risk_level, risk_reasons_json, links_json, blocked_files_json,
        content_hash, is_duplicate, duplicate_of_id, raw_excerpt, origin, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.sourceIdentifier,
      input.sourceTitle,
      input.messageId,
      input.postLink,
      input.publishedAt,
      input.panelName,
      input.version,
      input.statusClaim,
      input.evidenceTier,
      input.riskLevel,
      JSON.stringify(input.riskReasons),
      JSON.stringify(input.links),
      JSON.stringify(input.blockedFiles),
      input.contentHash,
      input.isDuplicate ? 1 : 0,
      input.duplicateOfId,
      input.rawExcerpt.slice(0, 800),
      input.origin,
      nowIso()
    );
  const id = Number(result.lastInsertRowid);
  const row = db.prepare('SELECT * FROM detections WHERE id = ?').get(id) as unknown as RawDetectionRow;
  return mapDetection(row);
}

export function updateDetectionVerification(
  id: number,
  statusClaim: StatusClaim,
  evidenceTier: EvidenceTier,
  verificationNote: string
): PanelDetection | null {
  db.prepare(
    'UPDATE detections SET status_claim = ?, evidence_tier = ?, verification_note = ? WHERE id = ?'
  ).run(statusClaim, evidenceTier, verificationNote.slice(0, 400), id);
  const row = db.prepare('SELECT * FROM detections WHERE id = ?').get(id) as unknown as RawDetectionRow | undefined;
  return row ? mapDetection(row) : null;
}

export function deleteDetection(id: number): boolean {
  const res = db.prepare('DELETE FROM detections WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export function listDetections(sinceIso?: string, limit = 150): PanelDetection[] {
  const rows = sinceIso
    ? (db
        .prepare('SELECT * FROM detections WHERE created_at >= ? ORDER BY published_at DESC, id DESC LIMIT ?')
        .all(sinceIso, limit) as unknown as RawDetectionRow[])
    : (db
        .prepare('SELECT * FROM detections ORDER BY published_at DESC, id DESC LIMIT ?')
        .all(limit) as unknown as RawDetectionRow[]);
  return rows.map(mapDetection);
}

interface RawReportRow {
  id: number;
  report_date: string;
  window_label: string;
  total_detections: number;
  new_panels: number;
  duplicates_count: number;
  suspicious_count: number;
  patched_or_expired_count: number;
  body_text: string;
  sent_to_telegram: number;
  delivery_error: string | null;
  created_at: string;
}

function mapReport(row: RawReportRow): MorningReport {
  return {
    id: row.id,
    reportDate: row.report_date,
    windowLabel: row.window_label,
    totalDetections: row.total_detections,
    newPanels: row.new_panels,
    duplicatesCount: row.duplicates_count,
    suspiciousCount: row.suspicious_count,
    patchedOrExpiredCount: row.patched_or_expired_count,
    bodyText: row.body_text,
    sentToTelegram: row.sent_to_telegram === 1,
    deliveryError: row.delivery_error,
    createdAt: row.created_at,
  };
}

export function insertReport(input: Omit<MorningReport, 'id' | 'createdAt'>): MorningReport {
  const result = db
    .prepare(
      `INSERT INTO reports (
        report_date, window_label, total_detections, new_panels, duplicates_count,
        suspicious_count, patched_or_expired_count, body_text,
        sent_to_telegram, delivery_error, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.reportDate,
      input.windowLabel,
      input.totalDetections,
      input.newPanels,
      input.duplicatesCount,
      input.suspiciousCount,
      input.patchedOrExpiredCount,
      input.bodyText,
      input.sentToTelegram ? 1 : 0,
      input.deliveryError,
      nowIso()
    );
  const id = Number(result.lastInsertRowid);
  const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as unknown as RawReportRow;
  return mapReport(row);
}

export function listReports(limit = 40): MorningReport[] {
  const rows = db
    .prepare('SELECT * FROM reports ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(limit) as unknown as RawReportRow[];
  return rows.map(mapReport);
}
