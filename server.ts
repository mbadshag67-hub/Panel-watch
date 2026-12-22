import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, {type NextFunction, type Request, type Response} from 'express';
import {createServer as createViteServer} from 'vite';
import {analyzePost} from './server/analyzer.js';
import {askProblemSolver, type AssistantTurn} from './server/assistant.js';
import {
  addSource,
  deleteDetection,
  deleteSetting,
  deleteSource,
  findDuplicateDetectionId,
  getScheduleConfig,
  getSetting,
  hasValidSession,
  insertDetection,
  listDetections,
  listReports,
  listSources,
  revokeSession,
  saveScheduleConfig,
  setSetting,
  storeSession,
  toggleSourceEnabled,
  updateDetectionVerification,
} from './server/db.js';
import {
  generateAndMaybeSendReport,
  getSchedulerRuntimeState,
  startBackgroundScheduler,
} from './server/scheduler.js';
import {
  createSessionToken,
  encryptSecret,
  hashPasscode,
  isValidBotTokenFormat,
  isValidChatId,
  isValidTimeHHMM,
  isValidTimezone,
  verifyPasscode,
  verifyPlainPasscodeConstantTime,
} from './server/security.js';
import {
  getTelegramPublicStatus,
  pollTelegramUpdates,
  verifyTelegramBotToken,
} from './server/telegram.js';
import {buildZipBuffer, type ZipEntry} from './server/zip.js';
import type {EvidenceTier, SourceType, StatusClaim} from './server/types.js';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const PYTHON_DIR = path.resolve(process.cwd(), 'python_bot');

const ALLOWED_PYTHON_FILES = new Set([
  'README.md',
  'requirements.txt',
  '.env.example',
  'config.py',
  'database.py',
  'analyzer.py',
  'reporter.py',
  'telegram_client.py',
  'scheduler.py',
  'generate_session.py',
  'main.py',
  'Dockerfile',
  'docker-compose.yml',
  'render.yaml',
  'Procfile',
  'panelwatch.service',
]);

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function getAuthMode(): 'env' | 'claimed' | 'unclaimed' {
  if (process.env.PANELWATCH_ADMIN_PASSCODE?.trim()) return 'env';
  if (getSetting('admin_passcode_hash')) return 'claimed';
  return 'unclaimed';
}

function readBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

function isRequestAuthenticated(req: Request): boolean {
  const token = readBearerToken(req);
  if (!token) return false;
  return hasValidSession(sha256(token));
}

function requireProtectedMutation(req: Request, res: Response, next: NextFunction): void {
  const mode = getAuthMode();
  if (mode === 'unclaimed') {
    res.status(403).json({
      error: 'Create a dashboard passcode before modifying Telegram credentials or monitoring settings.',
      code: 'PASSCODE_UNCLAIMED',
    });
    return;
  }
  if (!isRequestAuthenticated(req)) {
    res.status(401).json({
      error: 'Sign in with your dashboard passcode to continue.',
      code: 'UNAUTHORIZED',
    });
    return;
  }
  next();
}

