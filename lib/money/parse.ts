/**
 * Parse a decimal money string (e.g. "2400", "2400.5", "2400.50") into integer minor units.
 * Never uses floating-point arithmetic.
 * Rejects non-numeric strings, negatives, and inputs with more than 2 decimal places.
 */
export function parseAmount(input: string): number {
  if (typeof input !== 'string') {
    throw new Error('Amount must be a string.');
  }

  const trimmed = input.trim();
  if (trimmed.length === 0) {
    throw new Error('Amount cannot be empty.');
  }

  if (trimmed.startsWith('-')) {
    throw new Error('Amount cannot be negative.');
  }

  const match = /^(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid amount format: "${input}".`);
  }

  const wholePart = match[1];
  const fracPart = match[2] ?? '';

  if (fracPart.length > 2) {
    throw new Error(`Amount "${input}" has more than 2 decimal places.`);
  }

  const whole = Number.parseInt(wholePart, 10);
  const paddedFrac = fracPart.padEnd(2, '0');
  const cents = Number.parseInt(paddedFrac, 10);

  const minor = whole * 100 + cents;
  if (!Number.isSafeInteger(minor)) {
    throw new Error(`Amount "${input}" exceeds safe integer range.`);
  }

  return minor;
}

/**
 * Format integer minor units into a decimal string (e.g. 240050 -> "2400.50").
 * Uses integer division and modulo only (no floats).
 */
export function formatMinor(amountMinor: number): string {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new Error(`Amount must be a safe integer, got ${amountMinor}.`);
  }

  const sign = amountMinor < 0 ? '-' : '';
  const abs = Math.abs(amountMinor);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;

  return `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}
