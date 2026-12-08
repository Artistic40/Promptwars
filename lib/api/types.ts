import type { ExpenseCategory } from '@/lib/money';

export type TripStatus = 'open' | 'closed';
export type MemberRole = 'admin' | 'member';
export type TravelMode = 'car' | 'bus' | 'train' | 'flight' | 'bike' | 'walk';
export type SplitType = 'equal' | 'exact' | 'itemised' | 'shares' | 'nights';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'other';

export interface ExpenseItemStored {
  name: string;
  amount_minor: number;
  member_ids: string[];
}

export type PaymentKind = 'settlement' | 'advance';
export type PaymentStatus = 'pending' | 'confirmed' | 'rejected';

export interface TripRow {
  id: string;
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  currency: string;
  join_code: string;
  status: TripStatus;
  large_expense_minor?: number | null;
  pinned_note?: string | null;
  created_at: string;
}

export interface MemberRow {
  id: string;
  trip_id: string;
  name: string;
  role: MemberRole;
  joined_on: string;
  left_on: string | null;
  is_guest?: boolean;
  covered_by?: string | null;
  board_stop_id?: string | null;
  alight_stop_id?: string | null;
  created_at: string;
}

export interface PaymentRow {
  id: string;
  trip_id: string;
  from_member_id: string;
  to_member_id: string;
  amount_minor: number;
  kind: PaymentKind;
  status: PaymentStatus;
  note: string | null;
  request_id?: string | null;
  created_by: string;
  created_at: string;
  confirmed_at?: string | null;
}

export interface StopRow {
  id: string;
  trip_id: string;
  position: number;
  name: string;
  arrive_at: string | null;
  depart_at: string | null;
  stay_minutes: number | null;
  notes: string | null;
  mode_to_next: TravelMode | null;
  lat: number | null;
  lng: number | null;
  version: number;
}

export interface ExpenseShareRow {
  id: string;
  expense_id: string;
  member_id: string;
  share_minor: number;
  is_override: boolean;
}

export interface ExpenseFlagRow {
  id: string;
  expense_id: string;
  trip_id: string;
  member_id: string;
  note: string | null;
  status: 'open' | 'resolved';
  created_at: string;
  resolved_by: string | null;
  resolved_at: string | null;
}

export interface ExpenseRow {
  id: string;
  trip_id: string;
  title: string;
  amount_minor: number;
  category: ExpenseCategory;
  expense_date: string;
  paid_by: string;
  split_type: SplitType;
  is_fixed: boolean;
  items?: ExpenseItemStored[] | null;
  extra_minor?: number | null;
  payment_method?: PaymentMethod | null;
  stay_from?: string | null;
  stay_to?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  version: number;
  expense_shares?: ExpenseShareRow[];
  expense_flags?: ExpenseFlagRow[];
}
