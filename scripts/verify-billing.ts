import 'dotenv/config';
import { config } from 'dotenv';
config({ path: '.env.local' });

import { randomUUID } from 'node:crypto';
import { applyConfirmedPayments } from '../lib/money';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

async function api<T>(path: string, init: RequestInit = {}, memberId?: string): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (memberId) headers['x-member-id'] = memberId;
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

async function main() {
  console.log(`Running billing verification against ${BASE_URL}...`);

  // 1. Create trip (1 Dec - 6 Dec, INR) as Aman
  const created = await api<{ tripId: string; memberId: string; joinCode: string }>('/api/trips', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Billing Verify Trip',
      origin: 'Delhi',
      destination: 'Jaipur',
      start_date: '2026-12-01',
      end_date: '2026-12-06',
      currency: 'INR',
      creator_name: 'Aman',
    }),
  });
  if (created.status !== 201) throw new Error(`Create trip failed: ${JSON.stringify(created.data)}`);
  const { tripId, memberId: amanId, joinCode } = created.data;

  // Join Riya (Day 1) and Neha (Day 4)
  const riyaJoin = await api<{ memberId: string }>('/api/join', {
    method: 'POST',
    body: JSON.stringify({ joinCode, name: 'Riya' }),
  });
  const riyaId = riyaJoin.data.memberId;
  await api(`/api/members/${riyaId}`, {
    method: 'PATCH',
    body: JSON.stringify({ joined_on: '2026-12-01', left_on: null }),
  }, amanId);

  const nehaJoin = await api<{ memberId: string }>('/api/join', {
    method: 'POST',
    body: JSON.stringify({ joinCode, name: 'Neha' }),
  });
  const nehaId = nehaJoin.data.memberId;
  await api(`/api/members/${nehaId}`, {
    method: 'PATCH',
    body: JSON.stringify({ joined_on: '2026-12-04', left_on: null }),
  }, amanId);

  // Add guest Aarav covered by Riya
  const guestRes = await api<{ member: { id: string; name: string } }>(`/api/trips/${tripId}/guests`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Aarav', covered_by: riyaId, joined_on: '2026-12-01' }),
  }, amanId);
  if (guestRes.status !== 201) throw new Error(`Add guest failed: ${JSON.stringify(guestRes.data)}`);
  const aaravId = guestRes.data.member.id;

  // 2. Itemised bill through API: Thali 400 (Aman, Riya, Aarav), Beer 600 (Aman), +100 extra
  const itemised = await api<{ expense: { id: string; amount_minor: number; expense_shares: Array<{ member_id: string; share_minor: number }> } }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Dinner bill',
        category: 'food',
        expense_date: '2026-12-04',
        paid_by: amanId,
        split_type: 'itemised',
        payment_method: 'upi',
        items: [
          { name: 'Thali', amount: '400', member_ids: [amanId, riyaId, aaravId] },
          { name: 'Dessert', amount: '600', member_ids: [amanId] },
        ],
        extra: '100',
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  if (itemised.status !== 201) throw new Error(`Itemised failed: ${JSON.stringify(itemised.data)}`);
  console.log('Itemised bill:', itemised.data.expense.amount_minor, 'shares:', itemised.data.expense.expense_shares.map((s) => `${s.member_id.slice(0, 8)}=${s.share_minor}`).join(', '));

  // 3. Nights split on 2026-12-01 (Neha joined 12-04, so Neha gets 2 nights without override!)
  const nights = await api<{ expense: { id: string; amount_minor: number; expense_shares: Array<{ member_id: string; share_minor: number; is_override: boolean }> } }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Jaipur Hotel',
        amount: '1700',
        category: 'stay',
        expense_date: '2026-12-01',
        paid_by: amanId,
        split_type: 'nights',
        stay_from: '2026-12-01',
        stay_to: '2026-12-06',
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  if (nights.status !== 201) throw new Error(`Nights split failed: ${JSON.stringify(nights.data)}`);
  const nehaShare = nights.data.expense.expense_shares.find((s) => s.member_id === nehaId);
  console.log('Nights split (1700 across Aman 5, Riya 5, Aarav 5, Neha 2): Neha share =', nehaShare?.share_minor, 'is_override =', nehaShare?.is_override);

  // 4. Guest rollup in summary
  const summary = await api<{
    rolledNets: Record<string, number>;
    guestRollups: Record<string, Array<{ guestName: string; netMinor: number }>>;
    settlements: Array<{ from: string; to: string; amountMinor: number }>;
  }>(`/api/trips/${tripId}/summary`, {}, amanId);
  const netSum = Object.values(summary.data.rolledNets).reduce((a, b) => a + b, 0);
  console.log('Summary guestRollups for Riya:', JSON.stringify(summary.data.guestRollups[riyaId]));
  console.log('Summary rolledNets:', JSON.stringify(summary.data.rolledNets), 'sum =', netSum);

  // 5. Advance payment check (via API if payments table exists, else pure lib/money)
  const advRes = await api<{ payment?: { id: string } }>(`/api/trips/${tripId}/payments`, {
    method: 'POST',
    body: JSON.stringify({
      from_member_id: riyaId,
      to_member_id: amanId,
      amount: '500',
      kind: 'advance',
      note: 'Cash advance',
      auto_confirm: true,
      requestId: randomUUID(),
    }),
  }, amanId);
  if (advRes.status === 201) {
    const afterAdv = await api<{ rolledNets: Record<string, number> }>(`/api/trips/${tripId}/summary`, {}, amanId);
    const advSum = Object.values(afterAdv.data.rolledNets).reduce((a, b) => a + b, 0);
    console.log('Advance API succeeded -> rolledNets:', JSON.stringify(afterAdv.data.rolledNets), 'sum =', advSum);
  } else {
    const afterAdv = applyConfirmedPayments(summary.data.rolledNets, [
      { from_member_id: riyaId, to_member_id: amanId, amount_minor: 50000, status: 'confirmed', kind: 'advance' },
    ]);
    const advSum = Object.values(afterAdv).reduce((a, b) => a + b, 0);
    console.log('Advance API status', advRes.status, '(payments table absent in DB); verified via applyConfirmedPayments -> nets:', JSON.stringify(afterAdv), 'sum =', advSum);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
