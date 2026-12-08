export type ExpenseCategory =
  | 'stay'
  | 'food'
  | 'transport'
  | 'activities'
  | 'shopping'
  | 'other';

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'stay',
  'food',
  'transport',
  'activities',
  'shopping',
  'other',
] as const;

export interface MoneyMember {
  id: string;
  name?: string;
  joined_on: string; // YYYY-MM-DD
  left_on: string | null; // YYYY-MM-DD or null
  is_guest?: boolean;
  covered_by?: string | null;
}

export interface MoneyPayment {
  from_member_id: string;
  to_member_id: string;
  amount_minor: number;
  status: 'pending' | 'confirmed';
  kind?: 'settlement' | 'advance';
}

export interface MoneyExpenseShare {
  member_id: string;
  share_minor: number;
  is_override?: boolean;
}

export interface MoneyExpense {
  id?: string;
  title?: string;
  amount_minor: number;
  category: ExpenseCategory;
  expense_date: string; // YYYY-MM-DD
  paid_by: string;
  shares: MoneyExpenseShare[];
}

export interface MemberBalance {
  memberId: string;
  paidMinor: number;
  consumedMinor: number;
  netMinor: number;
}

export interface Settlement {
  from: string;
  to: string;
  amountMinor: number;
}

export type ValidationResult =
  | { valid: true }
  | { valid: false; error: string };

export interface DayTrendPoint {
  date: string; // YYYY-MM-DD
  totalMinor: number;
}

export interface ItemisedItem {
  name: string;
  amountMinor: number;
  memberIds: readonly string[];
}

export interface ItemisedSplitResult {
  itemTotalMinor: number;
  extraMinor: number;
  totalMinor: number;
  shares: Record<string, number>;
}
