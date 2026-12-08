'use client';

import { formatCurrency, formatSignedCurrency } from '@/lib/client/format';

export function AmountText({
  amountMinor,
  currency,
  signed = false,
  colored = false,
  tone = 'default',
  className = '',
}: {
  amountMinor: number;
  currency: string;
  signed?: boolean;
  colored?: boolean;
  tone?: 'default' | 'accent';
  className?: string;
}) {
  const formatted = signed
    ? formatSignedCurrency(amountMinor, currency)
    : formatCurrency(amountMinor, currency);

  const colorClass =
    tone === 'accent'
      ? 'text-[var(--accent-ink)]'
      : colored
        ? amountMinor > 0
          ? 'text-[var(--positive-text)]'
          : amountMinor < 0
            ? 'text-[var(--negative-text)]'
            : 'text-[var(--muted)]'
        : 'text-[var(--ink)]';

  return (
    <span className={`tabular-amount font-bold text-right whitespace-nowrap ${colorClass} ${className}`}>
      {signed && amountMinor !== 0 && (
        <span className="sr-only">{amountMinor > 0 ? 'is owed ' : 'owes '}</span>
      )}
      {formatted}
    </span>
  );
}
