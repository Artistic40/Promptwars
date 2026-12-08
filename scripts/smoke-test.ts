/**
 * End-to-end smoke test against the running Next.js API + real Supabase DB.
 * Run with: npx tsx scripts/smoke-test.ts (requires `npm run dev` running).
 */

import { api, assert, BASE_URL } from './client';

async function main() {
  console.log(`Running smoke test against ${BASE_URL}...`);

  // 1. Create trip as Aman
  const createRes = await api<{ tripId: string; memberId: string; joinCode: string }>(
    '/api/trips',
    {
      method: 'POST',
      body: JSON.stringify({
        name: 'Smoke Test Rajasthan',
        origin: 'Delhi',
        destination: 'Udaipur',
        start_date: '2026-12-01',
        end_date: '2026-12-06',
        currency: 'INR',
        creator_name: 'Aman',
      }),
    },
  );
  assert(createRes.status === 201, `Create trip failed: ${JSON.stringify(createRes.data)}`);
  const { tripId, memberId: amanId, joinCode } = createRes.data;
  console.log(`Created trip ${tripId} (joinCode=${joinCode}), Aman=${amanId}`);

  // 2. Join Riya, Karan, Neha
  const riyaJoin = await api<{ tripId: string; memberId: string }>('/api/join', {
    method: 'POST',
    body: JSON.stringify({ joinCode, name: 'Riya' }),
  });
  const karanJoin = await api<{ tripId: string; memberId: string }>('/api/join', {
    method: 'POST',
    body: JSON.stringify({ joinCode, name: 'Karan' }),
  });
  const nehaJoin = await api<{ tripId: string; memberId: string }>('/api/join', {
    method: 'POST',
    body: JSON.stringify({ joinCode, name: 'Neha' }),
  });

  const riyaId = riyaJoin.data.memberId;
  const karanId = karanJoin.data.memberId;
  const nehaId = nehaJoin.data.memberId;

  // Set joined_on dates so Riya & Karan are Day 1 and Neha is Day 4
  await api(`/api/members/${riyaId}`, { method: 'PATCH', body: JSON.stringify({ joined_on: '2026-12-01' }) }, amanId);
  await api(`/api/members/${karanId}`, { method: 'PATCH', body: JSON.stringify({ joined_on: '2026-12-01' }) }, amanId);
  await api(`/api/members/${nehaId}`, { method: 'PATCH', body: JSON.stringify({ joined_on: '2026-12-04' }) }, amanId);
  console.log('Joined Riya, Karan (Day 1) and Neha (Day 4)');

  // 3. Add stops & insert a middle stop
  const tripData = await api<{ stops: Array<{ id: string; name: string; position: number }> }>(
    `/api/trips/${tripId}`,
    {},
    amanId,
  );
  const delhiId = tripData.data.stops[0].id;
  const jaipurRes = await api<{ stop: { id: string } }>(
    `/api/trips/${tripId}/stops`,
    { method: 'POST', body: JSON.stringify({ afterStopId: delhiId, name: 'Jaipur' }) },
    amanId,
  );
  assert(jaipurRes.status === 201, 'Insert Jaipur failed');

  const ajmerRes = await api<{ stop: { id: string } }>(
    `/api/trips/${tripId}/stops`,
    { method: 'POST', body: JSON.stringify({ afterStopId: jaipurRes.data.stop.id, name: 'Ajmer' }) },
    amanId,
  );
  assert(ajmerRes.status === 201, 'Insert middle stop Ajmer failed');
  console.log('Added Jaipur and middle stop Ajmer');

  // 4. Neha adding an expense dated before her joined_on must be rejected, and succeed only with admin override
  const nehaRejected = await api<{ error: string }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Pre-join snack',
        amount: '300',
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId, nehaId],
        override: false,
      }),
    },
    nehaId,
  );
  assert(nehaRejected.status === 400, `Expected 400 for ineligible Neha, got ${nehaRejected.status}`);
  console.log('Ineligible Neha expense rejected (400):', nehaRejected.data.error);

  const nehaNonAdminOverride = await api<{ error: string }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Pre-join snack',
        amount: '300',
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId, nehaId],
        override: true,
      }),
    },
    nehaId,
  );
  assert(nehaNonAdminOverride.status === 403, `Expected 403 for non-admin override, got ${nehaNonAdminOverride.status}`);
  console.log('Non-admin override rejected (403):', nehaNonAdminOverride.data.error);

  const adminOverride = await api<{ expense: { id: string } }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Pre-join snack (override)',
        amount: '300',
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId, nehaId],
        override: true,
      }),
    },
    amanId,
  );
  assert(adminOverride.status === 201, `Expected 201 for admin override, got ${adminOverride.status}`);
  console.log('Admin override succeeded (201), deleting test expense before Fixture A...');
  await api(`/api/expenses/${adminOverride.data.expense.id}`, { method: 'DELETE' }, amanId);

  // 5. Add the three Fixture A expenses
  const exp1 = await api(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Jaipur hotel',
        amount: '9000',
        category: 'stay',
        expense_date: '2026-12-01',
        paid_by: amanId,
        split_type: 'equal',
        is_fixed: true,
        participant_ids: [amanId, riyaId, karanId],
      }),
    },
    amanId,
  );
  assert(exp1.status === 201, 'Fixture A expense 1 failed');

  const exp2 = await api(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Dinner',
        amount: '2400',
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: riyaId,
        split_type: 'equal',
        participant_ids: [amanId, riyaId, karanId],
      }),
    },
    riyaId,
  );
  assert(exp2.status === 201, 'Fixture A expense 2 failed');

  const exp3 = await api(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Scooter rental',
        amount: '1200',
        category: 'transport',
        expense_date: '2026-12-04',
        paid_by: karanId,
        split_type: 'equal',
        participant_ids: [amanId, riyaId, karanId, nehaId],
      }),
    },
    karanId,
  );
  assert(exp3.status === 201, 'Fixture A expense 3 failed');

  // 6. Fetch summary and verify Fixture A settlement
  const summaryRes = await api<{
    settlements: Array<{ from: string; to: string; amountMinor: number }>;
  }>(`/api/trips/${tripId}/summary`, {}, amanId);
  assert(summaryRes.status === 200, 'Summary fetch failed');

  const nameById: Record<string, string> = {
    [amanId]: 'Aman',
    [riyaId]: 'Riya',
    [karanId]: 'Karan',
    [nehaId]: 'Neha',
  };

  console.log('Fixture A Settlement:');
  for (const s of summaryRes.data.settlements) {
    console.log(`  ${nameById[s.from]} pays ${nameById[s.to]} ${s.amountMinor / 100}`);
  }

  // 7. Test requestId idempotency: posting the same requestId twice creates only one expense
  const reqId = `smoke-idemp-${Date.now()}`;
  const idemPayload = {
    title: 'Idempotency check coffee',
    amount: '250',
    category: 'food',
    expense_date: '2026-12-04',
    paid_by: amanId,
    split_type: 'equal',
    participant_ids: [amanId, riyaId],
    requestId: reqId,
  };
  const firstPost = await api<{ expense: { id: string } }>(
    `/api/trips/${tripId}/expenses`,
    { method: 'POST', body: JSON.stringify(idemPayload) },
    amanId,
  );
  const secondPost = await api<{ expense: { id: string } }>(
    `/api/trips/${tripId}/expenses`,
    { method: 'POST', body: JSON.stringify(idemPayload) },
    amanId,
  );
  assert(firstPost.status === 201, `Expected 201 on first post, got ${firstPost.status}`);
  assert(secondPost.status === 200, `Expected 200 on duplicate requestId, got ${secondPost.status}`);
  assert(
    firstPost.data.expense.id === secondPost.data.expense.id,
    'Duplicate requestId must return the exact same expense id',
  );
  console.log(
    `Idempotency check PASSED: first=${firstPost.status} (${firstPost.data.expense.id}), second=${secondPost.status} (${secondPost.data.expense.id})`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
