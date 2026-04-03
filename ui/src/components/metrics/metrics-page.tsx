import { useState, useEffect } from 'react';
import {
  fetchMetricsSummary,
  fetchMetricsFailures,
  type MetricsSummaryRow,
  type MetricsFailureRow,
} from '../../api/admin-client';

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}

function formatDuration(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${ms}ms`;
}

function successRateColor(rate: number): string {
  if (rate >= 95) return 'text-green-400';
  if (rate >= 90) return 'text-accent';
  return 'text-red-400';
}

function failureBarColor(category: string | null): string {
  if (category === 'provider_error') return 'bg-red-400';
  if (category === 'timeout') return 'bg-accent';
  if (category === 'tool_error') return 'bg-text-secondary';
  return 'bg-text-muted';
}

function failureCountColor(category: string | null): string {
  if (category === 'provider_error') return 'text-red-400';
  if (category === 'timeout') return 'text-accent';
  return 'text-text-secondary';
}

export default function MetricsPage() {
  const [summary, setSummary] = useState<MetricsSummaryRow[]>([]);
  const [failures, setFailures] = useState<MetricsFailureRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetchMetricsSummary(30),
      fetchMetricsFailures(7),
    ])
      .then(([s, f]) => {
        setSummary(s.summary);
        setFailures(f.failures);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const totalRuns = summary.reduce((s, r) => s + r.runCount, 0);
  const totalTokens = summary.reduce((s, r) => s + r.totalTokens, 0);
  const totalSuccesses = summary.reduce((s, r) => s + r.successCount, 0);
  const totalFailures = summary.reduce((s, r) => s + r.failureCount, 0);
  const overallSuccessRate = totalRuns > 0 ? Math.round((totalSuccesses / totalRuns) * 1000) / 10 : 0;
  const avgDuration = totalRuns > 0
    ? Math.round(summary.reduce((s, r) => s + r.avgDurationMs * r.runCount, 0) / totalRuns)
    : 0;
  const maxFailures = failures.length > 0 ? Math.max(...failures.map((f) => f.occurrences)) : 1;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <span className="font-pixel text-xs text-text-muted animate-pulse">Loading metrics...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-64">
        <span className="font-pixel text-xs text-red-400">Error: {error}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Title row */}
      <div className="flex items-center justify-between">
        <h2 className="font-pixel text-xs sm:text-sm text-accent tracking-wider uppercase">
          Metrics Overview
        </h2>
        <span className="font-pixel text-[7px] sm:text-[8px] text-text-muted tracking-wide uppercase">
          Last 30 days
        </span>
      </div>

      {/* Summary cards — 2x2 on mobile, 4 across on desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricCard
          label="Total Runs"
          value={totalRuns.toLocaleString()}
          valueColor="text-accent"
        />
        <MetricCard
          label="Success Rate"
          value={`${overallSuccessRate}%`}
          valueColor={successRateColor(overallSuccessRate)}
          sub={`${totalFailures} failures`}
        />
        <MetricCard
          label="Total Tokens"
          value={formatTokens(totalTokens)}
          valueColor="text-accent"
        />
        <MetricCard
          label="Avg Duration"
          value={formatDuration(avgDuration)}
          valueColor="text-accent"
        />
      </div>

      {/* Bottom section — stacked on mobile/tablet, side-by-side on desktop */}
      <div className="flex flex-col xl:flex-row gap-4 sm:gap-4">
        {/* Agent breakdown table */}
        <div className="flex-1 border border-border bg-bg-elevated rounded-sm p-4 sm:p-5">
          <h3 className="font-pixel text-[8px] sm:text-[9px] text-accent tracking-wide uppercase mb-4">
            Per-Agent Breakdown
          </h3>

          {summary.length === 0 ? (
            <p className="font-pixel text-[7px] text-text-muted">No execution data yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-bg-primary">
                    <th className="font-pixel text-[6px] sm:text-[7px] text-text-muted tracking-wide text-left px-2 sm:px-3 py-2 uppercase">Agent</th>
                    <th className="font-pixel text-[6px] sm:text-[7px] text-text-muted tracking-wide text-right px-2 sm:px-3 py-2 uppercase">Runs</th>
                    <th className="font-pixel text-[6px] sm:text-[7px] text-text-muted tracking-wide text-right px-2 sm:px-3 py-2 uppercase">Success</th>
                    <th className="font-pixel text-[6px] sm:text-[7px] text-text-muted tracking-wide text-right px-2 sm:px-3 py-2 uppercase hidden sm:table-cell">Tokens</th>
                    <th className="font-pixel text-[6px] sm:text-[7px] text-text-muted tracking-wide text-right px-2 sm:px-3 py-2 uppercase hidden md:table-cell">Avg ms</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.map((row) => (
                    <tr key={row.definitionId} className="border-t border-border">
                      <td className="font-pixel text-[7px] sm:text-[8px] text-text-secondary px-2 sm:px-3 py-2">{row.definitionName}</td>
                      <td className="font-pixel text-[7px] sm:text-[8px] text-text-secondary text-right px-2 sm:px-3 py-2">{row.runCount}</td>
                      <td className={`font-pixel text-[7px] sm:text-[8px] text-right px-2 sm:px-3 py-2 ${successRateColor(row.successRate)}`}>
                        {row.successRate}%
                      </td>
                      <td className="font-pixel text-[7px] sm:text-[8px] text-text-secondary text-right px-2 sm:px-3 py-2 hidden sm:table-cell">
                        {formatTokens(row.totalTokens)}
                      </td>
                      <td className="font-pixel text-[7px] sm:text-[8px] text-text-secondary text-right px-2 sm:px-3 py-2 hidden md:table-cell">
                        {row.avgDurationMs.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Failure taxonomy */}
        <div className="xl:w-[340px] border border-border bg-bg-elevated rounded-sm p-4 sm:p-5">
          <h3 className="font-pixel text-[8px] sm:text-[9px] text-accent tracking-wide uppercase mb-1">
            Failure Taxonomy
          </h3>
          <p className="font-pixel text-[6px] sm:text-[7px] text-text-muted tracking-wide uppercase mb-4">
            Last 7 days
          </p>

          {failures.length === 0 ? (
            <p className="font-pixel text-[7px] text-text-muted">No failures recorded.</p>
          ) : (
            <div className="flex flex-col gap-0">
              {failures.map((f, i) => (
                <div
                  key={f.errorCategory ?? i}
                  className={`flex items-center gap-3 py-3 ${i < failures.length - 1 ? 'border-b border-border' : ''}`}
                >
                  {/* Bar */}
                  <div className="w-20 sm:w-24 h-1.5 bg-bg-primary rounded-sm overflow-hidden shrink-0">
                    <div
                      className={`h-full rounded-sm ${failureBarColor(f.errorCategory)}`}
                      style={{ width: `${(f.occurrences / maxFailures) * 100}%` }}
                    />
                  </div>
                  {/* Label */}
                  <span className="font-pixel text-[7px] text-text-secondary uppercase tracking-wide flex-1">
                    {(f.errorCategory ?? f.stopReason ?? 'unknown').replace(/_/g, ' ')}
                  </span>
                  {/* Count */}
                  <span className={`font-pixel text-[9px] sm:text-[10px] ${failureCountColor(f.errorCategory)}`}>
                    {f.occurrences}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  valueColor = 'text-accent',
  sub,
}: {
  label: string;
  value: string;
  valueColor?: string;
  sub?: string;
}) {
  return (
    <div className="border border-border bg-bg-elevated rounded-sm p-3 sm:p-5 flex flex-col gap-1 sm:gap-2">
      <span className="font-pixel text-[5px] sm:text-[7px] text-text-muted tracking-wide uppercase">
        {label}
      </span>
      <span className={`font-pixel text-base sm:text-xl ${valueColor}`}>
        {value}
      </span>
      {sub && (
        <span className="font-pixel text-[5px] sm:text-[6px] text-text-muted tracking-wide uppercase">
          {sub}
        </span>
      )}
    </div>
  );
}
