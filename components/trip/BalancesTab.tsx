'use client';

import { useMemo } from 'react';
import {
  AmountText,
  Avatar,
  Button,
  Card,
  CardContent,
  EmptyState,
  SettlementRow,
  Skeleton,
} from '@/components/ui';
import type { SummaryPayload } from '@/lib/client/api';
import { formatCurrency } from '@/lib/client/format';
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

  const maxAbsNet = useMemo(() => {
    if (!summary) return 1;
    let maxVal = 1;
    for (const b of Object.values(summary.balances)) {
      const abs = Math.abs(b.netMinor);
      if (abs > maxVal) maxVal = abs;
    }
    return maxVal;
  }, [summary]);

  if (summaryError && !summary) {
    return (
      <Card>
        <CardContent className="py-6 space-y-3">
          <p className="text-sm text-[var(--red)]">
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
      {/* Member rows with diverging bar */}
      <div className="space-y-2">
        <h2 className="font-serif text-xl text-[var(--text)]">Balances</h2>
        <Card>
          <div className="divide-y divide-[var(--border)]">
            {members.map((member) => {
              const b = summary.balances[member.id] ?? {
                memberId: member.id,
                paidMinor: 0,
                consumedMinor: 0,
                netMinor: 0,
              };
              const pct = Math.min(
                100,
                Math.round((Math.abs(b.netMinor) / maxAbsNet) * 100),
              );

              return (
                <div key={member.id} className="px-4 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={member.name} seed={member.id} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text)] truncate">
                          {member.name}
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
                      className="text-lg font-bold shrink-0"
                    />
                  </div>

                  {/* Thin diverging bar centred on zero */}
                  <div className="relative h-1.5 w-full rounded-full bg-[var(--bg)] overflow-hidden flex">
                    <div className="w-1/2 flex justify-end">
                      {b.netMinor < 0 && (
                        <div
                          className="h-full bg-[var(--red)] rounded-l-full"
                          style={{ width: `${pct}%` }}
                        />
                      )}
                    </div>
                    <div className="w-px h-full bg-[var(--border)] shrink-0" />
                    <div className="w-1/2 flex justify-start">
                      {b.netMinor > 0 && (
                        <div
                          className="h-full bg-[var(--teal)] rounded-r-full"
                          style={{ width: `${pct}%` }}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Settlement plan */}
      <div className="space-y-2">
        <div className="space-y-0.5">
          <h2 className="font-serif text-xl text-[var(--text)]">
            Settlement plan
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Fewest transfers to settle everyone
          </p>
        </div>

        {summary.settlements.length === 0 ? (
          <EmptyState
            title="All settled"
            description="No transfers are needed right now."
          />
        ) : (
          <div className="space-y-2">
            {summary.settlements.map((s, idx) => (
              <SettlementRow
                key={`${s.from}-${s.to}-${idx}`}
                fromName={memberNameById.get(s.from) ?? s.from}
                toName={memberNameById.get(s.to) ?? s.to}
                amountMinor={s.amountMinor}
                currency={trip.currency}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
