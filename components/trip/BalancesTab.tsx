'use client';

import { useMemo } from 'react';
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  Skeleton,
} from '@/components/ui';
import type { SummaryPayload } from '@/lib/client/api';
import { formatCurrency, formatSignedCurrency } from '@/lib/client/format';
import type { MemberRow, TripRow } from '@/lib/api/types';

export function BalancesTab({
  trip,
  members,
  summary,
  summaryError,
  onRetry,
}: {
  trip: TripRow;
  members: MemberRow[];
  summary: SummaryPayload | undefined;
  summaryError: unknown;
  onRetry: () => void;
}) {
  const memberNameById = useMemo(
    () => new Map(members.map((m) => [m.id, m.name])),
    [members],
  );

  if (summaryError && !summary) {
    return (
      <Card>
        <CardContent className="py-6 space-y-3">
          <p className="text-[14px] text-[var(--color-negative)]">
            Could not load live balances. Retry in a moment.
          </p>
          <Button size="sm" onClick={onRetry}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!summary) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Table-like balance ledger */}
      <div className="space-y-2">
        <h2 className="font-serif text-[20px] font-semibold text-[var(--text-ink)]">
          Member Balances
        </h2>
        <Card>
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
                {members.map((member) => {
                  const b = summary.balances[member.id] ?? {
                    memberId: member.id,
                    paidMinor: 0,
                    consumedMinor: 0,
                    netMinor: 0,
                  };
                  return (
                    <tr key={member.id}>
                      <td className="px-4 py-3 font-medium text-[var(--text-ink)]">
                        {member.name}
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
      </div>

      {/* Ticket-stub settlement rows */}
      <div className="space-y-2">
        <h2 className="font-serif text-[20px] font-semibold text-[var(--text-ink)]">
          Who pays whom right now
        </h2>
        {summary.settlements.length === 0 ? (
          <EmptyState
            title="All settled"
            description="No payments are needed right now."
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
    </div>
  );
}
