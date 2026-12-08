import 'dotenv/config';
import { config } from 'dotenv';
config({ path: '.env.local' });

import { randomUUID } from 'node:crypto';

const BASE_URL = process.env.BASE_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3100';

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, detail?: string) {
  if (ok) {
    passed++;
    console.log(`[PASS] ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.log(`[FAIL] ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function req<T>(
  path: string,
  init: RequestInit = {},
  memberId?: string,
): Promise<{ status: number; headers: Headers; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (memberId) headers['x-member-id'] = memberId;
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers, cache: 'no-store' });
  const text = await res.text();
  let data: T = {} as T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    // non-json
  }
  return { status: res.status, headers: res.headers, data };
}

async function main() {
  console.log(`Running full journey check against ${BASE_URL}...`);

  // 1. Aman creates Rajasthan trip
  const createRes = await req<{ tripId: string; memberId: string; joinCode: string }>('/api/trips', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Rajasthan Journey',
      origin: 'Delhi',
      destination: 'Udaipur',
      start_date: '2026-12-01',
      end_date: '2026-12-06',
      currency: 'INR',
      creator_name: 'Aman',
    }),
  });
  check('1. Aman creates trip', createRes.status === 201, `tripId=${createRes.data.tripId}`);
  const { tripId, memberId: amanId, joinCode } = createRes.data;

  // 2. Riya joins with uppercase, Karan joins with lowercase code
  const riyaJoin = await req<{ memberId: string }>('/api/join', {
    method: 'POST',
    body: JSON.stringify({ joinCode, name: 'Riya' }),
  });
  const karanJoin = await req<{ memberId: string }>('/api/join', {
    method: 'POST',
    body: JSON.stringify({ joinCode: joinCode.toLowerCase(), name: 'Karan' }),
  });
  check('2. Riya & Karan join (incl. lowercase code)', riyaJoin.status === 201 && karanJoin.status === 201);
  const riyaId = riyaJoin.data.memberId;
  const karanId = karanJoin.data.memberId;

  await req(`/api/members/${riyaId}`, {
    method: 'PATCH',
    body: JSON.stringify({ joined_on: '2026-12-01', left_on: null }),
  }, amanId);
  await req(`/api/members/${karanId}`, {
    method: 'PATCH',
    body: JSON.stringify({ joined_on: '2026-12-01', left_on: null }),
  }, amanId);

  // 3. Stops: origin, destination, insert Jaipur & Ajmer, set/change mode
  const tripGet1 = await req<{
    stops: Array<{ id: string; name: string; position: number; version: number }>;
  }>(`/api/trips/${tripId}`, {}, amanId);
  const cacheCtl = tripGet1.headers.get('cache-control') ?? '';
  check('3a. GET /api/trips/[id] has Cache-Control: no-store', cacheCtl.includes('no-store'), cacheCtl);

  const delhi = tripGet1.data.stops[0];
  const jaipurIns = await req<{ stop: { id: string; version: number } }>(
    `/api/trips/${tripId}/stops`,
    { method: 'POST', body: JSON.stringify({ afterStopId: delhi.id, name: 'Jaipur' }) },
    amanId,
  );
  const ajmerIns = await req<{ stop: { id: string; version: number } }>(
    `/api/trips/${tripId}/stops`,
    { method: 'POST', body: JSON.stringify({ afterStopId: jaipurIns.data.stop.id, name: 'Ajmer' }) },
    amanId,
  );
  const modeSet = await req(`/api/stops/${delhi.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ version: delhi.version, mode_to_next: 'train' }),
  }, amanId);
  const modeChange = await req(`/api/stops/${jaipurIns.data.stop.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ version: jaipurIns.data.stop.version, mode_to_next: 'car' }),
  }, amanId);
  const tripGet2 = await req<{ stops: Array<{ name: string }> }>(`/api/trips/${tripId}`, {}, amanId);
  const stopNames = tripGet2.data.stops.map((s) => s.name).join('->');
  check('3b. Stops order & modes', modeSet.status === 200 && modeChange.status === 200 && stopNames === 'Delhi->Jaipur->Ajmer->Udaipur', stopNames);

  // 4. Stale data check: add expense -> immediate GET trip & summary, edit -> immediate GET, delete -> immediate GET
  const expHotel = await req<{ expense: { id: string; version: number } }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Hotel',
        amount: '6000',
        category: 'stay',
        expense_date: '2026-12-01',
        paid_by: amanId,
        split_type: 'equal',
        is_fixed: true,
        participant_ids: [amanId, riyaId, karanId],
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  const afterAddTrip = await req<{ expenses: Array<{ id: string; title: string }> }>(`/api/trips/${tripId}`, {}, amanId);
  const afterAddSum = await req<{ totalCostMinor: number }>(`/api/trips/${tripId}/summary`, {}, amanId);
  check(
    '4a. Stale check after POST expense',
    expHotel.status === 201 &&
      afterAddTrip.data.expenses.some((e) => e.id === expHotel.data.expense.id) &&
      afterAddSum.data.totalCostMinor === 600000,
  );

  // Edit expense -> immediate GET
  await req(
    `/api/expenses/${expHotel.data.expense.id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        version: expHotel.data.expense.version,
        title: 'Hotel Updated',
        amount: '6300',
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
  const afterEditSum = await req<{ totalCostMinor: number }>(`/api/trips/${tripId}/summary`, {}, amanId);
  check('4b. Stale check after PATCH expense', afterEditSum.data.totalCostMinor === 630000);

  // Add temp expense and delete -> immediate GET
  const tempExp = await req<{ expense: { id: string } }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Temp',
        amount: '100',
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId],
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  await req(`/api/expenses/${tempExp.data.expense.id}`, { method: 'DELETE' }, amanId);
  const afterDelSum = await req<{ totalCostMinor: number }>(`/api/trips/${tripId}/summary`, {}, amanId);
  check('4c. Stale check after DELETE expense', afterDelSum.data.totalCostMinor === 630000);

  // 5. Neha joins on Day 4, rejected on Day 2, accepted with admin override, non-admin override rejected
  const nehaJoin = await req<{ memberId: string }>('/api/join', {
    method: 'POST',
    body: JSON.stringify({ joinCode, name: 'Neha' }),
  });
  const nehaId = nehaJoin.data.memberId;
  await req(`/api/members/${nehaId}`, {
    method: 'PATCH',
    body: JSON.stringify({ joined_on: '2026-12-04', left_on: null }),
  }, amanId);

  const rejectNeha = await req(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Dinner',
        amount: '1200',
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: riyaId,
        split_type: 'equal',
        participant_ids: [amanId, riyaId, karanId, nehaId],
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  const nonAdminOverride = await req(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Scooter',
        amount: '800',
        category: 'transport',
        expense_date: '2026-12-02',
        paid_by: karanId,
        split_type: 'equal',
        participant_ids: [amanId, nehaId],
        override: true,
        requestId: randomUUID(),
      }),
    },
    riyaId,
  );
  const adminOverride = await req(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Scooter',
        amount: '800',
        category: 'transport',
        expense_date: '2026-12-02',
        paid_by: karanId,
        split_type: 'equal',
        participant_ids: [amanId, nehaId],
        override: true,
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  check(
    '5. Eligibility & override rules',
    rejectNeha.status === 400 && nonAdminOverride.status === 403 && adminOverride.status === 201,
  );

  // 6. Early leaver rejected on later date, bad exact split rejected, cross-trip member rejected, non-admin close/settings rejected
  await req(`/api/members/${karanId}`, {
    method: 'PATCH',
    body: JSON.stringify({ joined_on: '2026-12-01', left_on: '2026-12-03' }),
  }, amanId);
  const rejectLeft = await req(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Day 5 lunch',
        amount: '400',
        category: 'food',
        expense_date: '2026-12-05',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId, karanId],
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  const badExact = await req(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Bad exact',
        amount: '500',
        category: 'food',
        expense_date: '2026-12-05',
        paid_by: amanId,
        split_type: 'exact',
        shares: { [amanId]: 10000, [riyaId]: 10000 },
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  const otherTrip = await req<{ tripId: string; memberId: string }>('/api/trips', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Other',
      origin: 'A',
      destination: 'B',
      start_date: '2026-12-01',
      end_date: '2026-12-02',
      currency: 'INR',
      creator_name: 'Bob',
    }),
  });
  const crossTripExp = await req(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Cross trip',
        amount: '200',
        category: 'food',
        expense_date: '2026-12-05',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [otherTrip.data.memberId],
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  const nonAdminClose = await req(`/api/trips/${tripId}/close`, { method: 'POST' }, riyaId);
  const nonAdminPatch = await req(
    `/api/trips/${tripId}`,
    { method: 'PATCH', body: JSON.stringify({ name: 'Hacked' }) },
    riyaId,
  );
  check(
    '6. Validation & authorization guards',
    rejectLeft.status === 400 &&
      badExact.status === 400 &&
      crossTripExp.status === 400 &&
      nonAdminClose.status === 403 &&
      nonAdminPatch.status === 403,
  );

  // 7. Extras: itemised, nights, guest
  const itemisedRes = await req(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Thali Dinner',
        category: 'food',
        expense_date: '2026-12-05',
        paid_by: amanId,
        split_type: 'itemised',
        payment_method: 'upi',
        items: [{ name: 'Thali', amount: '400', member_ids: [amanId, riyaId, nehaId] }],
        extra: '50',
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  const nightsRes = await req(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Stay Nights',
        amount: '1000',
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
  const guestRes = await req<{ member: { id: string } }>(
    `/api/trips/${tripId}/guests`,
    { method: 'POST', body: JSON.stringify({ name: 'Aarav', covered_by: riyaId }) },
    amanId,
  );
  check(
    '7. Extras (itemised, nights, guest)',
    itemisedRes.status === 201 && nightsRes.status === 201 && guestRes.status === 201,
  );

  // 8. Concurrent stop edit (409) & concurrent stop inserts
  const latestAjmer = ajmerIns.data.stop;
  const [editA, editB] = await Promise.all([
    req(`/api/stops/${latestAjmer.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ version: latestAjmer.version, notes: 'A' }),
    }, amanId),
    req(`/api/stops/${latestAjmer.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ version: latestAjmer.version, notes: 'B' }),
    }, riyaId),
  ]);
  const [insA, insB] = await Promise.all([
    req(`/api/trips/${tripId}/stops`, {
      method: 'POST',
      body: JSON.stringify({ afterStopId: delhi.id, name: 'StopA' }),
    }, amanId),
    req(`/api/trips/${tripId}/stops`, {
      method: 'POST',
      body: JSON.stringify({ afterStopId: delhi.id, name: 'StopB' }),
    }, riyaId),
  ]);
  check(
    '8. Concurrency (409 on same stop + dual inserts)',
    [editA.status, editB.status].sort().join(',') === '200,409' &&
      insA.status === 201 &&
      insB.status === 201,
  );

  // 9. Close trip -> 409 on expense & stop; summary invariants; reopen works
  const closeRes = await req(`/api/trips/${tripId}/close`, { method: 'POST' }, amanId);
  const closedExp = await req(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Late',
        amount: '100',
        category: 'food',
        expense_date: '2026-12-05',
        paid_by: amanId,
        split_type: 'equal',
        participant_ids: [amanId],
        requestId: randomUUID(),
      }),
    },
    amanId,
  );
  const closedStop = await req(
    `/api/trips/${tripId}/stops`,
    { method: 'POST', body: JSON.stringify({ afterStopId: delhi.id, name: 'Blocked' }) },
    amanId,
  );
  const sumRes = await req<{
    totalCostMinor: number;
    categoryBreakdownMinor: Record<string, number>;
    dayWiseTrend: Array<{ totalMinor: number }>;
    rolledNets: Record<string, number>;
    settlements: Array<{ from: string; to: string; amountMinor: number }>;
  }>(`/api/trips/${tripId}/summary`, {}, amanId);

  const catSum = Object.values(sumRes.data.categoryBreakdownMinor).reduce((a, b) => a + b, 0);
  const daySum = sumRes.data.dayWiseTrend.reduce((a, b) => a + b.totalMinor, 0);
  const postNets = { ...sumRes.data.rolledNets };
  for (const s of sumRes.data.settlements) {
    postNets[s.from] += s.amountMinor;
    postNets[s.to] -= s.amountMinor;
  }
  const allZero = Object.values(postNets).every((v) => v === 0);
  const reopenRes = await req(`/api/trips/${tripId}/reopen`, { method: 'POST' }, amanId);

  check(
    '9. Close 409 guards, summary invariants, settlement zeroes balances, reopen',
    closeRes.status === 200 &&
      closedExp.status === 409 &&
      closedStop.status === 409 &&
      catSum === sumRes.data.totalCostMinor &&
      daySum === sumRes.data.totalCostMinor &&
      allZero &&
      reopenRes.status === 200,
    `total=${sumRes.data.totalCostMinor}, catSum=${catSum}, daySum=${daySum}, allZero=${allZero}`,
  );

  // 10. Security: no stack trace or key in error response
  const errResp = await req<{ error?: string }>('/api/trips/not-a-uuid', {}, amanId);
  const errStr = JSON.stringify(errResp.data);
  check(
    '10. No stack trace or secret in API error',
    errResp.status >= 400 && !errStr.includes('at ') && !errStr.includes('sb_secret'),
  );

  console.log(`\nJourney summary: ${passed} PASSED, ${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
