'use client';

import { formatCurrency, formatSignedCurrency } from '@/lib/client/format';

export function AmountText({
  amountMinor,
  currency,
  signed = false,
  colored = false,
  className = '',
}: {
  amountMinor: number;
  currency: string;
  signed?: boolean;
  colored?: boolean;
  className?: string;
}) {
  const formatted = signed
    ? formatSignedCurrency(amountMinor, currency)
    : formatCurrency(amountMinor, currency);

  const colorClass = colored
    ? amountMinor > 0
      ? 'text-[var(--positive-text)]'
      : amountMinor < 0
        ? 'text-[var(--negative-text)]'
        : 'text-[var(--muted)]'
    : 'text-[var(--ink)]';

  return (
    <span className={`tabular-amount font-bold text-right ${colorClass} ${className}`}>
      {formatted}
    </span>
  );
}
