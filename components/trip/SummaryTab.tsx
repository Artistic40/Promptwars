'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AmountText,
  Avatar,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Chip,
  ConfirmSheet,
  SettlementRow,
  Skeleton,
} from '@/components/ui';
import { getCurrencyDecimals } from '@/lib/money';
import { apiFetch, type SummaryPayload } from '@/lib/client/api';
import {
  formatCurrency,
  formatDateShort,
} from '@/lib/client/format';
import {
  buildShareableSummaryText,
  formatMemberJourney,
} from '@/lib/client/journey';
import type { MemberRow, StopRow, TripRow } from '@/lib/api/types';

// Derived chart tones via CSS variables + SVG pattern IDs for non-colour distinction
const CATEGORY_STYLES = [
  { color: 'var(--chart-1)', patternId: 'pat-hatch' },
  { color: 'var(--chart-2)', patternId: 'pat-dots' },
  { color: 'var(--chart-3)', patternId: 'pat-stripe' },
  { color: 'var(--chart-4)', patternId: 'pat-cross' },
  { color: 'var(--chart-5)', patternId: 'pat-vert' },
  { color: 'var(--chart-2)', patternId: 'pat-hatch' },
];

export function SummaryTab({
  trip,
  currentMember,
  members,
  stops,
  summary,
  summaryError,
  memberId,
  onRefresh,
  showToast,
}: {
  trip: TripRow;
  currentMember: MemberRow;
  members: MemberRow[];
  stops: StopRow[];
  summary: SummaryPayload | undefined;
  summaryError: unknown;
  memberId: string;
  onRefresh: () => Promise<void>;
  showToast: (type: 'success' | 'error', text: string) => void;
}) {
  const isAdmin = currentMember.role === 'admin';
  const isClosed = trip.status === 'closed';
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const memberNameById = useMemo(
    () => new Map(members.map((m) => [m.id, m.name])),
    [members],
  );

  const categoryRows = useMemo(() => {
    if (!summary || summary.totalCostMinor <= 0) return [];
    const total = summary.totalCostMinor;
    return Object.entries(summary.categoryBreakdownMinor)
      .filter(([, minor]) => minor > 0)
      .map(([category, minor], idx) => {
        const style = CATEGORY_STYLES[idx % CATEGORY_STYLES.length];
        return {
          category: category.charAt(0).toUpperCase() + category.slice(1),
          minor,
          pct: Math.round((minor / total) * 100),
          color: style.color,
          patternId: style.patternId,
        };
      });
  }, [summary]);

  const chartScale = 10 ** getCurrencyDecimals(trip.currency);

  const dayTrendData = useMemo(() => {
    if (!summary) return [];
    return summary.dayWiseTrend.map((d) => ({
      date: formatDateShort(d.date),
      amount: d.totalMinor / chartScale,
    }));
  }, [summary, chartScale]);

  const paidVsShareData = useMemo(() => {
    if (!summary) return [];
    return members.map((m) => ({
      name: m.name,
      Paid: (summary.perPersonPaidMinor[m.id] ?? 0) / chartScale,
      Share: (summary.perPersonConsumedMinor[m.id] ?? 0) / chartScale,
    }));
  }, [summary, members, chartScale]);

  async function handleCloseTrip() {
    setStatusLoading(true);
    try {
      await apiFetch(
        `/api/trips/${trip.id}/close`,
        { method: 'POST' },
        memberId,
      );
      setConfirmCloseOpen(false);
      await onRefresh();
      showToast('success', 'Trip closed. Settlements are locked.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not close trip. Try again.',
      );
    } finally {
      setStatusLoading(false);
    }
  }

  async function handleReopenTrip() {
    setStatusLoading(true);
    try {
      await apiFetch(
        `/api/trips/${trip.id}/reopen`,
        { method: 'POST' },
        memberId,
      );
      await onRefresh();
      showToast('success', 'Trip reopened for editing.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not reopen trip. Try again.',
      );
    } finally {
      setStatusLoading(false);
    }
  }

  function handleShareSummary() {
    if (!summary) return;
    const text = buildShareableSummaryText({ trip, members, stops, summary });
    navigator.clipboard?.writeText(text);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2500);
    showToast('success', 'Summary copied to clipboard.');
  }

  if (summaryError && !summary) {
    return (
      <Card>
        <CardContent className="py-6 space-y-3">
          <p className="text-[16px] text-[var(--negative-text)]">
            Could not load trip summary. Retry in a moment.
          </p>
          <Button size="sm" onClick={() => onRefresh()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!summary) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  if (summary.expenseCount === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center space-y-1">
          <p className="text-[16px] font-bold text-[var(--ink)]">
            Nothing to show yet. Add an expense to see the breakdown.
          </p>
        </CardContent>
      </Card>
    );
  }

  const routeRecap = stops.map((s) => s.name).join(' → ');

  return (
    <div className="space-y-5">
      {/* Hero total on --accent */}
      <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--accent)] text-[var(--accent-ink)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="tabular-amount text-[32px] sm:text-[36px] leading-tight font-bold">
              {formatCurrency(summary.totalCostMinor, trip.currency)}
            </p>
            <p className="tabular-amount text-[14px] font-medium opacity-85">
              {formatCurrency(summary.perDayAverageMinor, trip.currency)} per day
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleShareSummary}
            className="whitespace-nowrap !bg-[var(--surface)] !text-[var(--ink)] !border-[var(--border-strong)]"
          >
            {copiedSummary ? 'Copied' : 'Share summary'}
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--accent-ink)]/15">
          {isClosed ? (
            <p className="tabular-amount text-[14px] font-medium text-[var(--accent-ink)] opacity-85">
              Closed · {formatDateShort(trip.end_date)}
            </p>
          ) : (
            <p className="text-[14px] font-medium text-[var(--accent-ink)]">
              Draft · updates until the trip is closed
            </p>
          )}

          {isAdmin &&
            (isClosed ? (
              <Button
                variant="secondary"
                size="sm"
                loading={statusLoading}
                onClick={handleReopenTrip}
                className="!bg-[var(--surface)]"
              >
                Reopen
              </Button>
            ) : (
              <Button
                variant="danger-outline"
                size="sm"
                onClick={() => setConfirmCloseOpen(true)}
                className="!bg-[var(--surface)]"
              >
                Close trip
              </Button>
            ))}
        </div>
      </div>

      {/* Info stat chips on --blue */}
      {(summary.topSpender || summary.biggestExpense) && (
        <div className="flex flex-wrap gap-2">
          {summary.topSpender && (
            <Chip tone="blue" className="cursor-default">
              <span className="text-[var(--muted)]">Top spender:</span>
              <span className="text-[var(--ink)] font-bold">
                {summary.topSpender.name}
              </span>
              <AmountText
                amountMinor={summary.topSpender.paidMinor}
                currency={trip.currency}
                className="text-[14px]"
              />
            </Chip>
          )}
          {summary.biggestExpense && (
            <Chip tone="blue" className="cursor-default">
              <span className="text-[var(--muted)]">Biggest expense:</span>
              <span className="text-[var(--ink)] font-bold">
                {summary.biggestExpense.title}
              </span>
              <AmountText
                amountMinor={summary.biggestExpense.amountMinor}
                currency={trip.currency}
                className="text-[14px]"
              />
            </Chip>
          )}
        </div>
      )}

      {/* Route recap line */}
      {routeRecap && (
        <p className="text-[14px] font-medium text-[var(--muted)]">
          {routeRecap} ·{' '}
          <span className="tabular-amount">{summary.travelHours}h travel</span>
        </p>
      )}

      {/* Compact non-interactive settlement list */}
      <Card>
        <CardHeader className="flex-col items-start sm:flex-row sm:items-center">
          <CardTitle>Settlement</CardTitle>
          <span className="tabular-amount text-[14px] font-medium text-[var(--muted)]">
            {summary.settlements.length}{' '}
            {summary.settlements.length === 1 ? 'transfer' : 'transfers'} to settle everyone
          </span>
        </CardHeader>
        <CardContent className="py-2">
          {summary.settlements.length === 0 ? (
            <p className="py-2 text-[16px] text-[var(--muted)]">All settled.</p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {summary.settlements.map((s, idx) => (
                <SettlementRow
                  key={`${s.from}-${s.to}-${idx}`}
                  compact
                  fromName={memberNameById.get(s.from) ?? s.from}
                  toName={memberNameById.get(s.to) ?? s.to}
                  amountMinor={s.amountMinor}
                  currency={trip.currency}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Per-member recap rows */}
      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Members</CardTitle>
        </CardHeader>
        <div className="divide-y divide-[var(--border)]">
          {members.map((m) => {
            const b = summary.balances[m.id] ?? {
              paidMinor: 0,
              consumedMinor: 0,
              netMinor: 0,
            };
            const isOwed = b.netMinor > 0;
            return (
              <div
                key={m.id}
                className={`px-5 py-3 flex items-center justify-between gap-3 ${
                  isOwed ? 'bg-[var(--green)]' : 'bg-[var(--surface)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={m.name} seed={m.id} size="sm" />
                  <div className="min-w-0">
                    <p className="text-[16px] font-bold text-[var(--ink)] truncate">
                      {m.name}
                    </p>
                    <p className="tabular-amount text-[14px] font-medium text-[var(--muted)]">
                      Paid {formatCurrency(b.paidMinor, trip.currency)} ·{' '}
                      <span className="whitespace-nowrap">
                        Share {formatCurrency(b.consumedMinor, trip.currency)}
                      </span>
                    </p>
                  </div>
                </div>
                <AmountText
                  amountMinor={b.netMinor}
                  currency={trip.currency}
                  signed
                  colored
                  className="text-[16px] shrink-0"
                />
              </div>
            );
          })}
        </div>
      </Card>

      {stops.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Journey</CardTitle>
          </CardHeader>
          <div className="divide-y divide-[var(--border)]">
            {members.map((m) => {
              const journey = formatMemberJourney(m, stops);
              if (!journey) return null;
              return (
                <div
                  key={m.id}
                  className="px-5 py-2.5 flex items-center justify-between gap-3 bg-[var(--surface)]"
                >
                  <span className="text-[15px] font-medium text-[var(--ink)] truncate">
                    {m.name}
                  </span>
                  <span className="text-[14px] font-medium text-[var(--muted)] shrink-0">
                    {journey}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Category stacked bar with SVG hatch/dot/stripe patterns */}
      <Card>
        <CardHeader>
          <CardTitle>Categories</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {categoryRows.length === 0 ? (
            <p className="text-[14px] text-[var(--muted)]">No expenses yet.</p>
          ) : (
            <>
              <svg
                className="h-4 w-full rounded-[var(--radius-pill)] overflow-hidden block"
                role="img"
                aria-label="Category breakdown"
              >
                <defs>
                  <pattern id="pat-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <rect width="6" height="6" fill="var(--chart-1)" />
                    <line x1="0" y1="0" x2="0" y2="6" stroke="var(--surface)" strokeWidth="1.5" strokeOpacity="0.45" />
                  </pattern>
                  <pattern id="pat-dots" width="6" height="6" patternUnits="userSpaceOnUse">
                    <rect width="6" height="6" fill="var(--chart-2)" />
                    <circle cx="3" cy="3" r="1.2" fill="var(--ink)" fillOpacity="0.35" />
                  </pattern>
                  <pattern id="pat-stripe" width="6" height="6" patternUnits="userSpaceOnUse">
                    <rect width="6" height="6" fill="var(--chart-3)" />
                    <line x1="0" y1="3" x2="6" y2="3" stroke="var(--ink)" strokeWidth="1.2" strokeOpacity="0.28" />
                  </pattern>
                  <pattern id="pat-cross" width="6" height="6" patternUnits="userSpaceOnUse">
                    <rect width="6" height="6" fill="var(--chart-4)" />
                    <path d="M0 0L6 6M6 0L0 6" stroke="var(--ink)" strokeWidth="1" strokeOpacity="0.25" />
                  </pattern>
                  <pattern id="pat-vert" width="6" height="6" patternUnits="userSpaceOnUse">
                    <rect width="6" height="6" fill="var(--chart-5)" />
                    <line x1="3" y1="0" x2="3" y2="6" stroke="var(--surface)" strokeWidth="1.5" strokeOpacity="0.4" />
                  </pattern>
                </defs>
                {(() => {
                  let offset = 0;
                  return categoryRows.map((row) => {
                    const x = `${offset}%`;
                    const w = `${row.pct}%`;
                    offset += row.pct;
                    return (
                      <rect
                        key={row.category}
                        x={x}
                        y="0"
                        width={w}
                        height="100%"
                        fill={`url(#${row.patternId})`}
                      />
                    );
                  });
                })()}
              </svg>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {categoryRows.map((row) => (
                  <div
                    key={row.category}
                    className="flex items-center justify-between text-[14px]"
                  >
                    <div className="flex items-center gap-2">
                      <svg className="h-3.5 w-3.5 rounded-[4px] shrink-0 border border-[var(--border)]">
                        <rect width="100%" height="100%" fill={`url(#${row.patternId})`} />
                      </svg>
                      <span className="font-medium text-[var(--ink)]">{row.category}</span>
                    </div>
                    <span className="tabular-amount font-medium text-[var(--muted)]">
                      {formatCurrency(row.minor, trip.currency)} ({row.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Day-wise & Paid vs Share charts */}
      {mounted && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Day-wise Spending</CardTitle>
            </CardHeader>
            <CardContent>
              {summary.expenseCount === 0 ? (
                <p className="py-10 text-center text-[14px] text-[var(--muted)]">
                  No spending data yet.
                </p>
              ) : (
                <div className="h-56 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={dayTrendData}>
                      <defs>
                        <pattern id="bar-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                          <rect width="6" height="6" fill="var(--chart-1)" />
                          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--surface)" strokeWidth="1.5" strokeOpacity="0.35" />
                        </pattern>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="2 2"
                        stroke="var(--border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 14, fill: 'var(--muted)' }}
                        axisLine={{ stroke: 'var(--border)' }}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, (dataMax: number) => Math.ceil(dataMax * 1.15)]}
                        tick={{ fontSize: 14, fill: 'var(--muted)' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--surface)',
                          borderColor: 'var(--border)',
                          color: 'var(--ink)',
                          fontSize: '14px',
                        }}
                      />
                      <Bar
                        dataKey="amount"
                        name={`Spent (${trip.currency})`}
                        fill="url(#bar-hatch)"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Paid vs Share</CardTitle>
            </CardHeader>
            <CardContent>
              {summary.expenseCount === 0 ? (
                <p className="py-10 text-center text-[14px] text-[var(--muted)]">
                  No member data yet.
                </p>
              ) : (
                <div className="h-56 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={paidVsShareData}>
                      <defs>
                        <pattern id="paid-pat" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                          <rect width="6" height="6" fill="var(--chart-1)" />
                          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--surface)" strokeWidth="1.5" strokeOpacity="0.35" />
                        </pattern>
                        <pattern id="share-pat" width="6" height="6" patternUnits="userSpaceOnUse">
                          <rect width="6" height="6" fill="var(--chart-2)" />
                          <circle cx="3" cy="3" r="1.2" fill="var(--ink)" fillOpacity="0.35" />
                        </pattern>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="2 2"
                        stroke="var(--border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 14, fill: 'var(--muted)' }}
                        axisLine={{ stroke: 'var(--border)' }}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, (dataMax: number) => Math.ceil(dataMax * 1.15)]}
                        tick={{ fontSize: 14, fill: 'var(--muted)' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--surface)',
                          borderColor: 'var(--border)',
                          color: 'var(--ink)',
                          fontSize: '14px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '14px', color: 'var(--muted)' }} />
                      <Bar
                        dataKey="Paid"
                        fill="url(#paid-pat)"
                        radius={[6, 6, 0, 0]}
                      />
                      <Bar
                        dataKey="Share"
                        fill="url(#share-pat)"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Confirm close trip sheet */}
      <ConfirmSheet
        open={confirmCloseOpen}
        onClose={() => setConfirmCloseOpen(false)}
        onConfirm={handleCloseTrip}
        title="Close this trip?"
        message="No more expenses can be added. Settlements lock."
        confirmLabel="Close trip"
        loading={statusLoading}
      />
    </div>
  );
}
