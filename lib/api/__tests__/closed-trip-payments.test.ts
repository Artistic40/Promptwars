import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const closedTrip = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Closed Trip',
  origin: 'Delhi',
  destination: 'Jaipur',
  start_date: '2026-12-01',
  end_date: '2026-12-05',
  currency: 'INR',
  join_code: 'ABC123',
  status: 'closed' as const,
  created_at: '2026-12-01T00:00:00Z',
};

const amanId = '22222222-2222-4222-8222-222222222222';
const riyaId = '33333333-3333-4333-8333-333333333333';

vi.mock('@/lib/api/auth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/auth')>('@/lib/api/auth');
  return {
    ...actual,
    requireMember: vi.fn(async () => ({
      ok: true,
      ctx: {
        trip: closedTrip,
        member: {
          id: amanId,
          trip_id: closedTrip.id,
          name: 'Aman',
          role: 'admin',
          joined_on: '2026-12-01',
          left_on: null,
          created_at: '2026-12-01T00:00:00Z',
        },
      },
    })),
  };
});

vi.mock('@/lib/supabase', () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      if (table === 'members') {
        return {
          select: () => ({
            eq: () => ({
              returns: async () => ({
                data: [
                  { id: amanId, trip_id: closedTrip.id, name: 'Aman', role: 'admin', joined_on: '2026-12-01', left_on: null },
                  { id: riyaId, trip_id: closedTrip.id, name: 'Riya', role: 'member', joined_on: '2026-12-01', left_on: null },
                ],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'payments') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
          insert: (row: Record<string, unknown>) => ({
            select: () => ({
              single: async () => ({
                data: { id: '44444444-4444-4444-8444-444444444444', ...row },
                error: null,
              }),
            }),
          }),
        };
      }
      return {};
    },
  }),
}));

import { POST as postPayment } from '@/app/api/trips/[id]/payments/route';
import { POST as postExpense } from '@/app/api/trips/[id]/expenses/route';

describe('B4: Closed-trip behavior for payments vs expenses', () => {
  it('POST /api/trips/[id]/payments returns 201 on a closed trip', async () => {
    const req = new NextRequest('http://localhost/api/trips/11111111-1111-4111-8111-111111111111/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-member-id': amanId },
      body: JSON.stringify({
        from_member_id: riyaId,
        to_member_id: amanId,
        amount: '500',
        kind: 'settlement',
        requestId: 'req-closed-pay-1',
      }),
    });
    const res = await postPayment(req, { params: Promise.resolve({ id: closedTrip.id }) });
    expect(res.status).toBe(201);
  });

  it('POST /api/trips/[id]/expenses still returns 409 on a closed trip', async () => {
    const req = new NextRequest('http://localhost/api/trips/11111111-1111-1111-1111-111111111111/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-member-id': amanId },
      body: JSON.stringify({
        title: 'Blocked Dinner',
        amount: '500',
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId, riyaId],
        requestId: 'req-closed-exp-1',
      }),
    });
    const res = await postExpense(req, { params: Promise.resolve({ id: closedTrip.id }) });
    expect(res.status).toBe(409);
  });
});
