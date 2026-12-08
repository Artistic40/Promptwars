'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Modal,
  Skeleton,
} from '@/components/ui';
import { apiFetch, type SummaryPayload } from '@/lib/client/api';
import {
  formatCurrency,
  formatDateShort,
  formatSignedCurrency,
} from '@/lib/client/format';
import type { MemberRow, TripRow } from '@/lib/api/types';

// Strictly uses the printed-timetable palette
const CATEGORY_COLORS = [
  '#1F4D3A',
  '#C4572B',
  '#2E7D4F',
  '#1B2430',
  '#6B7280',
  '#8C7A5B',
];

export function SummaryTab({
  trip,
  currentMember,
  members,
  summary,
  summaryError,
  memberId,
  onRefresh,
  showToast,
}: {
  trip: TripRow;
  currentMember: MemberRow;
  members: MemberRow[];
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

  const categoryChartData = useMemo(() => {
    if (!summary) return [];
    return Object.entries(summary.categoryBreakdownMinor)
      .filter(([, minor]) => minor > 0)
      .map(([category, minor]) => ({
        name: category.charAt(0).toUpperCase() + category.slice(1),
        value: minor / 100,
      }));
  }, [summary]);

  const dayTrendData = useMemo(() => {
    if (!summary) return [];
    return summary.dayWiseTrend.map((d) => ({
      date: formatDateShort(d.date),
      amount: d.totalMinor / 100,
    }));
  }, [summary]);

  const paidVsConsumedData = useMemo(() => {
    if (!summary) return [];
    return members.map((m) => ({
      name: m.name,
      Paid: (summary.perPersonPaidMinor[m.id] ?? 0) / 100,
      Consumed: (summary.perPersonConsumedMinor[m.id] ?? 0) / 100,
    }));
  }, [summary, members]);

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
      showToast('success', 'Trip closed. Final summary is locked.');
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
      `${trip.name} (${trip.origin} to ${trip.destination})`,
      `Total Trip Cost: ${formatCurrency(summary.totalCostMinor, trip.currency)}`,
      '',
      'Per-Person Breakdown:',
      ...members.map((m) => {
        const b = summary.balances[m.id];
        if (!b) return `- ${m.name}: 0`;
        return `- ${m.name}: Paid ${formatCurrency(b.paidMinor, trip.currency)}, Consumed ${formatCurrency(b.consumedMinor, trip.currency)}, Net ${formatSignedCurrency(b.netMinor, trip.currency)}`;
      }),
      '',
      'Settlement Plan:',
      ...(summary.settlements.length === 0
        ? ['All settled.']
        : summary.settlements.map(
            (s) =>
              `- FROM ${memberNameById.get(s.from) ?? s.from} TO ${memberNameById.get(s.to) ?? s.to}: ${formatCurrency(s.amountMinor, trip.currency)}`,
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
          <p className="text-[14px] text-[var(--color-negative)]">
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
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Admin controls */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-rule)] pb-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="font-serif text-[20px] font-semibold text-[var(--text-ink)]">
              {isClosed ? 'Final Trip Summary' : 'Trip Summary'}
            </h2>
            <Badge variant={isClosed ? 'success' : 'warning'}>
              {isClosed ? 'Final' : 'Preview'}
            </Badge>
          </div>
          <p className="text-[12px] text-[var(--text-muted)]">
            {isClosed
              ? 'Route and expense edits are locked.'
              : 'Close the trip when everyone is done adding expenses.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={handleShareSummary}>
            {copiedSummary ? 'Copied' : 'Share summary'}
          </Button>

          {isAdmin &&
            (isClosed ? (
              <Button
                variant="secondary"
                size="sm"
                loading={statusLoading}
                onClick={handleReopenTrip}
              >
                Reopen trip
              </Button>
            ) : (
              <Button size="sm" onClick={() => setConfirmCloseOpen(true)}>
                Close trip
              </Button>
            ))}
        </div>
      </div>

      {/* Total cost strip */}
      <Card>
        <CardContent className="p-4 flex items-baseline justify-between gap-4">
          <div>
            <p className="text-[12px] uppercase tracking-wider text-[var(--text-muted)]">
              Total Trip Cost
            </p>
            <p className="font-money text-[28px] font-semibold text-[var(--text-ink)] mt-0.5">
              {formatCurrency(summary.totalCostMinor, trip.currency)}
            </p>
          </div>
          <div className="text-right text-[12px] text-[var(--text-muted)]">
            <p className="font-money">{members.length} members</p>
            <p>
              {formatDateShort(trip.start_date)} – {formatDateShort(trip.end_date)}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Ticket-stub Settlement Plan */}
      <div className="space-y-2">
        <h3 className="font-serif text-[20px] font-semibold text-[var(--text-ink)]">
          Settlement Plan
        </h3>
        {summary.settlements.length === 0 ? (
          <EmptyState
            title="No settlements needed"
            description="Every member has a net balance of 0."
          />
        ) : (
          <div className="space-y-2">
            {summary.settlements.map((s, idx) => (
              <div
                key={`${s.from}-${s.to}-${idx}`}
                className="flex items-center justify-between gap-3 rounded-[8px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 py-3"
              >
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[14px]">
                  <span>
                    <span className="text-[12px] uppercase tracking-wider text-[var(--text-muted)] mr-1.5">
                      FROM
                    </span>
                    <span className="font-semibold text-[var(--text-ink)]">
                      {memberNameById.get(s.from) ?? s.from}
                    </span>
                  </span>
                  <span>
                    <span className="text-[12px] uppercase tracking-wider text-[var(--text-muted)] mr-1.5">
                      TO
                    </span>
                    <span className="font-semibold text-[var(--text-ink)]">
                      {memberNameById.get(s.to) ?? s.to}
                    </span>
                  </span>
                </div>
                <div className="border-l border-dashed border-[var(--border-rule)] pl-4 shrink-0">
                  <span className="font-money text-[20px] font-semibold text-[var(--color-primary)]">
                    {formatCurrency(s.amountMinor, trip.currency)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Per-person table */}
      <Card>
        <CardHeader>
          <CardTitle>Per-Person Breakdown</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead>
              <tr className="border-b border-[var(--border-rule)] text-left text-[12px] uppercase tracking-wider text-[var(--text-muted)]">
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 text-right font-medium">Paid</th>
                <th className="px-4 py-2.5 text-right font-medium">Consumed</th>
                <th className="px-4 py-2.5 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-rule)]">
              {members.map((m) => {
                const b = summary.balances[m.id] ?? {
                  paidMinor: 0,
                  consumedMinor: 0,
                  netMinor: 0,
                };
                return (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-medium text-[var(--text-ink)]">
                      {m.name}
                    </td>
                    <td className="px-4 py-3 text-right font-money text-[var(--text-ink)]">
                      {formatCurrency(b.paidMinor, trip.currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-money text-[var(--text-ink)]">
                      {formatCurrency(b.consumedMinor, trip.currency)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-money font-semibold ${
                        b.netMinor > 0
                          ? 'text-[var(--color-positive)]'
                          : b.netMinor < 0
                            ? 'text-[var(--color-negative)]'
                            : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {formatSignedCurrency(b.netMinor, trip.currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Charts */}
      {mounted && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Category Donut */}
          <Card>
            <CardHeader>
              <CardTitle>Spending by Category</CardTitle>
            </CardHeader>
            <CardContent>
              {categoryChartData.length === 0 ? (
                <p className="py-12 text-center text-[12px] text-[var(--text-muted)]">
                  No expenses to chart yet.
                </p>
              ) : (
                <div className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <PieChart>
                      <Pie
                        data={categoryChartData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={52}
                        outerRadius={80}
                        paddingAngle={1}
                        stroke="#FFFDF8"
                        strokeWidth={1}
                      >
                        {categoryChartData.map((_, i) => (
                          <Cell
                            key={i}
                            fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px', color: '#6B7280' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Day-wise spending */}
          <Card>
            <CardHeader>
              <CardTitle>Day-wise Spending</CardTitle>
            </CardHeader>
            <CardContent>
              {dayTrendData.length === 0 ? (
                <p className="py-12 text-center text-[12px] text-[var(--text-muted)]">
                  No daily spending data yet.
                </p>
              ) : (
                <div className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={dayTrendData}>
                      <CartesianGrid strokeDasharray="2 2" stroke="#D9D2C3" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 12, fill: '#6B7280' }}
                        axisLine={{ stroke: '#D9D2C3' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 12, fill: '#6B7280' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip />
                      <Bar
                        dataKey="amount"
                        name={`Spent (${trip.currency})`}
                        fill="#1F4D3A"
                        radius={[3, 3, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Paid vs Consumed grouped bar */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Paid vs Consumed</CardTitle>
            </CardHeader>
            <CardContent>
              {paidVsConsumedData.length === 0 ? (
                <p className="py-12 text-center text-[12px] text-[var(--text-muted)]">
                  No member data yet.
                </p>
              ) : (
                <div className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={paidVsConsumedData}>
                      <CartesianGrid strokeDasharray="2 2" stroke="#D9D2C3" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 12, fill: '#6B7280' }}
                        axisLine={{ stroke: '#D9D2C3' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 12, fill: '#6B7280' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px', color: '#6B7280' }} />
                      <Bar
                        dataKey="Paid"
                        fill="#1F4D3A"
                        radius={[3, 3, 0, 0]}
                      />
                      <Bar
                        dataKey="Consumed"
                        fill="#C4572B"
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

      {/* Confirm close trip modal */}
      <Modal
        open={confirmCloseOpen}
        onClose={() => setConfirmCloseOpen(false)}
        title="Close this trip?"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-[14px] text-[var(--text-muted)]">
            Closing the trip locks all route stops and expenses so the settlement plan stays fixed. You can reopen it later if needed.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setConfirmCloseOpen(false)}
            >
              Cancel
            </Button>
            <Button loading={statusLoading} onClick={handleCloseTrip}>
              Confirm close trip
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
