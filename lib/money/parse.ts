export const CURRENCY_DECIMALS: Record<string, number> = {
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  JPY: 0,
};

export function getCurrencyDecimals(currency: string): number {
  const upper = currency.toUpperCase();
  if (upper in CURRENCY_DECIMALS) {
    return CURRENCY_DECIMALS[upper];
  }
  return 2;
}

/**
 * Parse a decimal money string into positive integer minor units.
 * Operates strictly on the string (regex + integer arithmetic; no floats or Number()).
 * Rejects empty strings, "abc", negatives, zero, spaces, commas, exponent notation,
 * >9 digits before the decimal point, and >currency decimals.
 */
export function parseAmount(input: string, currency: string = 'INR'): number {
  if (typeof input !== 'string') {
    throw new Error('Amount must be a string.');
  }

  if (input.length === 0) {
    throw new Error('Amount cannot be empty.');
  }

  if (/[\s,]/.test(input) || /[eE]/.test(input)) {
    throw new Error(`Invalid amount format: "${input}".`);
  }

  if (input.startsWith('-')) {
    throw new Error('Amount cannot be negative.');
  }

  const decimals = getCurrencyDecimals(currency);
  const match = /^(\d{1,9})(?:\.(\d+))?$/.exec(input);
  if (!match) {
    throw new Error(`Invalid amount format: "${input}".`);
  }

  const wholePart = match[1];
  const fracPart = match[2] ?? '';

  if (fracPart.length > decimals) {
    throw new Error(
      `Amount "${input}" has more than ${decimals} decimal places for ${currency.toUpperCase()}.`,
    );
  }

  const whole = Number.parseInt(wholePart, 10);
  let minor: number;

  if (decimals === 0) {
    minor = whole;
  } else {
    const paddedFrac = fracPart.padEnd(decimals, '0');
    const frac = Number.parseInt(paddedFrac, 10);
    const scale = 10 ** decimals;
    minor = whole * scale + frac;
  }

  if (!Number.isSafeInteger(minor) || minor <= 0) {
    throw new Error(`Amount "${input}" must be greater than 0.`);
  }

  return minor;
}

/**
 * Format integer minor units into a decimal string using integer division and modulo only.
 */
export function formatMinor(
  amountMinor: number,
  currency: string = 'INR',
): string {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new Error(`Amount must be a safe integer, got ${amountMinor}.`);
  }

  const decimals = getCurrencyDecimals(currency);
  const sign = amountMinor < 0 ? '-' : '';
  const abs = Math.abs(amountMinor);

  if (decimals === 0) {
    return `${sign}${abs}`;
  }

  const scale = 10 ** decimals;
  const whole = Math.floor(abs / scale);
  const frac = abs % scale;

  return `${sign}${whole}.${String(frac).padStart(decimals, '0')}`;
}
