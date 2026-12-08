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
    <div className="sticky top-[80px] sm:top-[132px] z-10 flex items-center justify-between bg-[var(--bg)] py-2 border-b border-[var(--border)]">
      <span className="text-[14px] font-medium text-[var(--muted)]">
        {label}
      </span>
      {subtotalMinor !== undefined && currency && (
        <AmountText
          amountMinor={subtotalMinor}
          currency={currency}
          className="text-[14px] text-[var(--muted)]"
        />
      )}
    </div>
  );
}
