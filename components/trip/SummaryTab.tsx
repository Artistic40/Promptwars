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
  ArrowRight,
  Check,
  CheckCircle2,
  Lock,
  Share2,
  Unlock,
} from 'lucide-react';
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

const CATEGORY_COLORS = [
  '#4f46e5',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#64748b',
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
        minor,
      }));
  }, [summary]);

  const dayTrendData = useMemo(() => {
    if (!summary) return [];
    return summary.dayWiseTrend.map((d) => ({
      date: formatDateShort(d.date),
      amount: d.totalMinor / 100,
      minor: d.totalMinor,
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
        err instanceof Error ? err.message : 'Could not close trip.',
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
        err instanceof Error ? err.message : 'Could not reopen trip.',
      );
    } finally {
      setStatusLoading(false);
    }
  }

  function handleShareSummary() {
    if (!summary) return;
    const lines: string[] = [
      `${trip.name} (${trip.origin} → ${trip.destination})`,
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
        ? ['All settled up!']
        : summary.settlements.map(
            (s) =>
              `- ${memberNameById.get(s.from) ?? s.from} pays ${memberNameById.get(s.to) ?? s.to} ${formatCurrency(s.amountMinor, trip.currency)}`,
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
        <CardContent className="py-8 text-center space-y-3">
          <p className="text-sm text-rose-600">Could not load trip summary.</p>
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
      {/* Status & Admin controls banner */}
      <Card className={isClosed ? 'border-emerald-200 bg-emerald-50/40' : ''}>
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                {isClosed ? 'Final End-of-Trip Summary' : 'Live Trip Summary'}
              </h2>
              <Badge variant={isClosed ? 'success' : 'warning'}>
                {isClosed ? 'Final' : 'Preview'}
              </Badge>
            </div>
            <p className="text-xs text-slate-600">
              {isClosed
                ? 'This trip is closed. Expenses and route edits are locked.'
                : 'Trip is still open. Close the trip when everyone is done adding expenses.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleShareSummary}>
              {copiedSummary ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" /> Share summary
                </>
              )}
            </Button>

            {isAdmin &&
              (isClosed ? (
                <Button
                  variant="secondary"
                  size="sm"
                  loading={statusLoading}
                  onClick={handleReopenTrip}
                >
                  <Unlock className="h-3.5 w-3.5" />
                  Reopen trip
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => setConfirmCloseOpen(true)}
                >
                  <Lock className="h-3.5 w-3.5" />
                  Close trip
                </Button>
              ))}
          </div>
        </CardContent>
      </Card>

      {/* Total cost KPI */}
      <Card>
        <CardContent className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Total Trip Cost
            </p>
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
              {formatCurrency(summary.totalCostMinor, trip.currency)}
            </p>
          </div>
          <div className="text-right text-xs text-slate-500">
            <p>{members.length} members</p>
            <p>
              {formatDateShort(trip.start_date)} – {formatDateShort(trip.end_date)}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Settlement Plan */}
      <div className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">
          Settlement Plan
        </h3>
        {summary.settlements.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-6 w-6" />}
            title="No settlements needed"
            description="Everyone's net balance is 0."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {summary.settlements.map((s, idx) => (
              <Card key={`${s.from}-${s.to}-${idx}`}>
                <CardContent className="p-4 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                    <span>{memberNameById.get(s.from) ?? s.from}</span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                    <span>{memberNameById.get(s.to) ?? s.to}</span>
                  </div>
                  <span className="font-bold text-indigo-600">
                    {formatCurrency(s.amountMinor, trip.currency)}
                  </span>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Per-person table */}
      <Card>
        <CardHeader>
          <CardTitle>Per-Person Breakdown</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Consumed</th>
                <th className="px-4 py-3 text-right">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((m) => {
                const b = summary.balances[m.id] ?? {
                  paidMinor: 0,
                  consumedMinor: 0,
                  netMinor: 0,
                };
                return (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {m.name}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {formatCurrency(b.paidMinor, trip.currency)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {formatCurrency(b.consumedMinor, trip.currency)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold ${
                        b.netMinor > 0
                          ? 'text-emerald-600'
                          : b.netMinor < 0
                            ? 'text-rose-600'
                            : 'text-slate-600'
                      }`}
                    >
                      {formatSignedCurrency(b.netMinor, trip.currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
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
                <p className="py-12 text-center text-xs text-slate-500">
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
                        innerRadius={50}
                        outerRadius={82}
                        paddingAngle={2}
                      >
                        {categoryChartData.map((_, i) => (
                          <Cell
                            key={i}
                            fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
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
                <p className="py-12 text-center text-xs text-slate-500">
                  No daily spending data yet.
                </p>
              ) : (
                <div className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={dayTrendData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar
                        dataKey="amount"
                        name={`Spent (${trip.currency})`}
                        fill="#4f46e5"
                        radius={[6, 6, 0, 0]}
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
                <p className="py-12 text-center text-xs text-slate-500">
                  No member data yet.
                </p>
              ) : (
                <div className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={paidVsConsumedData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend />
                      <Bar
                        dataKey="Paid"
                        fill="#10b981"
                        radius={[6, 6, 0, 0]}
                      />
                      <Bar
                        dataKey="Consumed"
                        fill="#4f46e5"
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

      {/* Confirm close trip modal */}
      <Modal
        open={confirmCloseOpen}
        onClose={() => setConfirmCloseOpen(false)}
        title="Close this trip?"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Closing the trip locks all route stops and expenses so the final
            settlement plan stays fixed. You can reopen it later if needed.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setConfirmCloseOpen(false)}
            >
              Cancel
            </Button>
            <Button loading={statusLoading} onClick={handleCloseTrip}>
              Confirm &amp; close trip
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
