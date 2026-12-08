const BASE = 'http://localhost:3000';

interface ApiRes<T = unknown> {
  status: number;
  data: T;
}

async function req<T = Record<string, unknown>>(
  path: string,
  options: RequestInit = {},
  memberId?: string,
): Promise<ApiRes<T>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (memberId) headers['x-member-id'] = memberId;
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  const results: Array<{ check: string; status: string; detail: string }> = [];
  const record = (check: string, pass: boolean, detail: string) => {
    results.push({ check, status: pass ? 'PASS' : 'FAIL', detail });
    if (!pass) console.error(`[FAIL] ${check}: ${detail}`);
    else console.log(`[PASS] ${check}: ${detail}`);
  };

  // 1. Create trip
  const createRes = await req<{ tripId: string; memberId: string; joinCode: string }>(
    '/api/trips',
    {
      method: 'POST',
      body: JSON.stringify({
        name: 'Audit Spec Trip',
        origin: 'Delhi',
        destination: 'Udaipur',
        start_date: '2026-12-01',
        end_date: '2026-12-06',
        currency: 'INR',
        creator_name: 'Aman',
      }),
    },
  );
  assert(createRes.status === 201, `Expected 201, got ${createRes.status}`);
  const { tripId, memberId: amanId, joinCode } = createRes.data;
  record(
    'Create trip + origin/dest stops',
    createRes.status === 201 && /^[A-Z0-9]{6}$/.test(joinCode),
    `tripId=${tripId}, joinCode=${joinCode}`,
  );

  // 2. PATCH /api/trips/[id] before expense (currency unlocked)
  const patchCurr1 = await req<{ trip: { currency: string } }>(
    `/api/trips/${tripId}`,
    { method: 'PATCH', body: JSON.stringify({ currency: 'USD', name: 'Audit Trip Edited' }) },
    amanId,
  );
  record(
    'PATCH /api/trips/[id] currency unlocked before expense',
    patchCurr1.status === 200 && patchCurr1.data.trip.currency === 'USD',
    `status=${patchCurr1.status}, currency=${patchCurr1.data.trip?.currency}`,
  );
  // Revert to INR
  await req(
    `/api/trips/${tripId}`,
    { method: 'PATCH', body: JSON.stringify({ currency: 'INR' }) },
    amanId,
  );

  // 3. Join trip (case-insensitive + trimmed) & duplicate name rejection
  const joinNeha = await req<{ tripId: string; memberId: string }>(
    '/api/join',
    {
      method: 'POST',
      body: JSON.stringify({ joinCode: `  ${joinCode.toLowerCase()}  `, name: 'Neha' }),
    },
  );
  const nehaId = joinNeha.data.memberId;
  record(
    'Join trip case-insensitive + trimmed',
    joinNeha.status === 201 && Boolean(nehaId),
    `status=${joinNeha.status}, nehaId=${nehaId}`,
  );

  const dupName = await req<{ error: string }>(
    '/api/join',
    { method: 'POST', body: JSON.stringify({ joinCode, name: 'neha' }) },
  );
  record(
    'Duplicate member name (case-insensitive) rejected',
    dupName.status === 409,
    `status=${dupName.status}, error=${dupName.data.error}`,
  );

  // Non-admin PATCH trip rejected
  const nonAdminPatch = await req<{ error: string }>(
    `/api/trips/${tripId}`,
    { method: 'PATCH', body: JSON.stringify({ name: 'Hacked' }) },
    nehaId,
  );
  record(
    'Non-admin PATCH /api/trips/[id] rejected 403',
    nonAdminPatch.status === 403,
    `status=${nonAdminPatch.status}, error=${nonAdminPatch.data.error}`,
  );

  // Set Neha joined_on to Day 4
  const patchNeha = await req<{ member: { joined_on: string } }>(
    `/api/members/${nehaId}`,
    { method: 'PATCH', body: JSON.stringify({ joined_on: '2026-12-04' }) },
    amanId,
  );
  record(
    'Admin edit member joined_on',
    patchNeha.status === 200 && patchNeha.data.member.joined_on === '2026-12-04',
    `status=${patchNeha.status}`,
  );

  // 4. Stops: GET stops, insert middle stop with arrive_at, depart_at, stay_minutes, lat, lng
  const getTrip1 = await req<{
    stops: Array<{ id: string; position: number; name: string; version: number }>;
  }>(`/api/trips/${tripId}`, {}, amanId);
  const originStop = getTrip1.data.stops[0];
  const destStop = getTrip1.data.stops[1];

  const insertStop = await req<{
    stop: {
      id: string;
      position: number;
      arrive_at: string | null;
      depart_at: string | null;
      stay_minutes: number | null;
      lat: number | null;
      lng: number | null;
      mode_to_next: string | null;
      version: number;
    };
  }>(
    `/api/trips/${tripId}/stops`,
    {
      method: 'POST',
      body: JSON.stringify({
        afterStopId: originStop.id,
        name: 'Jaipur',
        arrive_at: '2026-12-01T11:00:00Z',
        depart_at: '2026-12-02T11:00:00Z',
        stay_minutes: 1440,
        notes: 'Pink City',
        lat: 26.9124,
        lng: 75.7873,
      }),
    },
    amanId,
  );
  const jaipurStop = insertStop.data.stop;
  record(
    'Insert middle stop with arrive/depart/stay/lat/lng',
    insertStop.status === 201 &&
      jaipurStop.position === 1 &&
      jaipurStop.stay_minutes === 1440 &&
      jaipurStop.lat === 26.9124,
    `status=${insertStop.status}, pos=${jaipurStop.position}, lat=${jaipurStop.lat}`,
  );

  // 5. Optimistic locking on stop
  const patchStopOk = await req<{ stop: { version: number } }>(
    `/api/stops/${jaipurStop.id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ version: jaipurStop.version, mode_to_next: 'train' }),
    },
    amanId,
  );
  const patchStopStale = await req<{ error: string }>(
    `/api/stops/${jaipurStop.id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ version: jaipurStop.version, notes: 'Stale write' }),
    },
    amanId,
  );
  record(
    'Stop optimistic locking 409 on stale version',
    patchStopOk.status === 200 && patchStopStale.status === 409,
    `ok=${patchStopOk.status}, stale=${patchStopStale.status}, msg=${patchStopStale.data.error}`,
  );

  // 6. Origin/dest delete protection
  const delOrigin = await req<{ error: string }>(
    `/api/stops/${originStop.id}`,
    { method: 'DELETE' },
    amanId,
  );
  const delDest = await req<{ error: string }>(
    `/api/stops/${destStop.id}`,
    { method: 'DELETE' },
    amanId,
  );
  record(
    'Origin & destination delete rejected',
    delOrigin.status === 400 && delDest.status === 400,
    `origin=${delOrigin.status} (${delOrigin.data.error}), dest=${delDest.status}`,
  );

  // 7. Expenses: idempotency, late joiner, override, currency lock
  const reqId = `audit-${Date.now()}`;
  const exp1 = await req<{ expense: { id: string; version: number } }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Hotel',
        amount: '1000.00',
        category: 'stay',
        expense_date: '2026-12-01',
        paid_by: amanId,
        split_type: 'equal',
        is_fixed: true,
        participant_ids: [amanId],
        requestId: reqId,
      }),
    },
    amanId,
  );
  const exp1Dup = await req<{ expense: { id: string } }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Hotel',
        amount: '1000.00',
        category: 'stay',
        expense_date: '2026-12-01',
        paid_by: amanId,
        split_type: 'equal',
        is_fixed: true,
        participant_ids: [amanId],
        requestId: reqId,
      }),
    },
    amanId,
  );
  record(
    'Expense requestId idempotency',
    exp1.status === 201 && exp1Dup.status === 200 && exp1.data.expense.id === exp1Dup.data.expense.id,
    `first=${exp1.status}, dup=${exp1Dup.status}, sameId=${exp1.data.expense?.id === exp1Dup.data.expense?.id}`,
  );

  // Currency locked after first expense
  const patchCurrLocked = await req<{ error: string }>(
    `/api/trips/${tripId}`,
    { method: 'PATCH', body: JSON.stringify({ currency: 'USD' }) },
    amanId,
  );
  record(
    'Currency locked after first expense',
    patchCurrLocked.status === 400,
    `status=${patchCurrLocked.status}, error=${patchCurrLocked.data.error}`,
  );

  // Late joiner without override -> 400
  const lateNoOverride = await req<{ error: string }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Day 1 Dinner',
        amount: '500',
        category: 'food',
        expense_date: '2026-12-01',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId, nehaId],
      }),
    },
    amanId,
  );
  record(
    'Ineligible late joiner rejected without override',
    lateNoOverride.status === 400,
    `status=${lateNoOverride.status}, error=${lateNoOverride.data.error}`,
  );

  // Non-admin override -> 403
  const nonAdminOverride = await req<{ error: string }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Day 1 Dinner',
        amount: '500',
        category: 'food',
        expense_date: '2026-12-01',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId, nehaId],
        override: true,
      }),
    },
    nehaId,
  );
  record(
    'Non-admin override rejected 403',
    nonAdminOverride.status === 403,
    `status=${nonAdminOverride.status}, error=${nonAdminOverride.data.error}`,
  );

  // Admin override -> 201 with is_override=true
  const adminOverride = await req<{
    expense: { expense_shares: Array<{ member_id: string; is_override: boolean }> };
  }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Day 1 Dinner',
        amount: '500',
        category: 'food',
        expense_date: '2026-12-01',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId, nehaId],
        override: true,
      }),
    },
    amanId,
  );
  const nehaShare = adminOverride.data.expense?.expense_shares.find((s) => s.member_id === nehaId);
  record(
    'Admin override marks is_override=true',
    adminOverride.status === 201 && nehaShare?.is_override === true,
    `status=${adminOverride.status}, is_override=${nehaShare?.is_override}`,
  );

  // Expense date outside trip range -> 400
  const outOfRange = await req<{ error: string }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Future expense',
        amount: '100',
        category: 'other',
        expense_date: '2026-12-10',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId],
      }),
    },
    amanId,
  );
  record(
    'Expense date outside trip dates rejected 400',
    outOfRange.status === 400,
    `status=${outOfRange.status}, error=${outOfRange.data.error}`,
  );

  // Close trip -> mutations rejected with 409
  const closeRes = await req(`/api/trips/${tripId}/close`, { method: 'POST' }, amanId);
  const expOnClosed = await req<{ error: string }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'After close',
        amount: '100',
        category: 'other',
        expense_date: '2026-12-01',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId],
      }),
    },
    amanId,
  );
  const stopOnClosed = await req<{ error: string }>(
    `/api/trips/${tripId}/stops`,
    {
      method: 'POST',
      body: JSON.stringify({ afterStopId: originStop.id, name: 'ClosedStop' }),
    },
    amanId,
  );
  const memberOnClosed = await req<{ error: string }>(
    `/api/members/${nehaId}`,
    { method: 'PATCH', body: JSON.stringify({ left_on: '2026-12-05' }) },
    amanId,
  );
  record(
    'Closed trip rejects expense/stop/member changes with 409',
    closeRes.status === 200 &&
      expOnClosed.status === 409 &&
      stopOnClosed.status === 409 &&
      memberOnClosed.status === 409,
    `close=${closeRes.status}, exp=${expOnClosed.status}, stop=${stopOnClosed.status}, member=${memberOnClosed.status}`,
  );

  // Reopen trip
  const reopenRes = await req(`/api/trips/${tripId}/reopen`, { method: 'POST' }, amanId);
  record('Admin reopen trip', reopenRes.status === 200, `status=${reopenRes.status}`);

  // Demo trip + summary
  const demoRes = await req<{ tripId: string; memberId: string }>('/api/demo', {
    method: 'POST',
  });
  const demoSummary = await req<{
    totalCostMinor: number;
    balances: Record<string, { netMinor: number }>;
    settlements: Array<{ from: string; to: string; amountMinor: number }>;
  }>(`/api/trips/${demoRes.data.tripId}/summary`, {}, demoRes.data.memberId);
  const netSum = Object.values(demoSummary.data.balances ?? {}).reduce(
    (acc, b) => acc + b.netMinor,
    0,
  );
  record(
    'Demo trip + summary endpoint',
    demoRes.status === 201 && demoSummary.status === 200 && netSum === 0,
    `demoStatus=${demoRes.status}, summaryStatus=${demoSummary.status}, totalCostMinor=${demoSummary.data.totalCostMinor}, netSum=${netSum}`,
  );

  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nSummary: ${results.length - failed}/${results.length} passed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
