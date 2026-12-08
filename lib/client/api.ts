import type {
  ExpenseRow,
  MemberRow,
  PaymentRow,
  StopRow,
  TripRow,
} from '@/lib/api/types';
import type {
  DayTrendPoint,
  ExpenseCategory,
  MemberBalance,
  Settlement,
} from '@/lib/money';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  memberId?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (memberId) {
    headers['x-member-id'] = memberId;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }

  return body as T;
}

export interface TripPayload {
  trip: TripRow;
  currentMember: MemberRow;
  members: MemberRow[];
  stops: StopRow[];
  expenses: ExpenseRow[];
}

export interface SummaryPayload {
  trip: TripRow;
  totalCostMinor: number;
  expenseCount: number;
  tripDays: number;
  perDayAverageMinor: number;
  daySubtotalsMinor: Record<string, number>;
  topSpender: { memberId: string; name: string; paidMinor: number } | null;
  biggestExpense: {
    id: string;
    title: string;
    amountMinor: number;
    expenseDate: string;
    paidByName: string;
  } | null;
  travelMinutes: number;
  travelHours: number;
  balances: Record<string, MemberBalance>;
  rolledNets?: Record<string, number>;
  guestRollups?: Record<
    string,
    Array<{ guestId: string; guestName: string; netMinor: number }>
  >;
  payments?: PaymentRow[];
  settlements: Settlement[];
  perPersonConsumedMinor: Record<string, number>;
  perPersonPaidMinor: Record<string, number>;
  categoryBreakdownMinor: Record<ExpenseCategory, number>;
  dayWiseTrend: DayTrendPoint[];
}
