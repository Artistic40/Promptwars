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
 * Uses Unicode minus (−) for negative values.
 */
export function formatCurrency(amountMinor: number, currency: string): string {
  const symbol = getCurrencySymbol(currency);
  const abs = Math.abs(amountMinor);
  const raw = formatMinor(abs, currency);
  const [wholeStr, fracStr] = raw.split('.');
  const formattedWhole = Number(wholeStr).toLocaleString('en-IN');
  const sign = amountMinor < 0 ? '−' : '';
  if (!fracStr || fracStr === '00') {
    return `${sign}${symbol}${formattedWhole}`;
  }
  return `${sign}${symbol}${formattedWhole}.${fracStr}`;
}

/**
 * Always signed (+₹ or −₹, or ₹0 for zero) so colour is never the only signal.
 */
export function formatSignedCurrency(amountMinor: number, currency: string): string {
  if (amountMinor > 0) {
    return `+${formatCurrency(amountMinor, currency)}`;
  }
  return formatCurrency(amountMinor, currency);
}

/**
 * Formats YYYY-MM-DD as "Dec 6".
 */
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

/**
 * Formats YYYY-MM-DD as "Sun, 6 Dec" (no ISO dates in UI).
 */
export function formatDayHeader(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/**
 * Formats two YYYY-MM-DD dates as "Dec 1–6" (or "Nov 28–Dec 3" across months).
 */
export function formatDateRange(startIso: string, endIso: string): string {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startIso);
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endIso);
  if (!m1 || !m2) return `${startIso} – ${endIso}`;
  if (m1[1] === m2[1] && m1[2] === m2[2]) {
    const startMonth = formatDateShort(startIso);
    const endDay = Number(m2[3]);
    return `${startMonth}–${endDay}`;
  }
  return `${formatDateShort(startIso)}–${formatDateShort(endIso)}`;
}

export function formatDuration(minutes: number | null): string | null {
  if (minutes === null || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
