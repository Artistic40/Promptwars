'use client';

import { useMemo } from 'react';
import { ArrowRight, CheckCircle2, Scale } from 'lucide-react';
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
        <CardContent className="py-8 text-center space-y-3">
          <p className="text-sm text-rose-600">
            Could not load live balances.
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
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Member balance cards */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Member Balances
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {members.map((member) => {
            const b = summary.balances[member.id] ?? {
              memberId: member.id,
              paidMinor: 0,
              consumedMinor: 0,
              netMinor: 0,
            };
            const isPositive = b.netMinor > 0;
            const isNegative = b.netMinor < 0;

            return (
              <Card key={member.id}>
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {member.name}
                    </span>
                    <span
                      className={`text-sm font-bold ${
                        isPositive
                          ? 'text-emerald-600'
                          : isNegative
                            ? 'text-rose-600'
                            : 'text-slate-600'
                      }`}
                    >
                      {formatSignedCurrency(b.netMinor, trip.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>
                      Paid: {formatCurrency(b.paidMinor, trip.currency)}
                    </span>
                    <span>
                      Consumed: {formatCurrency(b.consumedMinor, trip.currency)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {isPositive
                      ? 'Group owes them'
                      : isNegative
                        ? 'Owes the group'
                        : 'Settled'}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Live simplified settlement */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <Scale className="h-4 w-4 text-indigo-600" />
          Who should pay whom right now
        </h2>
        {summary.settlements.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-6 w-6" />}
            title="All settled up!"
            description="No payments are needed right now."
          />
        ) : (
          <div className="space-y-2">
            {summary.settlements.map((s, idx) => (
              <Card key={`${s.from}-${s.to}-${idx}`}>
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                    <span>{memberNameById.get(s.from) ?? s.from}</span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                    <span>{memberNameById.get(s.to) ?? s.to}</span>
                  </div>
                  <span className="text-base font-bold text-indigo-600">
                    {formatCurrency(s.amountMinor, trip.currency)}
                  </span>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
