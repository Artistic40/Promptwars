import {
  EXPENSE_CATEGORIES,
  type DayTrendPoint,
  type ExpenseCategory,
  type MoneyExpense,
  type MoneyMember,
} from './types';
import { computeBalances } from './balances';

/**
 * Total trip cost in minor units across all expenses.
 */
export function totalTripCost(expenses: readonly MoneyExpense[]): number {
  let total = 0;
  for (const expense of expenses) {
    total += expense.amount_minor;
  }
  return total;
}

/**
 * Total consumed minor units per member id.
 */
export function perPersonConsumed(
  members: readonly Pick<MoneyMember, 'id'>[],
  expenses: readonly MoneyExpense[],
): Record<string, number> {
  const balances = computeBalances(members, expenses);
  const result: Record<string, number> = {};
  for (const [id, balance] of Object.entries(balances)) {
    result[id] = balance.consumedMinor;
  }
  return result;
}

/**
 * Total paid minor units per member id.
 */
export function perPersonPaid(
  members: readonly Pick<MoneyMember, 'id'>[],
  expenses: readonly MoneyExpense[],
): Record<string, number> {
  const balances = computeBalances(members, expenses);
  const result: Record<string, number> = {};
  for (const [id, balance] of Object.entries(balances)) {
    result[id] = balance.paidMinor;
  }
  return result;
}

/**
 * Total spending per category in minor units.
 */
export function categoryBreakdown(
  expenses: readonly MoneyExpense[],
): Record<ExpenseCategory, number> {
  const totals = {} as Record<ExpenseCategory, number>;
  for (const category of EXPENSE_CATEGORIES) {
    totals[category] = 0;
  }
  for (const expense of expenses) {
    totals[expense.category] = (totals[expense.category] ?? 0) + expense.amount_minor;
  }
  return totals;
}

function parseIsoDateUtc(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date: "${dateStr}".`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  return Date.UTC(year, month - 1, day);
}

function formatIsoDateUtc(ms: number): string {
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const MS_PER_DAY = 86_400_000;

/**
 * Total spending per expense_date, sorted by date,
 * filling 0 for days without spending between tripStart and tripEnd (inclusive).
 */
export function dayWiseTrend(
  expenses: readonly MoneyExpense[],
  tripStart?: string,
  tripEnd?: string,
): DayTrendPoint[] {
  const byDate: Record<string, number> = {};

  for (const expense of expenses) {
    byDate[expense.expense_date] =
      (byDate[expense.expense_date] ?? 0) + expense.amount_minor;
  }

  let startDate = tripStart;
  let endDate = tripEnd;

  if (!startDate || !endDate) {
    const dates = Object.keys(byDate).sort();
    if (dates.length === 0) {
      return [];
    }
    startDate = startDate ?? dates[0];
    endDate = endDate ?? dates[dates.length - 1];
  }

  const startMs = parseIsoDateUtc(startDate);
  const endMs = parseIsoDateUtc(endDate);

  if (endMs < startMs) {
    throw new Error(`tripEnd (${endDate}) cannot be before tripStart (${startDate}).`);
  }

  const points: DayTrendPoint[] = [];
  for (let ms = startMs; ms <= endMs; ms += MS_PER_DAY) {
    const date = formatIsoDateUtc(ms);
    points.push({
      date,
      totalMinor: byDate[date] ?? 0,
    });
  }

  // Include any out-of-range expense dates if they exist, keeping sorted order
  for (const date of Object.keys(byDate)) {
    if (date < startDate || date > endDate) {
      points.push({ date, totalMinor: byDate[date] });
    }
  }
  points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  return points;
}
