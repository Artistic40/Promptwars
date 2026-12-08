import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const tripId = '11111111-1111-4111-8111-111111111111';
const adminId = '22222222-2222-4222-8222-222222222222';
const memberId = '33333333-3333-4333-8333-333333333333';
const stop1Id = 'aaaa1111-1111-4111-8111-111111111111';
const stop2Id = 'aaaa2222-2222-4222-8222-222222222222';
const stop3Id = 'aaaa3333-3333-4333-8333-333333333333';
const otherTripStopId = 'bbbb9999-9999-4999-8999-999999999999';

const tripObj = {
  id: tripId,
  name: 'Patna trio',
  origin: 'Darbhanga',
  destination: 'Patna',
  start_date: '2026-12-01',
  end_date: '2026-12-05',
  currency: 'INR',
  join_code: 'PAT123',
  status: 'open' as const,
  created_at: '2026-12-01T00:00:00Z',
};

vi.mock('@/lib/api/auth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/auth')>('@/lib/api/auth');
  return {
    ...actual,
    requireMember: vi.fn(async () => ({
      ok: true,
      ctx: {
        trip: tripObj,
        member: {
          id: adminId,
          trip_id: tripId,
          name: 'Adm',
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
      if (table === 'trips') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: tripObj, error: null }),
            }),
          }),
        };
      }
      if (table === 'stops') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                returns: async () => ({
                  data: [
                    { id: stop1Id, position: 0 },
                    { id: stop2Id, position: 1 },
                    { id: stop3Id, position: 2 },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'members') {
        return {
          select: () => ({
            eq: (col: string) => {
              if (col === 'id') {
                return {
                  maybeSingle: async () => ({
                    data: {
                      id: memberId,
                      trip_id: tripId,
                      name: 'Gsm',
                      role: 'member',
                      joined_on: '2026-12-01',
                      left_on: null,
                      board_stop_id: null,
                      alight_stop_id: null,
                      created_at: '2026-12-01T00:00:00Z',
                    },
                    error: null,
                  }),
                };
              }
              return {
                returns: async () => ({
                  data: [{ id: adminId, name: 'Adm' }],
                  error: null,
                }),
              };
            },
          }),
          update: (updates: Record<string, unknown>) => ({
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: memberId,
                    trip_id: tripId,
                    name: 'Gsm',
                    role: 'member',
                    joined_on: '2026-12-01',
                    left_on: null,
                    ...updates,
                    created_at: '2026-12-01T00:00:00Z',
                  },
                  error: null,
                }),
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

import { PATCH as patchMember } from '@/app/api/members/[id]/route';
import { POST as postJoin } from '@/app/api/join/route';

describe('Step 3: Member journey stop validation (PATCH member + POST join)', () => {
  it('PATCH /api/members/[id] accepts valid in-order stops', async () => {
    const req = new NextRequest(`http://localhost/api/members/${memberId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-member-id': adminId },
      body: JSON.stringify({ board_stop_id: stop1Id, alight_stop_id: stop2Id }),
    });
    const res = await patchMember(req, { params: Promise.resolve({ id: memberId }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.member.board_stop_id).toBe(stop1Id);
    expect(json.member.alight_stop_id).toBe(stop2Id);
  });

  it('PATCH /api/members/[id] rejects a stop from another trip with 400', async () => {
    const req = new NextRequest(`http://localhost/api/members/${memberId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-member-id': adminId },
      body: JSON.stringify({ board_stop_id: otherTripStopId, alight_stop_id: stop3Id }),
    });
    const res = await patchMember(req, { params: Promise.resolve({ id: memberId }) });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('does not belong to this trip');
  });

  it('PATCH /api/members/[id] rejects reversed stop order (board > alight) with 400', async () => {
    const req = new NextRequest(`http://localhost/api/members/${memberId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-member-id': adminId },
      body: JSON.stringify({ board_stop_id: stop3Id, alight_stop_id: stop1Id }),
    });
    const res = await patchMember(req, { params: Promise.resolve({ id: memberId }) });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('at or before alight stop');
  });

  it('POST /api/join accepts valid stops and rejects reversed stops with 400', async () => {
    const okReq = new NextRequest('http://localhost/api/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        joinCode: 'PAT123',
        name: 'Riya',
        board_stop_id: stop2Id,
        alight_stop_id: stop3Id,
      }),
    });
    const okRes = await postJoin(okReq);
    expect(okRes.status).toBe(201);

    const badReq = new NextRequest('http://localhost/api/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        joinCode: 'PAT123',
        name: 'Karan',
        board_stop_id: stop3Id,
        alight_stop_id: stop2Id,
      }),
    });
    const badRes = await postJoin(badReq);
    expect(badRes.status).toBe(400);
  });
});
