import { formatMinor } from '@/lib/money';

const SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
};

export function getCurrencySymbol(currency: string): string {
  const upper = currency.toUpperCase();
  return SYMBOLS[upper] ?? `${upper} `;
}

/**
 * Formats integer minor units into a readable currency string without float arithmetic.
 * Drops ".00" when exact whole units for clean display, keeps ".50" when fractional.
 */
export function formatCurrency(amountMinor: number, currency: string): string {
  const symbol = getCurrencySymbol(currency);
  const abs = Math.abs(amountMinor);
  const raw = formatMinor(abs, currency);
  const [wholeStr, fracStr] = raw.split('.');
  const formattedWhole = Number(wholeStr).toLocaleString('en-IN');
  const sign = amountMinor < 0 ? '-' : '';
  if (!fracStr || fracStr === '00') {
    return `${sign}${symbol}${formattedWhole}`;
  }
  return `${sign}${symbol}${formattedWhole}.${fracStr}`;
}

export function formatSignedCurrency(amountMinor: number, currency: string): string {
  if (amountMinor > 0) {
    return `+${formatCurrency(amountMinor, currency)}`;
  }
  return formatCurrency(amountMinor, currency);
}

export function formatDateShort(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
