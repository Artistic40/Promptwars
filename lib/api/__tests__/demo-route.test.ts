import { describe, expect, it, vi } from 'vitest';
import { computeBalances, simplifyDebts, type ExpenseCategory } from '@/lib/money';

const capturedStops: Array<Record<string, unknown>> = [];
const capturedRpcs: Array<{ fn: string; params: Record<string, unknown> }> = [];
const memberIds: Record<string, string> = {
  Aman: '11111111-1111-4111-8111-111111111111',
  Riya: '22222222-2222-4222-8222-222222222222',
  Karan: '33333333-3333-4333-8333-333333333333',
  Neha: '44444444-4444-4444-8444-444444444444',
};
const tripId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

vi.mock('@/lib/supabase', () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      if (table === 'trips') {
        return {
          insert: (row: Record<string, unknown>) => ({
            select: () => ({
              single: async () => ({
                data: { id: tripId, ...row, created_at: '2026-12-01T00:00:00Z' },
                error: null,
              }),
            }),
          }),
          delete: () => ({ eq: async () => ({ error: null }) }),
        };
      }
      if (table === 'members') {
        return {
          insert: (rows: Array<Record<string, unknown>>) => ({
            select: () => ({
              returns: async () => ({
                data: rows.map((r) => ({
                  id: memberIds[String(r.name)],
                  ...r,
                  left_on: null,
                  created_at: '2026-12-01T00:00:00Z',
                })),
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'stops') {
        return {
          insert: async (rows: Array<Record<string, unknown>>) => {
            capturedStops.push(...rows);
            return { error: null };
          },
        };
      }
      return {};
    },
    rpc: async (fn: string, params: Record<string, unknown>) => {
      capturedRpcs.push({ fn, params });
      return { data: `exp-${capturedRpcs.length}`, error: null };
    },
  }),
}));

import { POST as postDemo } from '@/app/api/demo/route';

describe('B6: batched POST /api/demo', () => {
  it('inserts 5 stops in one batch and 7 expenses via create_expense_with_shares with valid balanced totals', async () => {
    const res = await postDemo();
    expect(res.status).toBe(201);
    expect(capturedStops.map((s) => [s.position, s.name])).toEqual([
      [0, 'Delhi'],
      [1, 'Jaipur'],
      [2, 'Ajmer'],
      [3, 'Pushkar'],
      [4, 'Udaipur'],
    ]);
    expect(capturedRpcs).toHaveLength(7);
    expect(capturedRpcs.every((r) => r.fn === 'create_expense_with_shares')).toBe(true);

    const expenses = capturedRpcs.map((r, i) => {
      const p = r.params;
      const shares = p.p_shares as Array<{ member_id: string; share_minor: number }>;
      return {
        id: `exp-${i + 1}`,
        title: String(p.p_title),
        amount_minor: Number(p.p_amount_minor),
        category: String(p.p_category) as ExpenseCategory,
        expense_date: String(p.p_expense_date),
        paid_by: String(p.p_paid_by),
        shares,
      };
    });

    const balances = computeBalances(
      Object.values(memberIds).map((id) => ({ id })),
      expenses,
    );
    const totalNet = Object.values(balances).reduce((sum, b) => sum + b.netMinor, 0);
    expect(totalNet).toBe(0);
    const nets = Object.fromEntries(
      Object.entries(balances).map(([id, b]) => [id, b.netMinor]),
    );
    const txns = simplifyDebts(nets);
    expect(txns.length).toBeGreaterThan(0);
  });
});
