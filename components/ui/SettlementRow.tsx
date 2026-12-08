'use client';

import { ArrowRight } from 'lucide-react';
import { AmountText } from './AmountText';

export function SettlementRow({
  fromName,
  toName,
  amountMinor,
  currency,
  compact = false,
}: {
  fromName: string;
  toName: string;
  amountMinor: number;
  currency: string;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div className="flex items-center justify-between py-2.5 text-[16px]">
        <span className="text-[var(--ink)]">
          {fromName} → {toName}
        </span>
        <AmountText amountMinor={amountMinor} currency={currency} />
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5">
      <div className="flex items-center gap-2 text-[16px] font-medium text-[var(--ink)]">
        <span>{fromName}</span>
        <ArrowRight className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.75} />
        <span>{toName}</span>
      </div>
      <div className="border-l border-dashed border-[var(--border)] pl-4 shrink-0">
        <AmountText
          amountMinor={amountMinor}
          currency={currency}
          className="text-[16px]"
        />
      </div>
    </div>
  );
}
