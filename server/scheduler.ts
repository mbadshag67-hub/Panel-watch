import {
  getScheduleConfig,
  getSetting,
  insertReport,
  listDetections,
  setSetting,
} from './db.js';
import {buildMorningReport} from './reporter.js';
import {
  pollTelegramUpdates,
  resolveTelegramToken,
  sendTelegramReportMessage,
} from './telegram.js';
import type {MorningReport, ScheduleConfig} from './types.js';

const WEEKDAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function getZonedClock(date: Date, timeZone: string): {
  dateKey: string;
  weekday: string;
  prevWeekday: string;
  minutesOfDay: number;
} {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }

  const parts = formatter.formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const weekday = pick('weekday').toLowerCase().slice(0, 3);
  const rawHour = Number(pick('hour'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(pick('minute'));

  const dayIdx = WEEKDAY_NAMES.indexOf(weekday);
  const prevWeekday = dayIdx >= 0 ? WEEKDAY_NAMES[(dayIdx + 6) % 7] : 'sun';

  return {
    dateKey: `${year}-${month}-${day}`,
    weekday,
    prevWeekday,
    minutesOfDay: hour * 60 + minute,
  };
}

function parseMinutes(hhmm: string, fallback: number): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return fallback;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function isWithinNightWindow(config: ScheduleConfig, now = new Date()): boolean {
  if (config.paused) return false;
  const days = new Set(config.monitorDays.map((d) => d.trim().toLowerCase().slice(0, 3)));
  if (days.size === 0) return false;

  const clock = getZonedClock(now, config.timezone);
  const start = parseMinutes(config.startTime, 23 * 60);
  const end = parseMinutes(config.endTime, 6 * 60);

  if (start <= end) {
    return days.has(clock.weekday) && clock.minutesOfDay >= start && clock.minutesOfDay < end;
  }
  // Overnight wrap (e.g. 23:00 -> 06:00)
  if (clock.minutesOfDay >= start) {
    return days.has(clock.weekday);
  }
  return days.has(clock.prevWeekday) && clock.minutesOfDay < end;
}

export function getSchedulerRuntimeState(): {
  withinNightWindow: boolean;
  localDate: string;
  localTime: string;
  lastMorningReportDate: string | null;
} {
  const config = getScheduleConfig();
  const clock = getZonedClock(new Date(), config.timezone);
  const hh = String(Math.floor(clock.minutesOfDay / 60)).padStart(2, '0');
  const mm = String(clock.minutesOfDay % 60).padStart(2, '0');
  return {
    withinNightWindow: isWithinNightWindow(config),
    localDate: clock.dateKey,
    localTime: `${hh}:${mm}`,
    lastMorningReportDate: getSetting('last_morning_report_date') || null,
  };
}

export async function generateAndMaybeSendReport(
  windowLabel: string,
  deliverToTelegram: boolean,
  sinceHours = 16
): Promise<MorningReport> {
  const sinceIso = new Date(Date.now() - sinceHours * 60 * 60 * 1000).toISOString();
  const detections = listDetections(sinceIso, 200);
  const built = buildMorningReport(detections, windowLabel);

  let sent = false;
  let deliveryError: string | null = null;

  if (deliverToTelegram) {
    const result = await sendTelegramReportMessage(built.bodyText);
    sent = result.sent;
    deliveryError = result.error;
  }

  return insertReport({
    ...built,
    sentToTelegram: sent,
    deliveryError,
  });
}

let timer: NodeJS.Timeout | null = null;
let ticking = false;
let lastPollMs = 0;

export function startBackgroundScheduler(): void {
  if (timer) return;
  timer = setInterval(async () => {
    if (ticking) return;
    ticking = true;
    try {
      const config = getScheduleConfig();
      if (config.paused) return;

      const {token} = resolveTelegramToken();
      const now = Date.now();
      const intervalMs = Math.max(20, config.pollIntervalSeconds) * 1000;

      if (token && isWithinNightWindow(config) && now - lastPollMs >= intervalMs) {
        lastPollMs = now;
        await pollTelegramUpdates();
      }

      const clock = getZonedClock(new Date(), config.timezone);
      const reportMin = parseMinutes(config.morningReportTime, 7 * 60 + 30);
      const lastSentDate = getSetting('last_morning_report_date');

      if (clock.minutesOfDay >= reportMin && clock.minutesOfDay <= reportMin + 15 && lastSentDate !== clock.dateKey) {
        setSetting('last_morning_report_date', clock.dateKey);
        const windowLabel = `${config.startTime}–${config.endTime} (${config.timezone})`;
        await generateAndMaybeSendReport(windowLabel, Boolean(token), 16);
      }
    } catch (err) {
      console.error('[PanelWatch scheduler]', err instanceof Error ? err.message : err);
    } finally {
      ticking = false;
    }
  }, 20000);
}
