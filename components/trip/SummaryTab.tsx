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
  formatSignedCurrency,
} from '@/lib/client/format';
import type { MemberRow, StopRow, TripRow } from '@/lib/api/types';

// Strictly non-semantic palette (never red or teal)
const CATEGORY_PALETTE = [
  '#F2B134',
  '#7C9EB2',
  '#9D8CA1',
  '#C88D55',
  '#6B8E78',
  '#B89B72',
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
      .map(([category, minor], idx) => ({
        category: category.charAt(0).toUpperCase() + category.slice(1),
        minor,
        pct: Math.round((minor / total) * 100),
        color: CATEGORY_PALETTE[idx % CATEGORY_PALETTE.length],
      }));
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
    const lines: string[] = [
      `${trip.name} (${trip.origin} → ${trip.destination})`,
      `Total: ${formatCurrency(summary.totalCostMinor, trip.currency)}`,
      '',
      'Members:',
      ...members.map((m) => {
        const b = summary.balances[m.id];
        if (!b) return `- ${m.name}: 0`;
        return `- ${m.name}: Paid ${formatCurrency(b.paidMinor, trip.currency)}, Share ${formatCurrency(b.consumedMinor, trip.currency)}, Net ${formatSignedCurrency(b.netMinor, trip.currency)}`;
      }),
      '',
      'Settlement:',
      ...(summary.settlements.length === 0
        ? ['All settled.']
        : summary.settlements.map(
            (s) =>
              `- ${memberNameById.get(s.from) ?? s.from} → ${memberNameById.get(s.to) ?? s.to} ${formatCurrency(s.amountMinor, trip.currency)}`,
          )),
    ];
    navigator.clipboard?.writeText(lines.join('\n'));
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2500);
    showToast('success', 'Summary copied to clipboard.');
  }

  if (summaryError && !summary) {
    return (
      <Card>
        <CardContent className="py-6 space-y-3">
          <p className="text-sm text-[var(--red)]">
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
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  const routeRecap = stops.map((s) => s.name).join(' → ');

  return (
    <div className="space-y-5">
      {/* Hero total + status */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <p className="font-money text-3xl font-bold text-[var(--text)]">
                {formatCurrency(summary.totalCostMinor, trip.currency)}
              </p>
              <p className="font-money text-xs text-[var(--muted)]">
                {formatCurrency(summary.perDayAverageMinor, trip.currency)} per day
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={handleShareSummary}>
              {copiedSummary ? 'Copied' : 'Share summary'}
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
            {isClosed ? (
              <p className="font-money text-xs text-[var(--muted)]">
                Closed · {formatDateShort(trip.end_date)}
              </p>
            ) : (
              <p className="text-xs text-[var(--accent)]">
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
                >
                  Reopen
                </Button>
              ) : (
                <Button
                  variant="danger-outline"
                  size="sm"
                  onClick={() => setConfirmCloseOpen(true)}
                >
                  Close trip
                </Button>
              ))}
          </div>
        </CardContent>
      </Card>

      {/* Highlights: Top spender & Biggest expense */}
      {(summary.topSpender || summary.biggestExpense) && (
        <div className="flex flex-wrap gap-2">
          {summary.topSpender && (
            <Chip className="cursor-default">
              <span className="text-[var(--muted)]">Top spender:</span>
              <span className="text-[var(--text)]">{summary.topSpender.name}</span>
              <AmountText
                amountMinor={summary.topSpender.paidMinor}
                currency={trip.currency}
                className="text-xs"
              />
            </Chip>
          )}
          {summary.biggestExpense && (
            <Chip className="cursor-default">
              <span className="text-[var(--muted)]">Biggest expense:</span>
              <span className="text-[var(--text)]">
                {summary.biggestExpense.title}
              </span>
              <AmountText
                amountMinor={summary.biggestExpense.amountMinor}
                currency={trip.currency}
                className="text-xs"
              />
            </Chip>
          )}
        </div>
      )}

      {/* Route recap line */}
      {routeRecap && (
        <p className="text-xs text-[var(--muted)]">
          {routeRecap} · <span className="font-money">{summary.travelHours}h travel</span>
        </p>
      )}

      {/* Compact non-interactive settlement list */}
      <Card>
        <CardHeader>
          <CardTitle>Settlement</CardTitle>
          <span className="font-money text-xs text-[var(--muted)]">
            {summary.settlements.length}{' '}
            {summary.settlements.length === 1 ? 'transfer' : 'transfers'} to settle everyone
          </span>
        </CardHeader>
        <CardContent className="py-2">
          {summary.settlements.length === 0 ? (
            <p className="py-2 text-sm text-[var(--muted)]">All settled.</p>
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
      <Card>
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
            return (
              <div
                key={m.id}
                className="px-4 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={m.name} seed={m.id} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text)] truncate">
                      {m.name}
                    </p>
                    <p className="font-money text-xs text-[var(--muted)]">
                      Paid {formatCurrency(b.paidMinor, trip.currency)} · Share{' '}
                      {formatCurrency(b.consumedMinor, trip.currency)}
                    </p>
                  </div>
                </div>
                <AmountText
                  amountMinor={b.netMinor}
                  currency={trip.currency}
                  signed
                  colored
                  className="text-sm font-bold shrink-0"
                />
              </div>
            );
          })}
        </div>
      </Card>

      {/* Category stacked horizontal bar + legend */}
      <Card>
        <CardHeader>
          <CardTitle>Categories</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {categoryRows.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">No expenses yet.</p>
          ) : (
            <>
              <div className="h-3 w-full rounded-full overflow-hidden flex bg-[var(--bg)]">
                {categoryRows.map((row) => (
                  <div
                    key={row.category}
                    style={{
                      width: `${row.pct}%`,
                      backgroundColor: row.color,
                    }}
                    title={`${row.category}: ${row.pct}%`}
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {categoryRows.map((row) => (
                  <div
                    key={row.category}
                    className="flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: row.color }}
                      />
                      <span className="text-[var(--text)]">{row.category}</span>
                    </div>
                    <span className="font-money text-[var(--muted)]">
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
              {dayTrendData.length === 0 ? (
                <p className="py-10 text-center text-xs text-[var(--muted)]">
                  No daily spending data yet.
                </p>
              ) : (
                <div className="h-56 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={dayTrendData}>
                      <CartesianGrid
                        strokeDasharray="2 2"
                        stroke="#252B36"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 11, fill: '#A3A9B5' }}
                        axisLine={{ stroke: '#252B36' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#A3A9B5' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#171C25',
                          borderColor: '#252B36',
                          color: '#ECE8DF',
                          fontSize: '12px',
                        }}
                      />
                      <Bar
                        dataKey="amount"
                        name={`Spent (${trip.currency})`}
                        fill="#F2B134"
                        radius={[3, 3, 0, 0]}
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
              {paidVsShareData.length === 0 ? (
                <p className="py-10 text-center text-xs text-[var(--muted)]">
                  No member data yet.
                </p>
              ) : (
                <div className="h-56 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={paidVsShareData}>
                      <CartesianGrid
                        strokeDasharray="2 2"
                        stroke="#252B36"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 11, fill: '#A3A9B5' }}
                        axisLine={{ stroke: '#252B36' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#A3A9B5' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#171C25',
                          borderColor: '#252B36',
                          color: '#ECE8DF',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px', color: '#A3A9B5' }} />
                      <Bar
                        dataKey="Paid"
                        fill="#F2B134"
                        radius={[3, 3, 0, 0]}
                      />
                      <Bar
                        dataKey="Share"
                        fill="#7C9EB2"
                        radius={[3, 3, 0, 0]}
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
