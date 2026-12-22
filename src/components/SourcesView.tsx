import {useState, type FormEvent} from 'react';
import {Plus, RefreshCw, Trash2, Unlink} from 'lucide-react';
import type {DashboardSnapshot, SourceType} from '../types';

interface SourcesViewProps {
  data: DashboardSnapshot;
  onConnectTelegram: (botToken: string, chatId: string) => Promise<void>;
  onUpdateChatId: (chatId: string) => Promise<void>;
  onDisconnectTelegram: () => Promise<void>;
  onPollNow: () => Promise<void>;
  onAddSource: (identifier: string, title: string, sourceType: SourceType) => Promise<void>;
  onToggleSource: (id: number, enabled: boolean) => Promise<void>;
  onDeleteSource: (id: number) => Promise<void>;
}

export function SourcesView({
  data,
  onConnectTelegram,
  onUpdateChatId,
  onDisconnectTelegram,
  onPollNow,
  onAddSource,
  onToggleSource,
  onDeleteSource,
}: SourcesViewProps) {
  const [botToken, setBotToken] = useState('');
  const [chatId, setChatId] = useState(data.telegram.chatId);
  const [identifier, setIdentifier] = useState('');
  const [title, setTitle] = useState('');
  const [sourceType, setSourceType] = useState<SourceType>('channel');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{kind: 'ok' | 'err'; text: string} | null>(null);

  async function handleConnect(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy('connect');
    try {
      await onConnectTelegram(botToken.trim(), chatId.trim());
      setBotToken('');
      setMessage({kind: 'ok', text: 'Telegram bot verified and encrypted in SQLite.'});
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to connect Telegram bot.',
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveChatId() {
    setMessage(null);
    setBusy('chatid');
    try {
      await onUpdateChatId(chatId.trim());
      setMessage({kind: 'ok', text: 'Morning report Chat ID updated.'});
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to save Chat ID.',
      });
    } finally {
      setBusy(null);
    }
  }

  async function handlePoll() {
    setMessage(null);
    setBusy('poll');
    try {
      await onPollNow();
      setMessage({kind: 'ok', text: 'Checked authorized Telegram updates.'});
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Polling failed.',
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleAddSource(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (!identifier.trim()) return;
    setBusy('source');
    try {
      await onAddSource(identifier.trim(), title.trim(), sourceType);
      setIdentifier('');
      setTitle('');
      setMessage({kind: 'ok', text: 'Authorized source added to monitoring list.'});
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to add source.',
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-8 max-w-4xl">
      {message && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            message.kind === 'ok'
              ? 'border-[#16A34A]/40 bg-[#16A34A]/10 text-[#86EFAC]'
              : 'border-[#DC2626]/40 bg-[#DC2626]/10 text-[#FCA5A5]'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Telegram Bot Connection */}
      <section className="rounded-xl border border-[#1E293B] bg-[#111822] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#F1F5F9]">Telegram API connection</h2>
            <p className="mt-1 text-sm text-[#94A3B8] leading-relaxed">
              Connect a bot token from @BotFather to deliver morning reports and monitor groups or channels where the bot has authorized access. Tokens are encrypted with AES-256-GCM on the server and never sent back to the browser.
            </p>
          </div>
          {data.telegram.configured && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePoll}
                disabled={busy === 'poll'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1A2433] transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy === 'poll' ? 'animate-spin' : ''}`} />
                Poll now
              </button>
              {data.telegram.source === 'dashboard' && (
                <button
                  type="button"
                  onClick={() => onDisconnectTelegram()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] px-3 py-2 text-xs font-medium text-[#FCA5A5] hover:bg-[#1A2433] transition-colors whitespace-nowrap"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-b border-[#1E293B] py-4 text-xs">
          <div>
            <span className="text-[#94A3B8]">Status</span>
            <p className="mt-1 font-medium text-[#F1F5F9]">
              {data.telegram.configured
                ? `Connected (${data.telegram.source === 'env' ? 'environment secret' : 'encrypted SQLite'})`
                : 'Not connected'}
            </p>
          </div>
          <div>
            <span className="text-[#94A3B8]">Bot account</span>
            <p className="mt-1 font-mono text-[#F1F5F9]">
              {data.telegram.botUsername
                ? `@${data.telegram.botUsername}`
                : data.telegram.maskedToken || 'None'}
            </p>
          </div>
          <div>
            <span className="text-[#94A3B8]">Last poll</span>
            <p className="mt-1 font-mono text-[#F1F5F9] tabular-nums">
              {data.telegram.lastPollAt
                ? new Date(data.telegram.lastPollAt).toLocaleTimeString()
                : 'Never'}
            </p>
          </div>
        </div>

        {data.telegram.lastPollError && (
          <p className="text-xs text-[#FCA5A5]">Last poll error: {data.telegram.lastPollError}</p>
        )}

        <form onSubmit={handleConnect} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="tg-token" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Bot token (from @BotFather)
            </label>
            <input
              id="tg-token"
              type="password"
              value={botToken}
              onChange={(e) => setBotToken(e.target.value)}
              placeholder={
                data.telegram.configured
                  ? `Saved: ${data.telegram.maskedToken} (enter new token to replace)`
                  : '123456789:AAH...'
              }
              autoComplete="off"
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm font-mono text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="tg-chat" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Your Telegram Chat ID (morning reports)
            </label>
            <div className="flex gap-2">
              <input
                id="tg-chat"
                type="text"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="e.g. 123456789"
                className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm font-mono text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
              />
              {data.telegram.configured && !botToken.trim() && (
                <button
                  type="button"
                  onClick={handleSaveChatId}
                  disabled={busy === 'chatid'}
                  className="rounded-lg border border-[#1E293B] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1A2433] whitespace-nowrap shrink-0"
                >
                  Save ID
                </button>
              )}
            </div>
          </div>

          <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-[#64748B]">
              Need to monitor groups you joined without adding a bot? Use the Telethon mode inside the 24/7 Python Worker tab.
            </p>
            <button
              type="submit"
              disabled={busy === 'connect' || !botToken.trim()}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {busy === 'connect' ? 'Verifying...' : 'Verify and connect bot'}
            </button>
          </div>
        </form>
      </section>

      {/* Monitored Groups & Channels */}
      <section className="rounded-xl border border-[#1E293B] bg-[#111822] p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-[#F1F5F9]">Authorized groups & channels</h2>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Only add Telegram groups and channels where your account or bot has authorized access.
          </p>
        </div>

        <form onSubmit={handleAddSource} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            type="text"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="@channel_username or -1001234567890"
            aria-label="Telegram group or channel identifier"
            className="sm:col-span-5 rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm font-mono text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Display label (optional)"
            aria-label="Display label"
            className="sm:col-span-3 rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
          />
          <select
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value as SourceType)}
            aria-label="Source type"
            className="sm:col-span-2 rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
          >
            <option value="channel">Channel</option>
            <option value="group">Group</option>
          </select>
          <button
            type="submit"
            disabled={busy === 'source' || !identifier.trim()}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </button>
        </form>

        {data.sources.length === 0 ? (
          <div className="border-t border-[#1E293B] pt-6 text-center text-xs text-[#94A3B8]">
            No authorized sources added yet. Add a group or channel above to start monitoring during your night window.
          </div>
        ) : (
          <div className="overflow-x-auto border-t border-[#1E293B]">
            <table className="w-full text-left border-collapse min-w-[540px]">
              <thead>
                <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3 pr-4">Label & identifier</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Last checked</th>
                  <th className="py-3 pl-4 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] text-sm">
                {data.sources.map((src) => (
                  <tr key={src.id} className="hover:bg-[#16202E]/50">
                    <td className="py-3 pr-4">
                      <div className="font-medium text-[#F1F5F9]">{src.title}</div>
                      <div className="text-xs font-mono text-[#94A3B8]">{src.identifier}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#CBD5E1] capitalize">{src.sourceType}</td>
                    <td className="py-3 px-4 text-xs font-mono text-[#94A3B8] tabular-nums">
                      {src.lastCheckedAt ? new Date(src.lastCheckedAt).toLocaleString() : 'Waiting'}
                    </td>
                    <td className="py-3 pl-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleSource(src.id, !src.enabled)}
                          className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                            src.enabled
                              ? 'border-[#16A34A]/40 text-[#86EFAC] hover:bg-[#16A34A]/10'
                              : 'border-[#1E293B] text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          {src.enabled ? 'Active' : 'Paused'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSource(src.id)}
                          aria-label={`Remove ${src.title}`}
                          className="rounded-md p-1.5 text-[#94A3B8] hover:bg-[#1E293B] hover:text-[#F87171] transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
