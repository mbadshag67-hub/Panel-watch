import {analyzePost} from './analyzer.js';
import {
  findDuplicateDetectionId,
  getSetting,
  insertDetection,
  listSources,
  setSetting,
  updateSourceChecked,
} from './db.js';
import {chunkTelegramMessage} from './reporter.js';
import {decryptSecret, maskToken} from './security.js';
import type {TelegramPublicStatus} from './types.js';

const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
}

interface TelegramMe {
  id: number;
  is_bot: boolean;
  first_name: string;
  username?: string;
}

interface TelegramDocument {
  file_name?: string;
}

interface TelegramChat {
  id: number;
  title?: string;
  username?: string;
  type: string;
}

interface TelegramMessage {
  message_id: number;
  date: number;
  chat: TelegramChat;
  text?: string;
  caption?: string;
  document?: TelegramDocument;
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  channel_post?: TelegramMessage;
  edited_channel_post?: TelegramMessage;
}

export function resolveTelegramToken(): {token: string; source: 'env' | 'dashboard' | 'none'} {
  const envToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (envToken) {
    return {token: envToken, source: 'env'};
  }
  const encrypted = getSetting('telegram_bot_token_enc');
  if (encrypted) {
    const decrypted = decryptSecret(encrypted);
    if (decrypted) return {token: decrypted, source: 'dashboard'};
  }
  return {token: '', source: 'none'};
}

export function resolveTelegramChatId(): string {
  const envChat = process.env.TELEGRAM_CHAT_ID?.trim();
  return getSetting('telegram_chat_id', envChat || '');
}

export function getTelegramPublicStatus(): TelegramPublicStatus {
  const resolved = resolveTelegramToken();
  return {
    configured: Boolean(resolved.token),
    source: resolved.source,
    maskedToken: resolved.token ? maskToken(resolved.token) : '',
    botUsername: getSetting('telegram_bot_username') || null,
    botName: getSetting('telegram_bot_name') || null,
    chatId: resolveTelegramChatId(),
    lastVerifiedAt: getSetting('telegram_last_verified_at') || null,
    lastPollAt: getSetting('telegram_last_poll_at') || null,
    lastPollError: getSetting('telegram_last_poll_error') || null,
  };
}

async function callTelegramApi<T>(
  token: string,
  method: string,
  body?: Record<string, unknown>
): Promise<TelegramApiResponse<T>> {
  const url = `${TELEGRAM_API_ORIGIN}/bot${encodeURIComponent(token)}/${encodeURIComponent(method)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? {'Content-Type': 'application/json'} : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = (await response.json()) as TelegramApiResponse<T>;
    return data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error calling Telegram API';
    return {ok: false, description: message};
  } finally {
    clearTimeout(timeout);
  }
}

export async function verifyTelegramBotToken(token: string): Promise<{
  ok: boolean;
  bot?: TelegramMe;
  error?: string;
}> {
  const res = await callTelegramApi<TelegramMe>(token.trim(), 'getMe');
  if (!res.ok || !res.result) {
    return {ok: false, error: res.description || 'Telegram rejected the bot token.'};
  }
  return {ok: true, bot: res.result};
}

export async function sendTelegramReportMessage(
  text: string,
  explicitChatId?: string
): Promise<{sent: boolean; error: string | null}> {
  const {token} = resolveTelegramToken();
  if (!token) {
    return {sent: false, error: 'No Telegram Bot token is configured.'};
  }
  const chatId = (explicitChatId || resolveTelegramChatId()).trim();
  if (!chatId) {
    return {sent: false, error: 'No Telegram Chat ID is configured.'};
  }

  const chunks = chunkTelegramMessage(text);
  for (const chunk of chunks) {
    const res = await callTelegramApi(token, 'sendMessage', {
      chat_id: chatId,
      text: chunk,
      disable_web_page_preview: true,
    });
    if (!res.ok) {
      return {sent: false, error: res.description || 'Failed to deliver Telegram message.'};
    }
  }
  return {sent: true, error: null};
}

function normalizeIdentifier(raw: string): string {
  return raw.trim().toLowerCase().replace(/^https?:\/\/t\.me\//, '@');
}

export async function pollTelegramUpdates(): Promise<{saved: number; error: string | null}> {
  const {token} = resolveTelegramToken();
  if (!token) {
    return {saved: 0, error: 'Telegram Bot token not configured.'};
  }

  const sources = listSources().filter((s) => s.enabled);
  const lastOffset = Number(getSetting('telegram_update_offset', '0')) || 0;

  const res = await callTelegramApi<TelegramUpdate[]>(token, 'getUpdates', {
    offset: lastOffset,
    limit: 50,
    timeout: 0,
    allowed_updates: ['message', 'channel_post', 'edited_channel_post'],
  });

  setSetting('telegram_last_poll_at', new Date().toISOString());

  if (!res.ok || !Array.isArray(res.result)) {
    const errMsg = res.description || 'Unable to poll Telegram updates.';
    setSetting('telegram_last_poll_error', errMsg);
    return {saved: 0, error: errMsg};
  }

  setSetting('telegram_last_poll_error', '');

  let nextOffset = lastOffset;
  let saved = 0;

  for (const update of res.result) {
    nextOffset = Math.max(nextOffset, update.update_id + 1);
    const msg = update.channel_post || update.message || update.edited_channel_post;
    if (!msg) continue;

    const chatUsername = msg.chat.username ? `@${msg.chat.username.toLowerCase()}` : '';
    const chatNumericId = String(msg.chat.id);

    const matchedSource = sources.find((s) => {
      const norm = normalizeIdentifier(s.identifier);
      return (
        norm === chatNumericId ||
        (chatUsername && norm === chatUsername) ||
        (chatUsername && `@${norm}` === chatUsername)
      );
    });

    // Only ingest posts from authorized groups/channels explicitly added by the user.
    if (!matchedSource) continue;

    const text = (msg.text || msg.caption || '').trim();
    const attachments: string[] = [];
    if (msg.document?.file_name) {
      // Safety guarantee: metadata only — never call getFile or download attachments.
      attachments.push(msg.document.file_name);
    }

    const analysis = analyzePost(text, attachments);
    updateSourceChecked(matchedSource.id, msg.message_id);
    if (!analysis.isRelevant) continue;

    const duplicateOfId = findDuplicateDetectionId(analysis.contentHash);
    const postLink = msg.chat.username
      ? `https://t.me/${msg.chat.username}/${msg.message_id}`
      : '';
    const publishedAt = new Date(msg.date * 1000).toISOString();

    insertDetection({
      sourceIdentifier: matchedSource.identifier,
      sourceTitle: matchedSource.title || msg.chat.title || matchedSource.identifier,
      messageId: String(msg.message_id),
      postLink,
      publishedAt,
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
      origin: 'telegram',
    });
    saved += 1;
  }

  if (nextOffset !== lastOffset) {
    setSetting('telegram_update_offset', String(nextOffset));
  }

  return {saved, error: null};
}
