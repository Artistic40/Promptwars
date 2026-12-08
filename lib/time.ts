export const DEFAULT_APP_TIMEZONE = 'Asia/Kolkata';

/**
 * Returns YYYY-MM-DD in the given IANA timezone (defaults to APP_TIMEZONE or Asia/Kolkata).
 */
export function todayInTz(
  tz: string = process.env.APP_TIMEZONE || DEFAULT_APP_TIMEZONE,
  now: Date = new Date(),
): string {
  const safeTz = tz?.trim() || DEFAULT_APP_TIMEZONE;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback to Asia/Kolkata if an invalid timezone string is supplied.
  }

  const fallbackParts = new Intl.DateTimeFormat('en-US', {
    timeZone: DEFAULT_APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = fallbackParts.find((p) => p.type === 'year')!.value;
  const month = fallbackParts.find((p) => p.type === 'month')!.value;
  const day = fallbackParts.find((p) => p.type === 'day')!.value;
  return `${year}-${month}-${day}`;
}

/**
 * Returns YYYY-MM-DD in the browser/host local timezone using getFullYear/getMonth/getDate.
 */
export function todayLocal(now: Date = new Date()): string {
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Computes signed integer day difference (endDate - startDate) from YYYY-MM-DD strings.
 */
export function diffDays(startDate: string, endDate: string): number {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((endUtc - startUtc) / 86_400_000);
}

/**
 * Clamps a YYYY-MM-DD date string to [startDate, endDate] inclusive.
 */
export function clampIsoDate(date: string, startDate: string, endDate: string): string {
  if (date < startDate) return startDate;
  if (date > endDate) return endDate;
  return date;
}
