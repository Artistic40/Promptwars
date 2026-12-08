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
  currentMember,
  members,
  summary,
  summaryError,
  onRetry,
}: {
  trip: TripRow;
  currentMember: MemberRow;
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
          <p className="text-[16px] text-[var(--negative-text)]">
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

  const myBalance = summary.balances[currentMember.id] ?? {
    memberId: currentMember.id,
    paidMinor: 0,
    consumedMinor: 0,
    netMinor: 0,
  };

  return (
    <div className="space-y-6">
      {/* Top --accent card: current user's net */}
      <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--accent)] text-[var(--accent-ink)] p-5 flex items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[14px] font-medium opacity-80">
            Your net balance ({currentMember.name})
          </p>
          <p className="text-[14px] font-medium tabular-amount">
            Paid {formatCurrency(myBalance.paidMinor, trip.currency)} · Share{' '}
            {formatCurrency(myBalance.consumedMinor, trip.currency)}
          </p>
        </div>
        <AmountText
          amountMinor={myBalance.netMinor}
          currency={trip.currency}
          signed
          colored={false}
          tone="accent"
          className="text-[28px]"
        />
      </div>

      {/* Member rows with --green tint when owed money */}
      <div className="space-y-2">
        <h2 className="text-[20px] font-bold text-[var(--ink)]">Balances</h2>
        <Card className="overflow-hidden">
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
              const isOwed = b.netMinor > 0;

              return (
                <div
                  key={member.id}
                  className={`px-5 py-3.5 space-y-2.5 ${
                    isOwed ? 'bg-[var(--green)]' : 'bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={member.name} seed={member.id} size="sm" />
                      <div className="min-w-0">
                        <p className="text-[16px] font-bold text-[var(--ink)] truncate">
                          {member.name}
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
                      className="text-[20px] shrink-0"
                    />
                  </div>

                  {/* Thin rounded diverging bar centred on zero */}
                  <div className="relative h-2 w-full rounded-[var(--radius-pill)] bg-[var(--bg)] overflow-hidden flex border border-[var(--border)]">
                    <div className="w-1/2 flex justify-end">
                      {b.netMinor < 0 && (
                        <div
                          className="h-full bg-[var(--negative-text)] rounded-l-[var(--radius-pill)]"
                          style={{ width: `${pct}%` }}
                        />
                      )}
                    </div>
                    <div className="w-px h-full bg-[var(--ink)]/25 shrink-0" />
                    <div className="w-1/2 flex justify-start">
                      {b.netMinor > 0 && (
                        <div
                          className="h-full bg-[var(--positive-text)] rounded-r-[var(--radius-pill)]"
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
          <h2 className="text-[20px] font-bold text-[var(--ink)]">
            Settlement plan
          </h2>
          <p className="text-[14px] font-medium text-[var(--muted)]">
            Fewest transfers to settle everyone
          </p>
        </div>

        {summary.settlements.length === 0 ? (
          <EmptyState
            title="All settled."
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
