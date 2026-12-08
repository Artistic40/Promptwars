import { describe, expect, it } from 'vitest';
import { prepareExpenseData } from '../expenseHelpers';
import type { MemberRow } from '../types';

const aman: MemberRow = {
  id: '11111111-1111-4111-8111-111111111111',
  trip_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: 'Aman',
  role: 'admin',
  joined_on: '2026-12-01',
  left_on: null,
  created_at: '2026-12-01T00:00:00Z',
};

const neha: MemberRow = {
  id: '22222222-2222-4222-8222-222222222222',
  trip_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: 'Neha',
  role: 'member',
  joined_on: '2026-12-04',
  left_on: null,
  created_at: '2026-12-04T00:00:00Z',
};

const members = [aman, neha];

describe('prepareExpenseData (API eligibility & override)', () => {
  it('rejects expense dated before member joined_on without override', () => {
    const res = prepareExpenseData(
      {
        title: 'Early dinner',
        amount: '1000',
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: aman.id,
        split_type: 'equal',
        is_fixed: false,
        participant_ids: [aman.id, neha.id],
        override: false,
      },
      members,
      neha,
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(400);
      expect(res.error).toContain('Neha');
    }
  });

  it('rejects override=true when requested by a non-admin member', () => {
    const res = prepareExpenseData(
      {
        title: 'Early dinner',
        amount: '1000',
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: aman.id,
        split_type: 'equal',
        is_fixed: false,
        participant_ids: [aman.id, neha.id],
        override: true,
      },
      members,
      neha,
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
    }
  });

  it('allows admin override=true and marks ineligible participant with is_override=true', () => {
    const res = prepareExpenseData(
      {
        title: 'Early dinner',
        amount: '1000',
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: aman.id,
        split_type: 'equal',
        is_fixed: false,
        participant_ids: [aman.id, neha.id],
        override: true,
      },
      members,
      aman,
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.amount_minor).toBe(100000);
      expect(res.data.shares).toEqual([
        { member_id: aman.id, share_minor: 50000, is_override: false },
        { member_id: neha.id, share_minor: 50000, is_override: true },
      ]);
    }
  });
});
