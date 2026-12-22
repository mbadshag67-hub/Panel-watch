import {useEffect, useRef, useState, type FormEvent} from 'react';
import {Copy, RotateCcw, Send} from 'lucide-react';
import {api, ApiError} from '../api';
import type {AssistantTurn} from '../types';

const STARTER_PROMPTS = [
  'Telegram bot connect nahi ho raha — kaise fix karun?',
  'How do I get my Chat ID and StringSession step by step?',
  'Why is a panel labeled Reported working instead of verified?',
  'How do I keep the Python worker running 24/7 on Render or Docker?',
];

export function AssistantView() {
  const [turns, setTurns] = useState<AssistantTurn[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({behavior: 'smooth', block: 'end'});
  }, [turns, busy]);

  async function sendQuestion(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || busy) return;

    setError('');
    setQuestion('');
    const historySnapshot = turns;
    setTurns((prev) => [...prev, {role: 'user', text: trimmed}]);
    setBusy(true);

    try {
      const res = await api.askAssistant(trimmed, historySnapshot);
      setTurns((prev) => [...prev, {role: 'assistant', text: res.reply}]);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reach the problem solver right now. Please try again.'
      );
      setTurns(historySnapshot);
      setQuestion(trimmed);
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion(question);
  }

  async function handleCopy(text: string, idx: number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      setCopiedIdx(null);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#F1F5F9]">Problem Solver AI</h2>
          <p className="mt-1 text-sm text-[#94A3B8] leading-relaxed">
            Describe any setup, Telegram connection, scheduling, deployment, or post-analysis issue in English, Hindi, Urdu, or Hinglish to get step-by-step troubleshooting.
          </p>
        </div>

        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setTurns([]);
              setError('');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1A2433] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            New conversation
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#FCA5A5]"
        >
          {error}
        </div>
      )}

      {/* Conversation Surface */}
      <section className="rounded-xl border border-[#1E293B] bg-[#111822] flex flex-col min-h-[420px] max-h-[620px]">
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {turns.length === 0 ? (
            <div className="h-full flex flex-col justify-center items-start gap-4 py-6">
              <div>
                <p className="text-sm font-medium text-[#F1F5F9]">What problem can I help solve?</p>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  Uses your live PanelWatch status (counts, schedule, and connection state without secrets) to give accurate steps. Never paste bot tokens, passwords, or API keys here.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendQuestion(prompt)}
                    className="text-left rounded-lg border border-[#1E293B] bg-[#0B1017] px-3.5 py-3 text-xs text-[#CBD5E1] hover:border-[#38BDF8]/50 hover:text-white transition-colors leading-relaxed"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div className="text-xs text-[#64748B] mb-1">
                  {turn.role === 'user' ? 'You' : 'Problem Solver'}
                </div>
                <div
                  className={`max-w-[90%] sm:max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                    turn.role === 'user'
                      ? 'bg-[#2563EB]/20 border border-[#38BDF8]/30 text-[#F1F5F9]'
                      : 'bg-[#0B1017] border border-[#1E293B] text-[#E2E8F0]'
                  }`}
                >
                  {turn.text}
                </div>
                {turn.role === 'assistant' && (
                  <button
                    type="button"
                    onClick={() => void handleCopy(turn.text, idx)}
                    className="mt-1.5 inline-flex items-center gap-1 text-xs text-[#64748B] hover:text-[#CBD5E1] transition-colors"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    {copiedIdx === idx ? 'Copied' : 'Copy answer'}
                  </button>
                )}
              </div>
            ))
          )}

          {busy && (
            <div className="flex flex-col items-start">
              <div className="text-xs text-[#64748B] mb-1">Problem Solver</div>
              <div className="rounded-xl border border-[#1E293B] bg-[#0B1017] px-4 py-3 text-xs text-[#94A3B8]">
                Analyzing your problem and preparing steps...
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="border-t border-[#1E293B] p-4 flex flex-col sm:flex-row gap-3 bg-[#0E141E] rounded-b-xl"
        >
          <textarea
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendQuestion(question);
              }
            }}
            placeholder="Describe your error or question (e.g., 'Morning report Telegram pe send nahi ho rahi')..."
            aria-label="Describe your problem"
            maxLength={2000}
            className="flex-1 rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none resize-none"
          />
          <button
            type="submit"
            disabled={busy || !question.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 self-end sm:self-stretch"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {busy ? 'Solving...' : 'Solve'}
          </button>
        </form>
      </section>
    </div>
  );
}