async function createApp(): Promise<express.Express> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '256kb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  // ── Authentication & Passcode Setup ────────────────────────────────────────
  app.get('/api/auth/status', (req, res) => {
    const mode = getAuthMode();
    res.json({
      mode,
      authenticated: isRequestAuthenticated(req),
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    if (getAuthMode() !== 'unclaimed') {
      res.status(409).json({error: 'Dashboard passcode is already configured.'});
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({error: 'Passcode must be between 6 and 128 characters.'});
      return;
    }
    setSetting('admin_passcode_hash', hashPasscode(passcode));
    const token = createSessionToken();
    storeSession(sha256(token), SESSION_TTL_MS);
    res.status(201).json({token, mode: 'claimed', authenticated: true});
  });

  app.post('/api/auth/login', (req, res) => {
    const mode = getAuthMode();
    if (mode === 'unclaimed') {
      res.status(400).json({error: 'No passcode is set yet. Create one first.'});
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    let valid = false;
    if (mode === 'env') {
      valid = verifyPlainPasscodeConstantTime(passcode, process.env.PANELWATCH_ADMIN_PASSCODE!.trim());
    } else {
      valid = verifyPasscode(passcode, getSetting('admin_passcode_hash'));
    }
    if (!valid) {
      res.status(401).json({error: 'Incorrect passcode.'});
      return;
    }
    const token = createSessionToken();
    storeSession(sha256(token), SESSION_TTL_MS);
    res.json({token, mode, authenticated: true});
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = readBearerToken(req);
    if (token) revokeSession(sha256(token));
    res.json({ok: true});
  });

  // ── Dashboard Overview Snapshot ────────────────────────────────────────────
  app.get('/api/dashboard', (_req, res) => {
    const schedule = getScheduleConfig();
    const runtime = getSchedulerRuntimeState();
    const telegram = getTelegramPublicStatus();
    const sources = listSources();
    const detections = listDetections(undefined, 120);
    const reports = listReports(30);

    const uniqueCount = detections.filter((d) => !d.isDuplicate).length;
    const duplicateCount = detections.filter((d) => d.isDuplicate).length;
    const suspiciousCount = detections.filter(
      (d) => d.riskLevel === 'suspicious' || d.riskLevel === 'scam_warning'
    ).length;
    const reportedWorkingCount = detections.filter((d) => d.statusClaim === 'reported_working').length;
    const patchedOrExpiredCount = detections.filter(
      (d) => d.statusClaim === 'patched' || d.statusClaim === 'expired'
    ).length;
    const blockedFilesCount = detections.reduce((acc, d) => acc + d.blockedFiles.length, 0);

    res.json({
      authMode: getAuthMode(),
      telegram,
      schedule,
      runtime,
      sources,
      detections,
      reports,
      stats: {
        totalDetections: detections.length,
        uniqueCount,
        duplicateCount,
        suspiciousCount,
        reportedWorkingCount,
        patchedOrExpiredCount,
        blockedFilesCount,
        sourcesCount: sources.length,
        enabledSourcesCount: sources.filter((s) => s.enabled).length,
      },
    });
  });

  // ── Telegram Connection (Protected Mutations) ──────────────────────────────
  app.put('/api/telegram/connect', requireProtectedMutation, async (req, res) => {
    const rawToken = typeof req.body?.botToken === 'string' ? req.body.botToken.trim() : '';
    const chatId = typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : '';

    if (!isValidBotTokenFormat(rawToken)) {
      res.status(400).json({error: 'Enter a valid Telegram Bot token from @BotFather.'});
      return;
    }
    if (chatId && !isValidChatId(chatId)) {
      res.status(400).json({error: 'Chat ID must be numeric (e.g., 123456789) or @username.'});
      return;
    }

    const verification = await verifyTelegramBotToken(rawToken);
    if (!verification.ok || !verification.bot) {
      res.status(400).json({error: verification.error || 'Could not verify bot token with Telegram.'});
      return;
    }

    setSetting('telegram_bot_token_enc', encryptSecret(rawToken));
    setSetting('telegram_bot_username', verification.bot.username || '');
    setSetting('telegram_bot_name', verification.bot.first_name || '');
    if (chatId) setSetting('telegram_chat_id', chatId);
    setSetting('telegram_last_verified_at', new Date().toISOString());
    setSetting('telegram_last_poll_error', '');

    res.json({telegram: getTelegramPublicStatus()});
  });

  app.put('/api/telegram/chat-id', requireProtectedMutation, (req, res) => {
    const chatId = typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : '';
    if (!chatId || !isValidChatId(chatId)) {
      res.status(400).json({error: 'Chat ID must be numeric (e.g., 123456789) or @username.'});
      return;
    }
    setSetting('telegram_chat_id', chatId);
    res.json({telegram: getTelegramPublicStatus()});
  });

  app.post('/api/telegram/disconnect', requireProtectedMutation, (_req, res) => {
    deleteSetting('telegram_bot_token_enc');
    deleteSetting('telegram_bot_username');
    deleteSetting('telegram_bot_name');
    deleteSetting('telegram_last_verified_at');
    deleteSetting('telegram_last_poll_error');
    res.json({telegram: getTelegramPublicStatus()});
  });

  app.post('/api/telegram/poll-now', requireProtectedMutation, async (_req, res) => {
    const result = await pollTelegramUpdates();
    res.json({...result, telegram: getTelegramPublicStatus()});
  });

  // ── Monitored Groups & Channels ────────────────────────────────────────────
  app.post('/api/sources', requireProtectedMutation, (req, res) => {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const sourceType: SourceType = req.body?.sourceType === 'group' ? 'group' : 'channel';

    if (!identifier || identifier.length > 120) {
      res.status(400).json({error: 'Enter a valid Telegram @username, t.me link, or numeric chat ID.'});
      return;
    }
    const created = addSource(identifier, title, sourceType);
    res.status(201).json({source: created});
  });

  app.patch('/api/sources/:id', requireProtectedMutation, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({error: 'Invalid source ID.'});
      return;
    }
    const enabled = Boolean(req.body?.enabled);
    const updated = toggleSourceEnabled(id, enabled);
    if (!updated) {
      res.status(404).json({error: 'Source not found.'});
      return;
    }
    res.json({source: updated});
  });

  app.delete('/api/sources/:id', requireProtectedMutation, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({error: 'Invalid source ID.'});
      return;
    }
    const removed = deleteSource(id);
    if (!removed) {
      res.status(404).json({error: 'Source not found.'});
      return;
    }
    res.json({deleted: true});
  });

  // ── Night Schedule & Pause / Resume ────────────────────────────────────────
  app.put('/api/schedule', requireProtectedMutation, (req, res) => {
    const body = req.body ?? {};
    const startTime = typeof body.startTime === 'string' ? body.startTime.trim() : '';
    const endTime = typeof body.endTime === 'string' ? body.endTime.trim() : '';
    const morningReportTime =
      typeof body.morningReportTime === 'string' ? body.morningReportTime.trim() : '';
    const timezone = typeof body.timezone === 'string' ? body.timezone.trim() : 'UTC';
    const rawDays: unknown[] = Array.isArray(body.monitorDays) ? body.monitorDays : [];
    const allowedDays = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
    const monitorDays = Array.from(
      new Set(
        rawDays
          .map((d) => String(d).trim().toLowerCase().slice(0, 3))
          .filter((d) => allowedDays.has(d))
      )
    );
    const pollIntervalSeconds = Number(body.pollIntervalSeconds) || 45;

    if (!isValidTimeHHMM(startTime) || !isValidTimeHHMM(endTime) || !isValidTimeHHMM(morningReportTime)) {
      res.status(400).json({error: 'Times must be in HH:MM 24-hour format.'});
      return;
    }
    if (!isValidTimezone(timezone)) {
      res.status(400).json({error: 'Select a valid IANA timezone.'});
      return;
    }
    if (monitorDays.length === 0) {
      res.status(400).json({error: 'Select at least one monitoring day.'});
      return;
    }

    const current = getScheduleConfig();
    const next = {
      paused: typeof body.paused === 'boolean' ? body.paused : current.paused,
      startTime,
      endTime,
      monitorDays,
      morningReportTime,
      timezone,
      pollIntervalSeconds: Math.max(20, Math.min(600, Math.round(pollIntervalSeconds))),
    };
    saveScheduleConfig(next);
    res.json({schedule: next, runtime: getSchedulerRuntimeState()});
  });

  app.post('/api/monitoring/toggle', requireProtectedMutation, (req, res) => {
    const current = getScheduleConfig();
    const paused = typeof req.body?.paused === 'boolean' ? req.body.paused : !current.paused;
    const next = {...current, paused};
    saveScheduleConfig(next);
    res.json({schedule: next, runtime: getSchedulerRuntimeState()});
  });

  // ── Post Analyzer (Safe Client Testing + Optional SQLite Save) ─────────────
  app.post('/api/analyzer/test', (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const attachmentNames = Array.isArray(req.body?.attachments)
      ? req.body.attachments.map((a: unknown) => String(a).trim()).filter(Boolean)
      : [];
    const analysis = analyzePost(text, attachmentNames);
    const duplicateOfId = analysis.isRelevant ? findDuplicateDetectionId(analysis.contentHash) : null;
    res.json({analysis, isDuplicate: duplicateOfId !== null, duplicateOfId});
  });

  app.post('/api/analyzer/save', requireProtectedMutation, (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const sourceTitle =
      typeof req.body?.sourceTitle === 'string' && req.body.sourceTitle.trim()
        ? req.body.sourceTitle.trim().slice(0, 80)
        : 'Manual Analyzer Test';
    const sourceIdentifier =
      typeof req.body?.sourceIdentifier === 'string' && req.body.sourceIdentifier.trim()
        ? req.body.sourceIdentifier.trim().slice(0, 80)
        : '@manual_test';
    const attachmentNames = Array.isArray(req.body?.attachments)
      ? req.body.attachments.map((a: unknown) => String(a).trim()).filter(Boolean)
      : [];

    const analysis = analyzePost(text, attachmentNames);
    if (!analysis.isRelevant) {
      res.status(400).json({error: 'No Free Fire panel indicators were detected in this post.'});
      return;
    }
    const duplicateOfId = findDuplicateDetectionId(analysis.contentHash);
    const detection = insertDetection({
      sourceIdentifier,
      sourceTitle,
      messageId: `test-${Date.now()}`,
      postLink: '',
      publishedAt: new Date().toISOString(),
      panelName: analysis.panelName,
      version: analysis.version,
      statusClaim: analysis.statusClaim,
      evidenceTier: analysis.evidenceTier,
      riskLevel: analysis.riskLevel,
      riskReasons: analysis.riskReasons,
      links: analysis.links,
      blockedFiles: analysis.blockedFiles,
      contentHash: analysis.contentHash,
      isDuplicate: duplicateOfId !== null,
      duplicateOfId,
      rawExcerpt: text,
      origin: 'analyzer_test',
    });
    res.status(201).json({detection});
  });

  app.patch('/api/detections/:id/verify', requireProtectedMutation, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({error: 'Invalid detection ID.'});
      return;
    }
    const allowedStatus: StatusClaim[] = ['reported_working', 'patched', 'expired', 'unverified'];
    const allowedTier: EvidenceTier[] = [
      'user_reported_claim',
      'automated_heuristic',
      'manually_verified',
    ];
    const statusClaim = allowedStatus.includes(req.body?.statusClaim)
      ? (req.body.statusClaim as StatusClaim)
      : 'unverified';
    const evidenceTier = allowedTier.includes(req.body?.evidenceTier)
      ? (req.body.evidenceTier as EvidenceTier)
      : 'manually_verified';
    const note = typeof req.body?.verificationNote === 'string' ? req.body.verificationNote.trim() : '';

    if (evidenceTier === 'manually_verified' && note.length < 5) {
      res.status(400).json({
        error: 'Include a brief evidence note before marking a post as manually verified.',
      });
      return;
    }

    const updated = updateDetectionVerification(id, statusClaim, evidenceTier, note);
    if (!updated) {
      res.status(404).json({error: 'Detection record not found.'});
      return;
    }
    res.json({detection: updated});
  });

  app.delete('/api/detections/:id', requireProtectedMutation, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({error: 'Invalid detection ID.'});
      return;
    }
    const removed = deleteDetection(id);
    if (!removed) {
      res.status(404).json({error: 'Detection record not found.'});
      return;
    }
    res.json({deleted: true});
  });

  // ── Morning Reports ────────────────────────────────────────────────────────
  app.post('/api/reports/generate', requireProtectedMutation, async (req, res) => {
    const sendToTelegram = Boolean(req.body?.sendToTelegram);
    const schedule = getScheduleConfig();
    const label = `${schedule.startTime}–${schedule.endTime} (${schedule.timezone}) · Manual run`;
    const report = await generateAndMaybeSendReport(label, sendToTelegram, 24);
    res.status(201).json({report});
  });

  // ── AI Problem Solver (Server-Side Gemini Interactions API) ────────────────
  app.post('/api/assistant/ask', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question) {
      res.status(400).json({error: 'Enter a problem or question to solve.'});
      return;
    }
    if (question.length > 2000) {
      res.status(400).json({error: 'Keep your question under 2,000 characters.'});
      return;
    }

    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
    const history: AssistantTurn[] = rawHistory
      .filter(
        (item: unknown): item is {role: 'user' | 'assistant'; text: string} =>
          typeof item === 'object' &&
          item !== null &&
          ((item as {role?: unknown}).role === 'user' ||
            (item as {role?: unknown}).role === 'assistant') &&
          typeof (item as {text?: unknown}).text === 'string'
      )
      .slice(-10)
      .map((item: {role: 'user' | 'assistant'; text: string}) => ({
        role: item.role,
        text: item.text.slice(0, 2000),
      }));

    const telegram = getTelegramPublicStatus();
    const schedule = getScheduleConfig();
    const runtime = getSchedulerRuntimeState();
    const sources = listSources();
    const detections = listDetections(undefined, 120);

    try {
      const reply = await askProblemSolver(question, history, {
        telegramConfigured: telegram.configured,
        hasChatId: Boolean(telegram.chatId),
        lastPollError: telegram.lastPollError,
        sourcesCount: sources.length,
        enabledSourcesCount: sources.filter((s) => s.enabled).length,
        totalDetections: detections.length,
        reportedWorkingCount: detections.filter((d) => d.statusClaim === 'reported_working').length,
        suspiciousCount: detections.filter(
          (d) => d.riskLevel === 'suspicious' || d.riskLevel === 'scam_warning'
        ).length,
        blockedFilesCount: detections.reduce((acc, d) => acc + d.blockedFiles.length, 0),
        paused: schedule.paused,
        withinNightWindow: runtime.withinNightWindow,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        morningReportTime: schedule.morningReportTime,
        timezone: schedule.timezone,
      });
      res.json({reply});
    } catch (err) {
      const status =
        err instanceof Error && typeof (err as Error & {statusCode?: number}).statusCode === 'number'
          ? (err as Error & {statusCode?: number}).statusCode!
          : 502;
      const message =
        err instanceof Error
          ? status === 503
            ? 'AI Problem Solver needs a Gemini API key configured in Settings > Secrets.'
            : err.message
          : 'Unable to solve the request right now.';
      res.status(status).json({error: message});
    }
  });

  // ── Deployable Python Worker Files Viewer & Download ───────────────────────
  app.get('/api/python-files', (_req, res) => {
    const files = Array.from(ALLOWED_PYTHON_FILES).filter((name) => {
      const target = path.resolve(PYTHON_DIR, name);
      return target.startsWith(PYTHON_DIR + path.sep) && fs.existsSync(target);
    });
    res.json({files});
  });

  app.get('/api/python-files/:name', (req, res) => {
    const name = req.params.name;
    if (!ALLOWED_PYTHON_FILES.has(name)) {
      res.status(404).json({error: 'File not available.'});
      return;
    }
    const resolved = path.resolve(PYTHON_DIR, name);
    if (!resolved.startsWith(PYTHON_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({error: 'File not found.'});
      return;
    }
    const content = fs.readFileSync(resolved, 'utf8');
    res.json({name, content});
  });

  app.get('/api/python-files/archive/download', (_req, res) => {
    const entries: ZipEntry[] = [];
    for (const name of ALLOWED_PYTHON_FILES) {
      const resolved = path.resolve(PYTHON_DIR, name);
      if (!resolved.startsWith(PYTHON_DIR + path.sep) || !fs.existsSync(resolved)) continue;
      entries.push({name: `panelwatch-python-worker/${name}`, data: fs.readFileSync(resolved)});
    }
    if (entries.length === 0) {
      res.status(404).json({error: 'No Python worker files found.'});
      return;
    }
    const zip = buildZipBuffer(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="panelwatch-python-worker.zip"');
    res.setHeader('Content-Length', String(zip.length));
    res.send(zip);
  });

  app.get('/api/export/project-zip', (_req, res) => {
    const rootDir = path.resolve(process.cwd());
    const ALLOWED_ROOT_FILES = [
      '.env.example',
      '.gitignore',
      'index.html',
      'metadata.json',
      'package.json',
      'server.ts',
      'tsconfig.json',
      'vite.config.ts',
    ];
    const ALLOWED_DIRS = ['src', 'server', 'public', 'python_bot'];
    const entries: ZipEntry[] = [];

    const pushFile = (absPath: string, zipPath: string) => {
      const normalized = path.resolve(absPath);
      if (!normalized.startsWith(rootDir + path.sep) || !fs.existsSync(normalized)) return;
      const stat = fs.statSync(normalized);
      if (!stat.isFile() || stat.size > 5 * 1024 * 1024) return;
      const base = path.basename(normalized);
      // Never include secrets, local databases, or logs.
      if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) return;
      if (base.endsWith('.db') || base.endsWith('.db-wal') || base.endsWith('.db-shm')) return;
      entries.push({name: `panelwatch/${zipPath}`, data: fs.readFileSync(normalized)});
    };

    const walkDir = (dirAbs: string, relPrefix: string) => {
      if (!dirAbs.startsWith(rootDir + path.sep) || !fs.existsSync(dirAbs)) return;
      for (const item of fs.readdirSync(dirAbs, {withFileTypes: true})) {
        if (item.name === '__pycache__' || item.name === 'node_modules' || item.name === '.git') {
          continue;
        }
        const childAbs = path.join(dirAbs, item.name);
        const childRel = `${relPrefix}/${item.name}`;
        if (item.isDirectory()) {
          walkDir(childAbs, childRel);
        } else if (item.isFile()) {
          pushFile(childAbs, childRel);
        }
      }
    };

    for (const file of ALLOWED_ROOT_FILES) {
      pushFile(path.join(rootDir, file), file);
    }
    for (const dir of ALLOWED_DIRS) {
      walkDir(path.join(rootDir, dir), dir);
    }

    if (entries.length === 0) {
      res.status(404).json({error: 'No project files available to archive.'});
      return;
    }

    const zip = buildZipBuffer(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="panelwatch-project.zip"');
    res.setHeader('Content-Length', String(zip.length));
    res.send(zip);
  });

  app.get('/api/python-files/:name/download', (req, res) => {
    const name = req.params.name;
    if (!ALLOWED_PYTHON_FILES.has(name)) {
      res.status(404).json({error: 'File not available.'});
      return;
    }
    const resolved = path.resolve(PYTHON_DIR, name);
    if (!resolved.startsWith(PYTHON_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({error: 'File not found.'});
      return;
    }
    res.download(resolved, name);
  });

  // ── Vite Dev Middleware or Static Production Build ─────────────────────────
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    // Serve a WebSocket-free client shim when HMR is disabled so the preview proxy
    // never logs "WebSocket closed without opened." while preserving CSS injection.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
  const search = url.includes('?') ? url.slice(url.indexOf('?') + 1).replace(/#.*$/, '') : '';
  return pathname + '?' + queryToInject + (search ? '&' + search : '') + hash;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  startBackgroundScheduler();
  return app;
}

createApp()
  .then((app) => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`PanelWatch server listening on http://0.0.0.0:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to start PanelWatch server:', err);
    process.exit(1);
  });
