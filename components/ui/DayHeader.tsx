'use client';

import { AmountText } from './AmountText';

export function DayHeader({
  label,
  subtotalMinor,
  currency,
}: {
  label: string;
  subtotalMinor?: number;
  currency?: string;
}) {
  return (
    <div className="sticky top-[68px] sm:top-[108px] z-10 flex items-center justify-between bg-[var(--bg)] py-2 border-b border-[var(--border)]">
      <span className="text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
        {label}
      </span>
      {subtotalMinor !== undefined && currency && (
        <AmountText
          amountMinor={subtotalMinor}
          currency={currency}
          className="text-xs text-[var(--muted)]"
        />
      )}
    </div>
  );
}
