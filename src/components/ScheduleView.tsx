import {useState, type FormEvent} from 'react';
import {Pause, Play} from 'lucide-react';
import type {DashboardSnapshot, ScheduleConfig} from '../types';

interface ScheduleViewProps {
  data: DashboardSnapshot;
  onSaveSchedule: (config: ScheduleConfig) => Promise<void>;
  onTogglePause: (paused: boolean) => Promise<void>;
}

const DAYS = [
  {key: 'mon', label: 'Mon'},
  {key: 'tue', label: 'Tue'},
  {key: 'wed', label: 'Wed'},
  {key: 'thu', label: 'Thu'},
  {key: 'fri', label: 'Fri'},
  {key: 'sat', label: 'Sat'},
  {key: 'sun', label: 'Sun'},
];

const TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'Asia/Dhaka',
  'Asia/Karachi',
  'Asia/Jakarta',
  'Asia/Manila',
  'Asia/Dubai',
  'Europe/London',
  'America/Sao_Paulo',
  'America/New_York',
];

export function ScheduleView({data, onSaveSchedule, onTogglePause}: ScheduleViewProps) {
  const [form, setForm] = useState<ScheduleConfig>(data.schedule);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{kind: 'ok' | 'err'; text: string} | null>(null);

  function toggleDay(day: string) {
    setForm((prev) => {
      const exists = prev.monitorDays.includes(day);
      const nextDays = exists
        ? prev.monitorDays.filter((d) => d !== day)
        : [...prev.monitorDays, day];
      return {...prev, monitorDays: nextDays};
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (form.monitorDays.length === 0) {
      setFeedback({kind: 'err', text: 'Select at least one monitoring day.'});
      return;
    }
    setSaving(true);
    try {
      await onSaveSchedule(form);
      setFeedback({kind: 'ok', text: 'Night schedule and morning report time saved.'});
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to save schedule.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <section className="rounded-xl border border-[#1E293B] bg-[#111822] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#F1F5F9]">Monitoring state</h2>
          <p className="mt-1 text-sm text-[#94A3B8]">
            {data.schedule.paused
              ? 'Automatic monitoring and scheduled morning reports are currently paused.'
              : data.runtime.withinNightWindow
                ? 'Currently inside your scheduled night window — checking authorized sources automatically.'
                : `Active schedule armed. Local server time (${data.schedule.timezone}): ${data.runtime.localTime}.`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onTogglePause(!data.schedule.paused)}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            data.schedule.paused
              ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
              : 'border border-[#1E293B] text-[#F1F5F9] hover:bg-[#1A2433]'
          }`}
        >
          {data.schedule.paused ? (
            <>
              <Play className="h-3.5 w-3.5" aria-hidden="true" /> Resume monitoring
            </>
          ) : (
            <>
              <Pause className="h-3.5 w-3.5" aria-hidden="true" /> Pause monitoring
            </>
          )}
        </button>
      </section>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === 'ok'
              ? 'border-[#16A34A]/40 bg-[#16A34A]/10 text-[#86EFAC]'
              : 'border-[#DC2626]/40 bg-[#DC2626]/10 text-[#FCA5A5]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-[#1E293B] bg-[#111822] p-6 space-y-6"
      >
        <div>
          <h3 className="text-base font-semibold text-[#F1F5F9]">Night monitoring window</h3>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Overnight windows that cross midnight (for example 23:00 to 06:00) are handled automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="sch-start" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Start time
            </label>
            <input
              id="sch-start"
              type="time"
              value={form.startTime}
              onChange={(e) => setForm({...form, startTime: e.target.value})}
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm font-mono tabular-nums text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sch-end" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              End time
            </label>
            <input
              id="sch-end"
              type="time"
              value={form.endTime}
              onChange={(e) => setForm({...form, endTime: e.target.value})}
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm font-mono tabular-nums text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sch-report" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Morning report time
            </label>
            <input
              id="sch-report"
              type="time"
              value={form.morningReportTime}
              onChange={(e) => setForm({...form, morningReportTime: e.target.value})}
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm font-mono tabular-nums text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-[#CBD5E1] mb-2">Monitoring days</span>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((day) => {
              const active = form.monitorDays.includes(day.key);
              return (
                <button
                  key={day.key}
                  type="button"
                  onClick={() => toggleDay(day.key)}
                  className={`min-w-[48px] rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[#38BDF8]/60 bg-[#2563EB]/20 text-[#F1F5F9]'
                      : 'border-[#1E293B] bg-[#0B1017] text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {day.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="sch-tz" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Timezone
            </label>
            <select
              id="sch-tz"
              value={form.timezone}
              onChange={(e) => setForm({...form, timezone: e.target.value})}
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sch-interval" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Check interval (seconds)
            </label>
            <input
              id="sch-interval"
              type="number"
              min={20}
              max={600}
              value={form.pollIntervalSeconds}
              onChange={(e) =>
                setForm({...form, pollIntervalSeconds: Number(e.target.value) || 45})
              }
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2.5 text-sm font-mono tabular-nums text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-[#1E293B]">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#2563EB] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {saving ? 'Saving...' : 'Save schedule'}
          </button>
        </div>
      </form>
    </div>
  );
}
