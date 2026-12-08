/* eslint-disable no-console */
import { randomUUID } from 'node:crypto';

const BASE_URL = 'http://localhost:3000';

interface ApiResult {
  status: number;
  bodyText: string;
  json: any;
}

const errorResponses: Array<{ label: string; status: number; bodyText: string }> = [];

async function api(
  method: string,
  path: string,
  opts: { memberId?: string; body?: unknown } = {},
): Promise<ApiResult> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (opts.memberId !== undefined) {
    headers['x-member-id'] = opts.memberId;
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  const bodyText = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(bodyText);
  } catch {
    json = null;
  }

  if (res.status >= 400) {
    errorResponses.push({
      label: `${method} ${path}`,
      status: res.status,
      bodyText,
    });
  }

  return { status: res.status, bodyText, json };
}

let passCount = 0;
let failCount = 0;

function record(
  section: string,
  name: string,
  passed: boolean,
  res: { status: number; bodyText: string },
  detail?: string,
) {
  const tag = passed ? 'PASS' : 'FAIL';
  if (passed) passCount++;
  else failCount++;
  const snippet =
    res.bodyText.length > 260 ? `${res.bodyText.slice(0, 260)}...` : res.bodyText;
  console.log(
    `[${tag}] [${section}] ${name} | HTTP ${res.status}${detail ? ` | ${detail}` : ''} | body: ${snippet}`,
  );
}

