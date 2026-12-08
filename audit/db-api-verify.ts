import 'dotenv/config';
import { config } from 'dotenv';
config({ path: '.env.local' });

import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

async function api<T>(path: string, init: RequestInit = {}, memberId?: string): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (memberId) headers['x-member-id'] = memberId;
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers, cache: 'no-store' });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

async function main() {
  console.log(`Testing payments, advance, activity, and pinned note against ${BASE_URL}...`);

  const created = await api<{ tripId: string; memberId: string; joinCode: string }>('/api/trips', {
    method: 'POST',
    body: JSON.stringify({
      name: 'DB Sync Live Verify',
      origin: 'Delhi',
      destination: 'Jaipur',
      start_date: '2026-12-01',
      end_date: '2026-12-05',
      currency: 'INR',
      creator_name: 'Aman',
    }),
  });
  if (created.status !== 201) throw new Error(`Trip create failed: ${JSON.stringify(created)}`);
  const { tripId, memberId: amanId, joinCode } = created.data;

  const riyaJoin = await api<{ memberId: string }>('/api/join', {
    method: 'POST',
    body: JSON.stringify({ joinCode, name: 'Riya' }),
  });
  const riyaId = riyaJoin.data.memberId;
  await api(`/api/members/${riyaId}`, {
    method: 'PATCH',
    body: JSON.stringify({ joined_on: '2026-12-01', left_on: null }),
  }, amanId);

  // 1. Pinned note: set via PATCH /api/trips/[id] and read back via GET /api/trips/[id]
  const noteText = 'Ground rules: log expenses same day.';
  const patchTrip = await api<{ trip: { pinned_note?: string | null } }>(
    `/api/trips/${tripId}`,
    { method: 'PATCH', body: JSON.stringify({ pinned_note: noteText }) },
    amanId,
  );
  const getTrip = await api<{ trip: { pinned_note?: string | null } }>(`/api/trips/${tripId}`, {}, amanId);
  console.log('1. Pinned note PATCH status:', patchTrip.status, '| GET pinned_note:', JSON.stringify(getTrip.data.trip.pinned_note));
  if (getTrip.data.trip.pinned_note !== noteText) {
    throw new Error('Pinned note did not persist');
  }

  // 2. Payment (pending -> confirmed)
  const payPending = await api<{ payment: { id: string; status: string; amount_minor: number } }>(
    `/api/trips/${tripId}/payments`,
    {
      method: 'POST',
      body: JSON.stringify({
        from_member_id: riyaId,
        to_member_id: amanId,
        amount: '500',
        kind: 'settlement',
        note: 'Partial settlement',
        requestId: randomUUID(),
      }),
    },
    riyaId,
  );
  if (payPending.status !== 201) throw new Error(`Payment POST failed: ${JSON.stringify(payPending)}`);
  console.log('2a. Payment pending created:', payPending.data.payment.id, 'status=', payPending.data.payment.status);

  const payConfirm = await api<{ payment: { id: string; status: string } }>(
    `/api/payments/${payPending.data.payment.id}`,
    { method: 'PATCH', body: JSON.stringify({ status: 'confirmed' }) },
    amanId,
  );
  if (payConfirm.status !== 200 || payConfirm.data.payment.status !== 'confirmed') {
    throw new Error(`Payment confirm failed: ${JSON.stringify(payConfirm)}`);
  }
  console.log('2b. Payment confirmed:', payConfirm.data.payment.id, 'status=', payConfirm.data.payment.status);

  // 3. Advance payment
  const advRes = await api<{ payment: { id: string; kind: string; status: string; amount_minor: number } }>(
    `/api/trips/${tripId}/payments`,
    {
      method: 'POST',
      body: JSON.stringify({
        from_member_id: riyaId,
        to_member_id: amanId,
        amount: '1000',
        kind: 'advance',
        note: 'Hotel advance',
        auto_confirm: true,
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  if (advRes.status !== 201) throw new Error(`Advance POST failed: ${JSON.stringify(advRes)}`);
  console.log('3. Advance recorded:', advRes.data.payment.id, 'kind=', advRes.data.payment.kind, 'status=', advRes.data.payment.status, 'amount_minor=', advRes.data.payment.amount_minor);

  // 4. Activity entry via expense query (flag) -> writes to trip_updates
  const expRes = await api<{ expense: { id: string } }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Cab',
        amount: '600',
        category: 'transport',
        expense_date: '2026-12-02',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId, riyaId],
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  const flagRes = await api<{ flag: { id: string; status: string } }>(
    `/api/expenses/${expRes.data.expense.id}/flag`,
    { method: 'POST', body: JSON.stringify({ note: 'Check fare' }) },
    riyaId,
  );
  if (flagRes.status !== 201) throw new Error(`Flag POST failed: ${JSON.stringify(flagRes)}`);

  const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: updates, error: updErr } = await sb
    .from('trip_updates')
    .select('kind, message')
    .eq('trip_id', tripId);
  if (updErr || !updates || updates.length === 0) {
    throw new Error(`trip_updates check failed: ${updErr?.message ?? 'empty'}`);
  }
  console.log('4. Activity entry in trip_updates:', JSON.stringify(updates));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
