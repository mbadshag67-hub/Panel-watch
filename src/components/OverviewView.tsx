import {useMemo, useState} from 'react';
import {
  AlertTriangle,
  ExternalLink,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type {
  DashboardSnapshot,
  EvidenceTier,
  NavView,
  PanelDetection,
  RiskLevel,
  StatusClaim,
} from '../types';

interface OverviewViewProps {
  data: DashboardSnapshot;
  onNavigate: (view: NavView) => void;
  onVerifyRequest: (detection: PanelDetection) => void;
  onDeleteDetection: (id: number) => void;
}

type ScopeTab = 'all' | 'new' | 'warnings' | 'duplicates';
type SearchField = 'all' | 'panel' | 'source' | 'excerpt' | 'warnings';
type SortOrder = 'newest' | 'oldest' | 'name' | 'risk';

const STATUS_LABELS: Record<StatusClaim, string> = {
  reported_working: 'Reported working',
  patched: 'Patched / detected',
  expired: 'Expired',
  unverified: 'Unverified',
};

const TIER_LABELS: Record<EvidenceTier, string> = {
  user_reported_claim: 'User-reported claim',
  automated_heuristic: 'Automated heuristic',
  manually_verified: 'Manually verified',
};

const RISK_PRIORITY: Record<RiskLevel, number> = {
  scam_warning: 3,
  suspicious: 2,
  clean: 1,
};

function safeHref(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function statusTextColor(detection: PanelDetection): string {
  if (detection.evidenceTier === 'manually_verified' && detection.statusClaim === 'reported_working') {
    return 'text-[#4ADE80]';
  }
  if (detection.statusClaim === 'patched' || detection.statusClaim === 'expired') {
    return 'text-[#F87171]';
  }
  if (detection.statusClaim === 'reported_working') {
    return 'text-[#FBBF24]';
  }
  return 'text-[#94A3B8]';
}

export function OverviewView({
  data,
  onNavigate,
  onVerifyRequest,
  onDeleteDetection,
}: OverviewViewProps) {
  const [scope, setScope] = useState<ScopeTab>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | StatusClaim>('all');
  const [tierFilter, setTierFilter] = useState<'all' | EvidenceTier>('all');
  const [searchField, setSearchField] = useState<SearchField>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [search, setSearch] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(true);

  const counts = useMemo(() => {
    const statuses: Record<StatusClaim, number> = {
      reported_working: 0,
      patched: 0,
      expired: 0,
      unverified: 0,
    };
    const tiers: Record<EvidenceTier, number> = {
      user_reported_claim: 0,
      automated_heuristic: 0,
      manually_verified: 0,
    };
    let unique = 0;
    let duplicates = 0;
    let warnings = 0;

    for (const d of data.detections) {
      statuses[d.statusClaim] += 1;
      tiers[d.evidenceTier] += 1;
      if (d.isDuplicate) duplicates += 1;
      else unique += 1;
      if (d.riskLevel !== 'clean' || d.blockedFiles.length > 0) warnings += 1;
    }

    return {statuses, tiers, unique, duplicates, warnings};
  }, [data.detections]);

  const filteredDetections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = data.detections.filter((d) => {
      if (scope === 'new' && d.isDuplicate) return false;
      if (scope === 'duplicates' && !d.isDuplicate) return false;
      if (scope === 'warnings' && d.riskLevel === 'clean' && d.blockedFiles.length === 0) {
        return false;
      }
      if (statusFilter !== 'all' && d.statusClaim !== statusFilter) return false;
      if (tierFilter !== 'all' && d.evidenceTier !== tierFilter) return false;
      if (!q) return true;

      if (searchField === 'panel') {
        return d.panelName.toLowerCase().includes(q) || d.version.toLowerCase().includes(q);
      }
      if (searchField === 'source') {
        return (
          d.sourceTitle.toLowerCase().includes(q) ||
          d.sourceIdentifier.toLowerCase().includes(q) ||
          d.postLink.toLowerCase().includes(q)
        );
      }
      if (searchField === 'excerpt') {
        return (
          d.rawExcerpt.toLowerCase().includes(q) ||
          d.verificationNote.toLowerCase().includes(q)
        );
      }
      if (searchField === 'warnings') {
        return (
          d.riskReasons.some((r) => r.toLowerCase().includes(q)) ||
          d.blockedFiles.some((f) => f.toLowerCase().includes(q)) ||
          d.riskLevel.toLowerCase().includes(q)
        );
      }

      return (
        d.panelName.toLowerCase().includes(q) ||
        d.version.toLowerCase().includes(q) ||
        d.sourceTitle.toLowerCase().includes(q) ||
        d.sourceIdentifier.toLowerCase().includes(q) ||
        d.rawExcerpt.toLowerCase().includes(q) ||
        d.verificationNote.toLowerCase().includes(q) ||
        d.riskReasons.some((r) => r.toLowerCase().includes(q)) ||
        d.blockedFiles.some((f) => f.toLowerCase().includes(q))
      );
    });

    const sorted = [...matched];
    sorted.sort((a, b) => {
      if (sortOrder === 'oldest') {
        return Date.parse(a.publishedAt) - Date.parse(b.publishedAt);
      }
      if (sortOrder === 'name') {
        return a.panelName.localeCompare(b.panelName);
      }
      if (sortOrder === 'risk') {
        const diff = RISK_PRIORITY[b.riskLevel] - RISK_PRIORITY[a.riskLevel];
        if (diff !== 0) return diff;
        const blockedDiff = b.blockedFiles.length - a.blockedFiles.length;
        if (blockedDiff !== 0) return blockedDiff;
      }
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    });
    return sorted;
  }, [data.detections, scope, statusFilter, tierFilter, searchField, search, sortOrder]);

  const hasActiveFilters =
    scope !== 'all' ||
    statusFilter !== 'all' ||
    tierFilter !== 'all' ||
    searchField !== 'all' ||
    sortOrder !== 'newest' ||
    search.trim().length > 0;

  function resetFilters() {
    setScope('all');
    setStatusFilter('all');
    setTierFilter('all');
    setSearchField('all');
    setSortOrder('newest');
    setSearch('');
  }

  const scopeTabs: Array<{key: ScopeTab; label: string; count: number}> = [
    {key: 'all', label: 'All', count: data.detections.length},
    {key: 'new', label: 'New', count: counts.unique},
    {key: 'warnings', label: 'Warnings', count: counts.warnings},
    {key: 'duplicates', label: 'Duplicates', count: counts.duplicates},
  ];

  const windowState = data.schedule.paused
    ? 'Paused'
    : data.runtime.withinNightWindow
      ? 'Active night window'
      : 'Waiting for schedule';

  return (
    <div className="space-y-8">
      {/* KPI Summary Strip — single-level hairline separated grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-[#1E293B] rounded-xl bg-[#111822] divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#94A3B8]">Detected panel posts</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#F1F5F9] tabular-nums">
            {data.stats.totalDetections}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            {data.stats.uniqueCount} unique · {data.stats.duplicateCount} duplicates
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#94A3B8]">Reported working claims</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#FBBF24] tabular-nums">
            {data.stats.reportedWorkingCount}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Unverified unless reviewed</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#94A3B8]">Suspicious & scam alerts</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#F87171] tabular-nums">
            {data.stats.suspiciousCount}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            {data.stats.patchedOrExpiredCount} patched or expired
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#94A3B8]">Blocked files</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#F1F5F9] tabular-nums">
            {data.stats.blockedFilesCount}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Never downloaded or run</p>
        </div>
      </section>

      {/* Operational Readiness Summary */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pb-2 border-b border-[#1E293B]">
        <div>
          <p className="text-xs font-medium text-[#94A3B8]">Telegram connection</p>
          <p className="mt-1.5 text-sm font-semibold text-[#F1F5F9]">
            {data.telegram.configured
              ? `Connected${data.telegram.botUsername ? ` (@${data.telegram.botUsername})` : ''}`
              : 'Not connected'}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {data.telegram.configured
              ? data.telegram.chatId
                ? `Morning report target: ${data.telegram.chatId}`
                : 'Add your Chat ID to deliver morning reports.'
              : 'Connect a Telegram bot token in Sources & Connection.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('sources')}
            className="mt-2.5 text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] transition-colors whitespace-nowrap"
          >
            Manage Telegram connection
          </button>
        </div>

        <div>
          <p className="text-xs font-medium text-[#94A3B8]">Night monitoring schedule</p>
          <p className="mt-1.5 text-sm font-semibold text-[#F1F5F9]">{windowState}</p>
          <p className="mt-1 text-xs text-[#64748B] font-mono tabular-nums">
            {data.schedule.startTime}–{data.schedule.endTime} · Report {data.schedule.morningReportTime} ({data.schedule.timezone})
          </p>
          <button
            type="button"
            onClick={() => onNavigate('schedule')}
            className="mt-2.5 text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] transition-colors whitespace-nowrap"
          >
            Configure night schedule
          </button>
        </div>

        <div>
          <p className="text-xs font-medium text-[#94A3B8]">Authorized sources</p>
          <p className="mt-1.5 text-sm font-semibold text-[#F1F5F9] tabular-nums">
            {data.stats.enabledSourcesCount} active of {data.stats.sourcesCount} added
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Local clock: <span className="font-mono tabular-nums">{data.runtime.localTime}</span> · {data.runtime.localDate}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('python')}
            className="mt-2.5 text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] transition-colors whitespace-nowrap"
          >
            24/7 Python cloud setup
          </button>
        </div>
      </section>

      {/* Detections Table & Advanced Filter Controls */}
      <section className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#F1F5F9]">Detected panels</h2>
            <p className="text-xs text-[#94A3B8] mt-0.5 tabular-nums">
              Showing {filteredDetections.length} of {data.detections.length} entries · Post claims stay user-reported until reviewed with evidence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#111822] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1A2433] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {showAdvanced ? 'Hide filters' : 'Advanced filters'}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] px-3 py-2 text-xs font-medium text-[#94A3B8] hover:bg-[#1A2433] hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Search + Quick Scope Controls */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#111822] border border-[#1E293B] w-fit">
            {scopeTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setScope(tab.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  scope === tab.key
                    ? 'bg-[#1E293B] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 xl:max-w-xl">
            <div className="relative flex-1">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  searchField === 'panel'
                    ? 'Search panel name or version...'
                    : searchField === 'source'
                      ? 'Search channel title, @handle, or link...'
                      : searchField === 'excerpt'
                        ? 'Search post text or review notes...'
                        : searchField === 'warnings'
                          ? 'Search scam reason or blocked file...'
                          : 'Search panel, version, source, excerpt, or warnings...'
                }
                aria-label="Search detected panels"
                className="w-full rounded-lg border border-[#1E293B] bg-[#111822] pl-9 pr-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#38BDF8] focus:outline-none"
              />
            </div>
            <select
              value={searchField}
              onChange={(e) => setSearchField(e.target.value as SearchField)}
              aria-label="Search field scope"
              className="rounded-lg border border-[#1E293B] bg-[#111822] px-3 py-2 text-xs text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none sm:w-40 shrink-0"
            >
              <option value="all">All fields</option>
              <option value="panel">Panel & version</option>
              <option value="source">Source & link</option>
              <option value="excerpt">Excerpt & notes</option>
              <option value="warnings">Warnings & files</option>
            </select>
          </div>
        </div>

        {/* Status Claim, Evidence Tier & Sort Bar */}
        {showAdvanced && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-[#1E293B] bg-[#111822] p-4">
            <div>
              <label htmlFor="filter-status-claim" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Status claim
              </label>
              <select
                id="filter-status-claim"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | StatusClaim)}
                className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
              >
                <option value="all">All status claims ({data.detections.length})</option>
                <option value="reported_working">
                  Reported working ({counts.statuses.reported_working})
                </option>
                <option value="patched">Patched / detected ({counts.statuses.patched})</option>
                <option value="expired">Expired ({counts.statuses.expired})</option>
                <option value="unverified">Unverified ({counts.statuses.unverified})</option>
              </select>
            </div>

            <div>
              <label htmlFor="filter-evidence-tier" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Evidence tier
              </label>
              <select
                id="filter-evidence-tier"
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value as 'all' | EvidenceTier)}
                className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
              >
                <option value="all">All evidence tiers ({data.detections.length})</option>
                <option value="user_reported_claim">
                  User-reported claim ({counts.tiers.user_reported_claim})
                </option>
                <option value="automated_heuristic">
                  Automated heuristic ({counts.tiers.automated_heuristic})
                </option>
                <option value="manually_verified">
                  Manually verified ({counts.tiers.manually_verified})
                </option>
              </select>
            </div>

            <div>
              <label htmlFor="filter-sort-order" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Sort by
              </label>
              <select
                id="filter-sort-order"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                className="w-full rounded-lg border border-[#1E293B] bg-[#0B1017] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
              >
                <option value="newest">Newest published first</option>
                <option value="oldest">Oldest published first</option>
                <option value="name">Panel name (A–Z)</option>
                <option value="risk">Highest risk warning first</option>
              </select>
            </div>
          </div>
        )}

        {/* Active Filter Summary Line (unboxed text) */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#94A3B8]">
            <span className="font-medium text-[#CBD5E1]">Active filters:</span>
            {scope !== 'all' && <span>Scope: {scope}</span>}
            {statusFilter !== 'all' && (
              <>
                <span aria-hidden="true">·</span>
                <span>Status: {STATUS_LABELS[statusFilter]}</span>
              </>
            )}
            {tierFilter !== 'all' && (
              <>
                <span aria-hidden="true">·</span>
                <span>Evidence: {TIER_LABELS[tierFilter]}</span>
              </>
            )}
            {search.trim() && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Search ({searchField}): &ldquo;{search.trim()}&rdquo;
                </span>
              </>
            )}
            {sortOrder !== 'newest' && (
              <>
                <span aria-hidden="true">·</span>
                <span>Sort: {sortOrder}</span>
              </>
            )}
          </div>
        )}

        {filteredDetections.length === 0 ? (
          <div className="rounded-xl border border-[#1E293B] bg-[#111822] px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#F1F5F9]">
              {data.detections.length === 0
                ? 'No panel detections recorded yet'
                : 'No entries match your active filters'}
            </p>
            <p className="mt-1.5 text-xs text-[#94A3B8] max-w-md mx-auto leading-relaxed">
              {data.detections.length === 0
                ? 'Connect your Telegram bot and add authorized groups or channels, or test the post detector safely with sample text in the Analyzer.'
                : 'Try adjusting status claim, evidence tier, search scope, or reset all filters.'}
            </p>
            {data.detections.length === 0 ? (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('sources')}
                  className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap"
                >
                  Connect Telegram
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('analyzer')}
                  className="rounded-lg border border-[#1E293B] px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1A2433] transition-colors whitespace-nowrap"
                >
                  Test post analyzer
                </button>
              </div>
            ) : (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1A2433] transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset all filters
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#1E293B] bg-[#111822]">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-[#1E293B] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3 px-4">Panel & version</th>
                  <th className="py-3 px-4">Source & published</th>
                  <th className="py-3 px-4">Status claim & evidence</th>
                  <th className="py-3 px-4">Safety review</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] text-sm">
                {filteredDetections.map((item) => {
                  const link = safeHref(item.postLink);
                  return (
                    <tr key={item.id} className="hover:bg-[#16202E]/60 transition-colors align-top">
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[#F1F5F9]">{item.panelName}</div>
                        <div className="mt-0.5 text-xs text-[#94A3B8] font-mono tabular-nums">
                          {item.version}
                          {' · '}
                          {item.isDuplicate ? `Duplicate of #${item.duplicateOfId}` : 'New'}
                          {item.origin === 'analyzer_test' ? ' · Analyzer test' : ''}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="text-[#E2E8F0]">{item.sourceTitle}</div>
                        <div className="mt-0.5 text-xs text-[#94A3B8] tabular-nums">
                          {item.sourceIdentifier} · {formatTimestamp(item.publishedAt)}
                        </div>
                        {link && (
                          <a
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-xs text-[#38BDF8] hover:text-[#7DD3FC]"
                          >
                            View post <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className={`text-xs font-medium ${statusTextColor(item)}`}>
                          {STATUS_LABELS[item.statusClaim]}
                        </div>
                        <div className="mt-0.5 text-xs text-[#94A3B8]">
                          {TIER_LABELS[item.evidenceTier]}
                        </div>
                        {item.verificationNote && (
                          <div className="mt-1 text-xs text-[#CBD5E1] max-w-xs">
                            Note: {item.verificationNote}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        {item.riskLevel === 'clean' && item.blockedFiles.length === 0 ? (
                          <span className="text-xs text-[#94A3B8]">No flags detected</span>
                        ) : (
                          <div className="space-y-1 max-w-xs">
                            <div className="flex items-center gap-1.5 text-xs font-medium text-[#F87171]">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              {item.riskLevel === 'scam_warning'
                                ? 'Possible scam warning'
                                : 'Suspicious link or claim'}
                            </div>
                            {item.riskReasons.slice(0, 2).map((reason, idx) => (
                              <div key={idx} className="text-xs text-[#94A3B8]">
                                {reason}
                              </div>
                            ))}
                            {item.blockedFiles.length > 0 && (
                              <div className="text-xs text-[#FBBF24]">
                                {item.blockedFiles.length} file(s) blocked (not downloaded)
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onVerifyRequest(item)}
                            title="Review evidence status"
                            className="inline-flex items-center gap-1 rounded-md border border-[#1E293B] px-2.5 py-1.5 text-xs text-[#CBD5E1] hover:bg-[#1E293B] hover:text-white transition-colors"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Review
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteDetection(item.id)}
                            aria-label={`Delete detection ${item.panelName}`}
                            className="rounded-md p-1.5 text-[#94A3B8] hover:bg-[#1E293B] hover:text-[#F87171] transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
