/**
 * Concurrency test against the running Next.js API + real Supabase DB:
 * 1. Two parallel stop edits with the same version -> one 200, one 409.
 * 2. Two parallel insert-stop calls -> positions 0..n-1 with no duplicates or gaps.
 *
 * Run with: npx tsx scripts/concurrency-test.ts (requires `npm run dev` running).
 */

import { api, assert, BASE_URL } from './client';

async function main() {
  console.log(`Running concurrency test against ${BASE_URL}...`);

  const createRes = await api<{ tripId: string; memberId: string }>('/api/trips', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Concurrency Test Trip',
      origin: 'Start',
      destination: 'End',
      start_date: '2026-12-01',
      end_date: '2026-12-05',
      currency: 'INR',
      creator_name: 'Tester',
    }),
  });
  assert(createRes.status === 201, 'Create trip failed');
  const { tripId, memberId } = createRes.data;

  const tripRes = await api<{ stops: Array<{ id: string; version: number; position: number }> }>(
    `/api/trips/${tripId}`,
    {},
    memberId,
  );
  const stop0 = tripRes.data.stops[0];

  // 1. Parallel stop edits with same version
  const [edit1, edit2] = await Promise.all([
    api<{ stop?: unknown; error?: string }>(
      `/api/stops/${stop0.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ version: stop0.version, notes: 'Edit A' }),
      },
      memberId,
    ),
    api<{ stop?: unknown; error?: string }>(
      `/api/stops/${stop0.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ version: stop0.version, notes: 'Edit B' }),
      },
      memberId,
    ),
  ]);

  const statuses = [edit1.status, edit2.status].sort();
  console.log('Parallel PATCH statuses:', statuses);
  assert(
    statuses[0] === 200 && statuses[1] === 409,
    `Expected [200, 409], got ${JSON.stringify(statuses)}`,
  );

  // 2. Parallel insert-stop calls after stop0
  const [ins1, ins2] = await Promise.all([
    api(
      `/api/trips/${tripId}/stops`,
      {
        method: 'POST',
        body: JSON.stringify({ afterStopId: stop0.id, name: 'Stop X' }),
      },
      memberId,
    ),
    api(
      `/api/trips/${tripId}/stops`,
      {
        method: 'POST',
        body: JSON.stringify({ afterStopId: stop0.id, name: 'Stop Y' }),
      },
      memberId,
    ),
  ]);
  assert(ins1.status === 201 && ins2.status === 201, 'Both parallel inserts should succeed');

  const afterTrip = await api<{ stops: Array<{ id: string; name: string; position: number }> }>(
    `/api/trips/${tripId}`,
    {},
    memberId,
  );
  const positions = afterTrip.data.stops.map((s) => s.position);
  console.log('Stop positions after parallel inserts:', positions);
  assert(
    JSON.stringify(positions) === JSON.stringify([0, 1, 2, 3]),
    `Expected [0,1,2,3], got ${JSON.stringify(positions)}`,
  );

  console.log('Concurrency test PASSED.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
