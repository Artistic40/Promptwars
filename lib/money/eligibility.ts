import type { MoneyMember } from './types';

/**
 * A member is eligible for an expense if:
 *   joined_on <= expenseDate AND (left_on is null OR expenseDate <= left_on)
 * Compared at YYYY-MM-DD date granularity.
 */
export function isMemberEligible(
  member: Pick<MoneyMember, 'joined_on' | 'left_on'>,
  expenseDate: string,
): boolean {
  if (member.joined_on > expenseDate) {
    return false;
  }
  if (member.left_on !== null && expenseDate > member.left_on) {
    return false;
  }
  return true;
}

/**
 * Filter members to those eligible on expenseDate (YYYY-MM-DD).
 */
export function getEligibleMembers<T extends Pick<MoneyMember, 'joined_on' | 'left_on'>>(
  members: readonly T[],
  expenseDate: string,
): T[] {
  return members.filter((member) => isMemberEligible(member, expenseDate));
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseCalendarParts(dateStr: string): { year: number; month: number; day: number } {
  const match = ISO_DATE_RE.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid date "${dateStr}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month in date "${dateStr}".`);
  }
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    throw new Error(`Invalid day in date "${dateStr}".`);
  }
  return { year, month, day };
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

function nextCalendarDate(dateStr: string): string {
  let { year, month, day } = parseCalendarParts(dateStr);
  day += 1;
  if (day > daysInMonth(year, month)) {
    day = 1;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Counts how many nights each member is present for a stay [stayFrom, stayTo).
 * Pure YYYY-MM-DD string math (never Date). Maximum 60 nights.
 * A member is counted for night d when joined_on <= d and (left_on is null or d < left_on).
 * Members with 0 nights are excluded from the returned map.
 */
export function nightsPerMember(
  stayFrom: string,
  stayTo: string,
  members: readonly Pick<MoneyMember, 'id' | 'joined_on' | 'left_on'>[],
): Record<string, number> {
  parseCalendarParts(stayFrom);
  parseCalendarParts(stayTo);

  if (stayTo <= stayFrom) {
    throw new Error('stayTo must be after stayFrom.');
  }

  const nightDates: string[] = [];
  let cursor = stayFrom;
  while (cursor < stayTo) {
    nightDates.push(cursor);
    if (nightDates.length > 60) {
      throw new Error('Stay cannot exceed 60 nights.');
    }
    cursor = nextCalendarDate(cursor);
  }

  const counts: Record<string, number> = {};
  for (const m of members) {
    let nights = 0;
    for (const d of nightDates) {
      if (m.joined_on <= d && (m.left_on === null || d < m.left_on)) {
        nights += 1;
      }
    }
    if (nights > 0) {
      counts[m.id] = nights;
    }
  }

  return counts;
}
