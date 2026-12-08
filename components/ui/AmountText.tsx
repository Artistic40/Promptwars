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
      ? 'text-[var(--teal)]'
      : amountMinor < 0
        ? 'text-[var(--red)]'
        : 'text-[var(--muted)]'
    : 'text-[var(--text)]';

  return (
    <span className={`font-money text-right ${colorClass} ${className}`}>
      {formatted}
    </span>
  );
}