async function main() {
  console.log('=== Promptwars API Adversarial Audit ===\n');

  // Setup Trip A
  const createA = await api('POST', '/api/trips', {
    body: {
      name: 'Audit Trip A',
      origin: 'Delhi',
      destination: 'Manali',
      start_date: '2026-12-01',
      end_date: '2026-12-10',
      currency: 'INR',
      creator_name: 'Alice',
    },
  });
  if (createA.status !== 201) {
    throw new Error(`Setup failed: ${createA.status} ${createA.bodyText}`);
  }
  const tripAId: string = createA.json.tripId;
  const aliceId: string = createA.json.memberId;
  const joinCodeA: string = createA.json.joinCode;

  // Join Bob to Trip A
  const joinBob = await api('POST', '/api/join', {
    body: { joinCode: joinCodeA, name: 'Bob' },
  });
  if (joinBob.status !== 201) {
    throw new Error(`Bob join failed: ${joinBob.status} ${joinBob.bodyText}`);
  }
  const bobId: string = joinBob.json.memberId;

  // Set Bob joined_on=2026-12-04, left_on=2026-12-07
  const patchBobDates = await api('PATCH', `/api/members/${bobId}`, {
    memberId: aliceId,
    body: { joined_on: '2026-12-04', left_on: '2026-12-07' },
  });
  record('Setup', 'Set Bob joined_on=2026-12-04, left_on=2026-12-07', patchBobDates.status === 200, patchBobDates);

  // Get Trip A stops
  const getTripA = await api('GET', `/api/trips/${tripAId}`, { memberId: aliceId });
  const originStopId: string = getTripA.json.stops[0].id;
  const destStopId: string = getTripA.json.stops[1].id;

  // Setup Trip B (for cross-trip isolation tests)
  const createB = await api('POST', '/api/trips', {
    body: {
      name: 'Audit Trip B',
      origin: 'Mumbai',
      destination: 'Goa',
      start_date: '2026-12-01',
      end_date: '2026-12-10',
      currency: 'INR',
      creator_name: 'Eve',
    },
  });
  const tripBId: string = createB.json.tripId;
  const eveId: string = createB.json.memberId;

  // =========================================================================
  // 1. Late joiner & early leaver boundaries
  // =========================================================================
  console.log('\n--- 1. Late joiner & early leaver boundaries ---');
  const expOnJoined = await api('POST', `/api/trips/${tripAId}/expenses`, {
    memberId: aliceId,
    body: {
      title: 'Joined exact date',
      amount: '100',
      category: 'food',
      expense_date: '2026-12-04',
      paid_by: aliceId,
      split_type: 'equal',
      participant_ids: [aliceId, bobId],
    },
  });
  record('1', 'Expense on Bob joined_on exact date (2026-12-04) -> 201', expOnJoined.status === 201, expOnJoined);
  const sampleExpId: string = expOnJoined.json?.expense?.id;

  const expDayBeforeJoined = await api('POST', `/api/trips/${tripAId}/expenses`, {
    memberId: aliceId,
    body: {
      title: 'Day before joined_on',
      amount: '100',
      category: 'food',
      expense_date: '2026-12-03',
      paid_by: aliceId,
      split_type: 'equal',
      participant_ids: [aliceId, bobId],
    },
  });
  record('1', 'Expense day before Bob joined_on (2026-12-03) -> 400', expDayBeforeJoined.status === 400, expDayBeforeJoined);

  const expOnLeft = await api('POST', `/api/trips/${tripAId}/expenses`, {
    memberId: aliceId,
    body: {
      title: 'Left exact date',
      amount: '100',
      category: 'food',
      expense_date: '2026-12-07',
      paid_by: aliceId,
      split_type: 'equal',
      participant_ids: [aliceId, bobId],
    },
  });
  record('1', 'Expense on Bob left_on exact date (2026-12-07) -> 201', expOnLeft.status === 201, expOnLeft);

  const expDayAfterLeft = await api('POST', `/api/trips/${tripAId}/expenses`, {
    memberId: aliceId,
    body: {
      title: 'Day after left_on',
      amount: '100',
      category: 'food',
      expense_date: '2026-12-08',
      paid_by: aliceId,
      split_type: 'equal',
      participant_ids: [aliceId, bobId],
    },
  });
  record('1', 'Expense day after Bob left_on (2026-12-08) -> 400', expDayAfterLeft.status === 400, expDayAfterLeft);

  // =========================================================================
  // 2. Admin override by a non-admin member (must be 403)
  // =========================================================================
  console.log('\n--- 2. Admin override by non-admin ---');
  const nonAdminOverride = await api('POST', `/api/trips/${tripAId}/expenses`, {
    memberId: bobId,
    body: {
      title: 'Non-admin override attempt',
      amount: '100',
      category: 'food',
      expense_date: '2026-12-03',
      paid_by: aliceId,
      split_type: 'equal',
      participant_ids: [aliceId, bobId],
      override: true,
    },
  });
  record('2', 'Non-admin override eligibility -> 403', nonAdminOverride.status === 403, nonAdminOverride);

  const adminOverride = await api('POST', `/api/trips/${tripAId}/expenses`, {
    memberId: aliceId,
    body: {
      title: 'Admin override',
      amount: '100',
      category: 'food',
      expense_date: '2026-12-03',
      paid_by: aliceId,
      split_type: 'equal',
      participant_ids: [aliceId, bobId],
      override: true,
    },
  });
  record('2', 'Admin override eligibility -> 201', adminOverride.status === 201, adminOverride);

  // =========================================================================
  // 3. Cross-trip / forged x-member-id
  // =========================================================================
  console.log('\n--- 3. Cross-trip & forged x-member-id ---');
  const fakeUuid = randomUUID();
  const stopInsertForAuth = await api('POST', `/api/trips/${tripAId}/stops`, {
    memberId: aliceId,
    body: { afterStopId: originStopId, name: 'MidStop' },
  });
  const midStopId: string = stopInsertForAuth.json?.stop?.id;

  const crossReadTrip = await api('GET', `/api/trips/${tripAId}`, { memberId: eveId });
  record('3', 'GET trip with another trip memberId -> 403', crossReadTrip.status === 403, crossReadTrip);

  const forgedReadTrip = await api('GET', `/api/trips/${tripAId}`, { memberId: fakeUuid });
  record('3', 'GET trip with made-up UUID -> 403', forgedReadTrip.status === 403, forgedReadTrip);

  const missingHeader = await api('GET', `/api/trips/${tripAId}`);
  record('3', 'GET trip with missing x-member-id -> 401', missingHeader.status === 401, missingHeader);

  const crossPatchTrip = await api('PATCH', `/api/trips/${tripAId}`, {
    memberId: eveId,
    body: { name: 'Hacked' },
  });
  record('3', 'PATCH trip with another trip memberId -> 403', crossPatchTrip.status === 403, crossPatchTrip);

  const crossSummary = await api('GET', `/api/trips/${tripAId}/summary`, { memberId: eveId });
  record('3', 'GET summary with another trip memberId -> 403', crossSummary.status === 403, crossSummary);

  const crossPatchStop = await api('PATCH', `/api/stops/${midStopId}`, {
    memberId: eveId,
    body: { version: 1, name: 'HackedStop' },
  });
  record('3', 'PATCH stop with another trip memberId -> 403', crossPatchStop.status === 403, crossPatchStop);

  const crossDelStop = await api('DELETE', `/api/stops/${midStopId}`, { memberId: eveId });
  record('3', 'DELETE stop with another trip memberId -> 403', crossDelStop.status === 403, crossDelStop);

  const crossPatchExp = await api('PATCH', `/api/expenses/${sampleExpId}`, {
    memberId: eveId,
    body: {
      version: 1,
      title: 'HackedExp',
      amount: '50',
      category: 'food',
      expense_date: '2026-12-04',
      paid_by: aliceId,
      split_type: 'equal',
      participant_ids: [aliceId],
    },
  });
  record('3', 'PATCH expense with another trip memberId -> 403', crossPatchExp.status === 403, crossPatchExp);

  const crossDelExp = await api('DELETE', `/api/expenses/${sampleExpId}`, { memberId: eveId });
  record('3', 'DELETE expense with another trip memberId -> 403', crossDelExp.status === 403, crossDelExp);

  const crossPatchMember = await api('PATCH', `/api/members/${bobId}`, {
    memberId: eveId,
    body: { joined_on: '2026-12-02' },
  });
  record('3', 'PATCH member with another trip memberId -> 403', crossPatchMember.status === 403, crossPatchMember);

  // =========================================================================
  // 4. Closing trip as non-admin + edits after close
  // =========================================================================
  console.log('\n--- 4. Close trip permissions & closed-trip mutation locks ---');
  const closeByBob = await api('POST', `/api/trips/${tripAId}/close`, { memberId: bobId });
  record('4', 'Non-admin close trip -> 403', closeByBob.status === 403, closeByBob);

  const closeByAlice = await api('POST', `/api/trips/${tripAId}/close`, { memberId: aliceId });
  record('4', 'Admin close trip -> 200', closeByAlice.status === 200, closeByAlice);

  const postExpClosed = await api('POST', `/api/trips/${tripAId}/expenses`, {
    memberId: aliceId,
    body: {
      title: 'After close',
      amount: '100',
      category: 'food',
      expense_date: '2026-12-04',
      paid_by: aliceId,
      split_type: 'equal',
      participant_ids: [aliceId],
    },
  });
  record('4', 'POST expense on closed trip -> 409', postExpClosed.status === 409, postExpClosed);

  const patchExpClosed = await api('PATCH', `/api/expenses/${sampleExpId}`, {
    memberId: aliceId,
    body: {
      version: 1,
      title: 'Edit closed',
      amount: '100',
      category: 'food',
      expense_date: '2026-12-04',
      paid_by: aliceId,
      split_type: 'equal',
      participant_ids: [aliceId],
    },
  });
  record('4', 'PATCH expense on closed trip -> 409', patchExpClosed.status === 409, patchExpClosed);

  const delExpClosed = await api('DELETE', `/api/expenses/${sampleExpId}`, { memberId: aliceId });
  record('4', 'DELETE expense on closed trip -> 409', delExpClosed.status === 409, delExpClosed);

  const postStopClosed = await api('POST', `/api/trips/${tripAId}/stops`, {
    memberId: aliceId,
    body: { afterStopId: originStopId, name: 'ClosedStop' },
  });
  record('4', 'POST stop on closed trip -> 409', postStopClosed.status === 409, postStopClosed);

  const reorderStopClosed = await api('POST', `/api/trips/${tripAId}/stops/reorder`, {
    memberId: aliceId,
    body: { stopId: midStopId, newPosition: 1 },
  });
  record('4', 'Reorder stop on closed trip -> 409', reorderStopClosed.status === 409, reorderStopClosed);

  const patchStopClosed = await api('PATCH', `/api/stops/${midStopId}`, {
    memberId: aliceId,
    body: { version: 1, name: 'ClosedEdit' },
  });
  record('4', 'PATCH stop on closed trip -> 409', patchStopClosed.status === 409, patchStopClosed);

  const delStopClosed = await api('DELETE', `/api/stops/${midStopId}`, { memberId: aliceId });
  record('4', 'DELETE stop on closed trip -> 409', delStopClosed.status === 409, delStopClosed);

  const patchMemberClosed = await api('PATCH', `/api/members/${bobId}`, {
    memberId: aliceId,
    body: { joined_on: '2026-12-02' },
  });
  record('4', 'PATCH member on closed trip -> 409', patchMemberClosed.status === 409, patchMemberClosed);

  const joinClosedTrip = await api('POST', '/api/join', {
    body: { joinCode: joinCodeA, name: 'LateUserClosedTrip' },
  });
  record('4', 'POST /api/join on closed trip -> should be 409', joinClosedTrip.status === 409, joinClosedTrip);

  const patchTripClosed = await api('PATCH', `/api/trips/${tripAId}`, {
    memberId: aliceId,
    body: { name: 'Edited While Closed' },
  });
  record('4', 'PATCH /api/trips/[id] on closed trip -> should be 409', patchTripClosed.status === 409, patchTripClosed);

  // Reopen trip for remaining tests
  const reopenByBob = await api('POST', `/api/trips/${tripAId}/reopen`, { memberId: bobId });
  record('4', 'Non-admin reopen trip -> 403', reopenByBob.status === 403, reopenByBob);
  const reopenByAlice = await api('POST', `/api/trips/${tripAId}/reopen`, { memberId: aliceId });
  record('4', 'Admin reopen trip -> 200', reopenByAlice.status === 200, reopenByAlice);

  // =========================================================================
  // 5. Negative, zero, absurdly large, and non-numeric amounts
  // =========================================================================
  console.log('\n--- 5. Invalid amounts ---');
  const amountCases: Array<[string, Record<string, unknown>]> = [
    ['negative amount "-50"', { amount: '-50' }],
    ['zero amount "0"', { amount: '0' }],
    ['zero amount "0.00"', { amount: '0.00' }],
    ['>9 digits amount "1000000000"', { amount: '1000000000' }],
    ['non-numeric amount "abc"', { amount: 'abc' }],
    ['exponent amount "1e5"', { amount: '1e5' }],
    ['comma amount "1,000"', { amount: '1,000' }],
    ['too many decimals "12.345"', { amount: '12.345' }],
    ['negative amount_minor -100', { amount_minor: -100 }],
    ['zero amount_minor 0', { amount_minor: 0 }],
    ['>MAX_SAFE_INTEGER amount_minor', { amount_minor: 9007199254741992 }],
  ];

  for (const [label, amtObj] of amountCases) {
    const r = await api('POST', `/api/trips/${tripAId}/expenses`, {
      memberId: aliceId,
      body: {
        title: `Bad amount: ${label}`,
        ...amtObj,
        category: 'food',
        expense_date: '2026-12-04',
        paid_by: aliceId,
        split_type: 'equal',
        participant_ids: [aliceId],
      },
    });
    record('5', `Reject ${label} -> 400`, r.status === 400, r);
  }

  // =========================================================================
  // 6. Payer not in trip; expense_date outside [start_date, end_date]
  // =========================================================================
  console.log('\n--- 6. Foreign payer & out-of-range expense_date ---');
  const foreignPayer = await api('POST', `/api/trips/${tripAId}/expenses`, {
    memberId: aliceId,
    body: {
      title: 'Foreign payer',
      amount: '100',
      category: 'food',
      expense_date: '2026-12-04',
      paid_by: eveId,
      split_type: 'equal',
      participant_ids: [aliceId],
    },
  });
  record('6', 'paid_by from Trip B -> 400', foreignPayer.status === 400, foreignPayer);

  const beforeStart = await api('POST', `/api/trips/${tripAId}/expenses`, {
    memberId: aliceId,
    body: {
      title: 'Before start_date',
      amount: '100',
      category: 'food',
      expense_date: '2026-11-30',
      paid_by: aliceId,
      split_type: 'equal',
      participant_ids: [aliceId],
    },
  });
  record('6', 'expense_date before start_date -> 400', beforeStart.status === 400, beforeStart);

  const afterEnd = await api('POST', `/api/trips/${tripAId}/expenses`, {
    memberId: aliceId,
    body: {
      title: 'After end_date',
      amount: '100',
      category: 'food',
      expense_date: '2026-12-11',
      paid_by: aliceId,
      split_type: 'equal',
      participant_ids: [aliceId],
    },
  });
  record('6', 'expense_date after end_date -> 400', afterEnd.status === 400, afterEnd);

  // =========================================================================
  // 7. Idempotency: same requestId sequential & parallel
  // =========================================================================
  console.log('\n--- 7. Idempotency (requestId) ---');
  const seqReqId = `seq-${randomUUID()}`;
  const seqBody = {
    title: 'Idem Seq',
    amount: '123',
    category: 'food',
    expense_date: '2026-12-05',
    paid_by: aliceId,
    split_type: 'equal',
    participant_ids: [aliceId, bobId],
    requestId: seqReqId,
  };
  const seq1 = await api('POST', `/api/trips/${tripAId}/expenses`, { memberId: aliceId, body: seqBody });
  const seq2 = await api('POST', `/api/trips/${tripAId}/expenses`, { memberId: aliceId, body: seqBody });
  record(
    '7',
    'Sequential duplicate requestId returns 201 then 200 with same ID',
    seq1.status === 201 && seq2.status === 200 && seq1.json?.expense?.id === seq2.json?.expense?.id,
    seq2,
    `id1=${seq1.json?.expense?.id} id2=${seq2.json?.expense?.id}`,
  );

  const parReqId = `par-${randomUUID()}`;
  const parBody = { ...seqBody, title: 'Idem Par', requestId: parReqId };
  const [par1, par2] = await Promise.all([
    api('POST', `/api/trips/${tripAId}/expenses`, { memberId: aliceId, body: parBody }),
    api('POST', `/api/trips/${tripAId}/expenses`, { memberId: aliceId, body: parBody }),
  ]);
  const tripAfterIdem = await api('GET', `/api/trips/${tripAId}`, { memberId: aliceId });
  const parMatches = (tripAfterIdem.json?.expenses ?? []).filter(
    (e: any) => e.request_id === parReqId,
  );
  record(
    '7',
    'Parallel duplicate requestId creates only 1 expense',
    parMatches.length === 1 &&
      [200, 201].includes(par1.status) &&
      [200, 201].includes(par2.status),
    par2,
    `statuses=[${par1.status},${par2.status}] dbCount=${parMatches.length}`,
  );

  // =========================================================================
  // 8. Optimistic locking: parallel PATCH expense & parallel PATCH stop
  // =========================================================================
  console.log('\n--- 8. Parallel PATCH optimistic locking ---');
  const [expPatch1, expPatch2] = await Promise.all([
    api('PATCH', `/api/expenses/${sampleExpId}`, {
      memberId: aliceId,
      body: {
        version: 1,
        title: 'Race Edit 1',
        amount: '150',
        category: 'food',
        expense_date: '2026-12-04',
        paid_by: aliceId,
        split_type: 'equal',
        participant_ids: [aliceId, bobId],
      },
    }),
    api('PATCH', `/api/expenses/${sampleExpId}`, {
      memberId: aliceId,
      body: {
        version: 1,
        title: 'Race Edit 2',
        amount: '250',
        category: 'food',
        expense_date: '2026-12-04',
        paid_by: aliceId,
        split_type: 'equal',
        participant_ids: [aliceId, bobId],
      },
    }),
  ]);
  const expStatuses = [expPatch1.status, expPatch2.status].sort();
  record(
    '8',
    'Parallel PATCH expense (same version) -> one 200, one 409',
    expStatuses[0] === 200 && expStatuses[1] === 409,
    expPatch2,
    `statuses=${JSON.stringify(expStatuses)}`,
  );

  const [stopPatch1, stopPatch2] = await Promise.all([
    api('PATCH', `/api/stops/${midStopId}`, {
      memberId: aliceId,
      body: { version: 1, name: 'Race Stop 1' },
    }),
    api('PATCH', `/api/stops/${midStopId}`, {
      memberId: aliceId,
      body: { version: 1, name: 'Race Stop 2' },
    }),
  ]);
  const stopStatuses = [stopPatch1.status, stopPatch2.status].sort();
  record(
    '8',
    'Parallel PATCH stop (same version) -> one 200, one 409',
    stopStatuses[0] === 200 && stopStatuses[1] === 409,
    stopPatch2,
    `statuses=${JSON.stringify(stopStatuses)}`,
  );

  // =========================================================================
  // 9. Parallel POST stop inserts & parallel POST reorder moves
  // =========================================================================
  console.log('\n--- 9. Parallel stop inserts & reorders ---');
  const [ins1, ins2] = await Promise.all([
    api('POST', `/api/trips/${tripAId}/stops`, {
      memberId: aliceId,
      body: { afterStopId: originStopId, name: 'Parallel Stop 1' },
    }),
    api('POST', `/api/trips/${tripAId}/stops`, {
      memberId: aliceId,
      body: { afterStopId: originStopId, name: 'Parallel Stop 2' },
    }),
  ]);
  const afterIns = await api('GET', `/api/trips/${tripAId}`, { memberId: aliceId });
  const positionsAfterIns: number[] = (afterIns.json?.stops ?? []).map((s: any) => s.position);
  const expectedIns = positionsAfterIns.map((_, i) => i);
  record(
    '9',
    'Parallel POST stop inserts -> positions 0..n-1 with no duplicates',
    ins1.status === 201 &&
      ins2.status === 201 &&
      JSON.stringify(positionsAfterIns) === JSON.stringify(expectedIns),
    afterIns,
    `positions=${JSON.stringify(positionsAfterIns)}`,
  );

  const stopId1 = ins1.json?.stop?.id;
  const stopId2 = ins2.json?.stop?.id;
  const [re1, re2] = await Promise.all([
    api('POST', `/api/trips/${tripAId}/stops/reorder`, {
      memberId: aliceId,
      body: { stopId: stopId1, newPosition: 2 },
    }),
    api('POST', `/api/trips/${tripAId}/stops/reorder`, {
      memberId: aliceId,
      body: { stopId: stopId2, newPosition: 1 },
    }),
  ]);
  const afterReorder = await api('GET', `/api/trips/${tripAId}`, { memberId: aliceId });
  const positionsAfterReorder: number[] = (afterReorder.json?.stops ?? []).map(
    (s: any) => s.position,
  );
  const expectedReorder = positionsAfterReorder.map((_, i) => i);
  record(
    '9',
    'Parallel POST reorder moves -> positions 0..n-1 with no duplicates',
    re1.status === 200 &&
      re2.status === 200 &&
      JSON.stringify(positionsAfterReorder) === JSON.stringify(expectedReorder),
    afterReorder,
    `positions=${JSON.stringify(positionsAfterReorder)}`,
  );

  // =========================================================================
  // 10. Deleting origin/destination; invalid reorder; marking only admin left
  // =========================================================================
  console.log('\n--- 10. Stop & Admin invariants ---');
  const delOrigin = await api('DELETE', `/api/stops/${originStopId}`, { memberId: aliceId });
  record('10', 'DELETE origin stop -> 400', delOrigin.status === 400, delOrigin);

  const delDest = await api('DELETE', `/api/stops/${destStopId}`, { memberId: aliceId });
  record('10', 'DELETE destination stop -> 400', delDest.status === 400, delDest);

  const reorderNeg = await api('POST', `/api/trips/${tripAId}/stops/reorder`, {
    memberId: aliceId,
    body: { stopId: midStopId, newPosition: -1 },
  });
  record('10', 'Reorder to negative position (-1) -> 400', reorderNeg.status === 400, reorderNeg);

  const reorderOob = await api('POST', `/api/trips/${tripAId}/stops/reorder`, {
    memberId: aliceId,
    body: { stopId: midStopId, newPosition: 999 },
  });
  record('10', 'Reorder to out-of-bounds position (999) -> 400', reorderOob.status === 400, reorderOob);

  const markAdminLeft = await api('PATCH', `/api/members/${aliceId}`, {
    memberId: aliceId,
    body: { left_on: '2026-12-05' },
  });
  record('10', 'Mark only admin as left -> 400', markAdminLeft.status === 400, markAdminLeft);

  // =========================================================================
  // 11. Join edge cases, lengths, SQL/HTML payloads
  // =========================================================================
  console.log('\n--- 11. Join edge cases, lengths, SQL/HTML payloads ---');
  const wrongCode = await api('POST', '/api/join', {
    body: { joinCode: 'ZZZZZZ', name: 'Nobody' },
  });
  record('11', 'Join with wrong code -> 404', wrongCode.status === 404, wrongCode);

  const paddedLowerCode = await api('POST', '/api/join', {
    body: { joinCode: `  ${joinCodeA.toLowerCase()}  `, name: 'Charlie' },
  });
  record('11', 'Join with lowercase/space-padded code -> 201', paddedLowerCode.status === 201, paddedLowerCode);

  const dupSameCase = await api('POST', '/api/join', {
    body: { joinCode: joinCodeA, name: 'Bob' },
  });
  record('11', 'Duplicate member name (same case) -> 409', dupSameCase.status === 409, dupSameCase);

  const dupDiffCase = await api('POST', '/api/join', {
    body: { joinCode: joinCodeA, name: 'bOb' },
  });
  record('11', 'Duplicate member name (different case) -> 409', dupDiffCase.status === 409, dupDiffCase);

  const longName = 'A'.repeat(41);
  const longNameJoin = await api('POST', '/api/join', {
    body: { joinCode: joinCodeA, name: longName },
  });
  record('11', 'Member name > 40 chars -> 400', longNameJoin.status === 400, longNameJoin);

  const longNotes = 'N'.repeat(1001);
  const longNotesStop = await api('POST', `/api/trips/${tripAId}/stops`, {
    memberId: aliceId,
    body: { afterStopId: originStopId, name: 'LongNotesStop', notes: longNotes },
  });
  record('11', 'Stop notes > 1000 chars -> 400', longNotesStop.status === 400, longNotesStop);

  const xssPayload = '<script>alert(1)</script>';
  const sqliPayload = "'; DROP TABLE trips;--";
  const payloadTrip = await api('POST', '/api/trips', {
    body: {
      name: xssPayload,
      origin: sqliPayload,
      destination: 'SafeDest',
      start_date: '2026-12-01',
      end_date: '2026-12-05',
      currency: 'INR',
      creator_name: xssPayload,
    },
  });
  const payloadTripId = payloadTrip.json?.tripId;
  const payloadMemberId = payloadTrip.json?.memberId;
  const checkIntact = await api('GET', `/api/trips/${tripAId}`, { memberId: aliceId });
  record(
    '11',
    'SQLi/XSS payloads in trip/member names stored safely & trips table intact',
    payloadTrip.status === 201 && checkIntact.status === 200,
    payloadTrip,
    `intactStatus=${checkIntact.status}`,
  );

  if (payloadTripId && payloadMemberId) {
    const payloadExp = await api('POST', `/api/trips/${payloadTripId}/expenses`, {
      memberId: payloadMemberId,
      body: {
        title: sqliPayload,
        amount: '50',
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: payloadMemberId,
        split_type: 'equal',
        participant_ids: [payloadMemberId],
      },
    });
    record('11', 'SQLi payload in expense title stored safely -> 201', payloadExp.status === 201, payloadExp);
  }

  // =========================================================================
  // 12. Demo endpoint abuse / rate-limit & error leakage check
  // =========================================================================
  console.log('\n--- 12. Demo endpoint rate-limit & error leakage ---');
  const demo1 = await api('POST', '/api/demo');
  const demo2 = await api('POST', '/api/demo');
  const demo3 = await api('POST', '/api/demo');
  const rateLimited = [demo1.status, demo2.status, demo3.status].some((s) => s === 429);
  record(
    '12',
    'POST /api/demo rate-limited on rapid repeat calls (expect 429)',
    rateLimited,
    demo3,
    `statuses=[${demo1.status},${demo2.status},${demo3.status}]`,
  );

  const leakPatterns = [
    /at\s+\S+\s+\(/i,
    /node_modules/i,
    /service_role/i,
    /sb_secret/i,
    /SUPABASE_/i,
    /Error:\s/i,
  ];
  const leaks = errorResponses.filter((er) =>
    leakPatterns.some((re) => re.test(er.bodyText)),
  );
  record(
    '12',
    'No stack traces or secret keys leaked in any error responses',
    leaks.length === 0,
    { status: leaks.length === 0 ? 200 : 500, bodyText: JSON.stringify(leaks) },
    `checked=${errorResponses.length} leaks=${leaks.length}`,
  );

  console.log(`\n=== SUMMARY: ${passCount} PASSED, ${failCount} FAILED ===`);
}

main().catch((err) => {
  console.error('Audit script crashed:', err);
  process.exit(1);
});
