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
      <div className="flex items-center justify-between py-1.5 text-sm">
        <span className="text-[var(--text)]">
          {fromName} → {toName}
        </span>
        <AmountText amountMinor={amountMinor} currency={currency} className="font-bold" />
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
      <div className="flex items-center gap-2 text-sm font-medium text-[var(--text)]">
        <span>{fromName}</span>
        <ArrowRight className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.5} />
        <span>{toName}</span>
      </div>
      <AmountText
        amountMinor={amountMinor}
        currency={currency}
        className="text-base font-bold"
      />
    </div>
  );
}
