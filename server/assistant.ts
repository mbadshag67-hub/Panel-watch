import {GoogleGenAI} from '@google/genai';

export interface AssistantTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AssistantDashboardContext {
  telegramConfigured: boolean;
  hasChatId: boolean;
  lastPollError: string | null;
  sourcesCount: number;
  enabledSourcesCount: number;
  totalDetections: number;
  reportedWorkingCount: number;
  suspiciousCount: number;
  blockedFilesCount: number;
  paused: boolean;
  withinNightWindow: boolean;
  startTime: string;
  endTime: string;
  morningReportTime: string;
  timezone: string;
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
});

function buildSystemInstruction(ctx: AssistantDashboardContext): string {
  return [
    'You are the built-in Problem Solver assistant for PanelWatch, a Telegram Free Fire panel monitoring dashboard and 24/7 Python worker.',
    'Reply clearly, concisely, and practically in the same language the user writes in (English, Hindi, Urdu, or Roman Urdu/Hinglish).',
    'Help the user troubleshoot Telegram Bot API setup (@BotFather, Chat ID), Telethon user sessions (api_id, api_hash, generate_session.py), night schedules, morning reports, Docker/Render/systemd 24/7 cloud hosting, scam/suspicious link warnings, duplicate detection, and understanding Status claim vs Evidence tier.',
    'Safety rules: Never instruct users to download, install, or run unknown APKs, cracks, or cheats, never ask for or echo bot tokens/passwords/API keys, and never falsely confirm a panel as working without reliable verified evidence.',
    'Never invent live telemetry beyond the summary below.',
    '',
    'Current PanelWatch state (no secrets):',
    `- Telegram bot configured: ${ctx.telegramConfigured ? 'yes' : 'no'}`,
    `- Morning report Chat ID set: ${ctx.hasChatId ? 'yes' : 'no'}`,
    `- Last Telegram poll error: ${ctx.lastPollError ? ctx.lastPollError.slice(0, 140) : 'none'}`,
    `- Authorized sources: ${ctx.enabledSourcesCount} active / ${ctx.sourcesCount} total`,
    `- Stored detections: ${ctx.totalDetections} (${ctx.reportedWorkingCount} reported working, ${ctx.suspiciousCount} suspicious/scam warnings, ${ctx.blockedFilesCount} blocked files)`,
    `- Monitoring paused: ${ctx.paused ? 'yes' : 'no'}`,
    `- Inside night window now: ${ctx.withinNightWindow ? 'yes' : 'no'}`,
    `- Night schedule: ${ctx.startTime}-${ctx.endTime}, morning report at ${ctx.morningReportTime} (${ctx.timezone})`,
  ].join('\n');
}

function classifyError(err: unknown): {status: number; message: string} {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|\b403\b/i.test(raw)) {
    return {
      status: 502,
      message:
        'The AI service key is invalid or not permitted. Please check your key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|\b429\b|quota/i.test(raw)) {
    return {
      status: 429,
      message:
        'AI request quota has been reached. Wait a moment and try again, or upgrade your API key in Settings > Secrets.',
    };
  }
  return {
    status: 502,
    message: 'Unable to reach the AI assistant right now. Please try again in a moment.',
  };
}

export async function askProblemSolver(
  question: string,
  history: AssistantTurn[],
  context: AssistantDashboardContext
): Promise<string> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    const err = new Error('Missing GEMINI_API_KEY');
    (err as Error & {statusCode?: number}).statusCode = 503;
    throw err;
  }

  const trimmedQuestion = question.trim().slice(0, 2000);
  const safeHistory = history
    .filter((t) => (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.text.trim())
    .slice(-10)
    .map((t) => ({
      role: t.role,
      text: t.text.trim().slice(0, 2000),
    }));

  const input =
    safeHistory.length === 0
      ? trimmedQuestion
      : [
          ...safeHistory.map((turn) => ({
            type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
            content: [{type: 'text' as const, text: turn.text}],
          })),
          {
            type: 'user_input' as const,
            content: [{type: 'text' as const, text: trimmedQuestion}],
          },
        ];

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input,
      system_instruction: buildSystemInstruction(context),
      store: false,
    });
    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Empty response received from AI model.');
    }
    return text;
  } catch (err) {
    const mapped = classifyError(err);
    const error = new Error(mapped.message);
    (error as Error & {statusCode?: number}).statusCode = mapped.status;
    throw error;
  }
}
