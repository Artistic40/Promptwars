import type { ExpenseCategory } from '@/lib/money';

export type TripStatus = 'open' | 'closed';
export type MemberRole = 'admin' | 'member';
export type TravelMode = 'car' | 'bus' | 'train' | 'flight' | 'bike' | 'walk';
export type SplitType = 'equal' | 'exact';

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
  created_at: string;
}

export interface MemberRow {
  id: string;
  trip_id: string;
  name: string;
  role: MemberRole;
  joined_on: string;
  left_on: string | null;
  created_at: string;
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
  created_by: string;
  created_at: string;
  updated_at: string;
  version: number;
  expense_shares?: ExpenseShareRow[];
}
