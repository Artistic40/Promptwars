import 'dotenv/config';
import { config } from 'dotenv';
config({ path: '.env.local' });

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const sb = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: (u, o) => fetch(u, { ...o, cache: 'no-store' }) },
});

// Expected tables & columns parsed from supabase/schema.sql + supabase/migrations/003_billing.sql
const SCHEMA_SPEC: Record<string, string[]> = {
  trips: [
    'id',
    'name',
    'origin',
    'destination',
    'start_date',
    'end_date',
    'currency',
    'join_code',
    'status',
    'large_expense_minor',
    'pinned_note',
    'created_at',
  ],
  members: [
    'id',
    'trip_id',
    'name',
    'role',
    'joined_on',
    'left_on',
    'is_guest',
    'covered_by',
    'created_at',
  ],
  stops: [
    'id',
    'trip_id',
    'position',
    'name',
    'arrive_at',
    'depart_at',
    'stay_minutes',
    'notes',
    'mode_to_next',
    'lat',
    'lng',
    'version',
  ],
  expenses: [
    'id',
    'trip_id',
    'title',
    'amount_minor',
    'category',
    'expense_date',
    'paid_by',
    'split_type',
    'is_fixed',
    'items',
    'extra_minor',
    'payment_method',
    'stay_from',
    'stay_to',
    'created_by',
    'request_id',
    'created_at',
    'updated_at',
    'version',
  ],
  expense_shares: ['id', 'expense_id', 'member_id', 'share_minor', 'is_override'],
  expense_flags: [
    'id',
    'expense_id',
    'trip_id',
    'member_id',
    'note',
    'status',
    'created_at',
    'resolved_by',
    'resolved_at',
  ],
  // Optional 002_extras tables referenced by billing/updates code
  payments: ['id', 'trip_id', 'from_member_id', 'to_member_id', 'amount_minor', 'kind', 'status', 'note'],
  trip_updates: ['id', 'trip_id', 'member_id', 'kind', 'message'],
};

async function main() {
  // Sanity-verify schema.sql and 003_billing.sql exist on disk
  const schemaPath = path.resolve('supabase/schema.sql');
  const migrationPath = path.resolve('supabase/migrations/003_billing.sql');
  console.log('Checking schema files:', fs.existsSync(schemaPath), fs.existsSync(migrationPath));

  let failures = 0;
  for (const [table, cols] of Object.entries(SCHEMA_SPEC)) {
    for (const col of cols) {
      const { error } = await sb.from(table).select(col).limit(1);
      if (error) {
        failures++;
        console.log(`[FAIL] ${table}.${col}: ${error.message}`);
      } else {
        console.log(`[PASS] ${table}.${col}`);
      }
    }
  }

  // Test Postgres RPCs (insert_stop_after, move_stop, delete_stop) on a scratch trip
  const joinCode = `DB${Math.floor(1000 + Math.random() * 8999)}`;
  const { data: trip, error: tripErr } = await sb
    .from('trips')
    .insert({
      name: 'DB Check Scratch',
      origin: 'Delhi',
      destination: 'Jaipur',
      start_date: '2026-12-01',
      end_date: '2026-12-05',
      currency: 'INR',
      join_code: joinCode,
    })
    .select('id')
    .single();

  if (tripErr || !trip) {
    console.log('[FAIL] Scratch trip insert:', tripErr?.message);
    process.exit(1);
  }

  try {
    const { data: stopsInit, error: stopInitErr } = await sb
      .from('stops')
      .insert([
        { trip_id: trip.id, position: 0, name: 'Delhi', mode_to_next: 'car' },
        { trip_id: trip.id, position: 1, name: 'Jaipur', mode_to_next: null },
      ])
      .select('id, position, name')
      .order('position', { ascending: true });

    if (stopInitErr || !stopsInit || stopsInit.length !== 2) {
      throw new Error(stopInitErr?.message ?? 'Failed to insert initial stops');
    }

    const { data: insertedStop, error: insRpcErr } = await sb.rpc('insert_stop_after', {
      p_trip_id: trip.id,
      p_after_stop_id: stopsInit[0].id,
      p_name: 'Ajmer',
    });
    if (insRpcErr || !insertedStop) {
      console.log('[FAIL] RPC insert_stop_after:', insRpcErr?.message);
      failures++;
    } else {
      console.log('[PASS] RPC insert_stop_after ->', insertedStop.name);
    }

    const { data: movedStops, error: moveRpcErr } = await sb.rpc('move_stop', {
      p_trip_id: trip.id,
      p_stop_id: insertedStop.id,
      p_new_position: 0,
    });
    if (moveRpcErr || !movedStops) {
      console.log('[FAIL] RPC move_stop:', moveRpcErr?.message);
      failures++;
    } else {
      console.log('[PASS] RPC move_stop -> count =', movedStops.length);
    }

    // Move back to middle position 1 before testing delete_stop (position 0 cannot be deleted)
    await sb.rpc('move_stop', {
      p_trip_id: trip.id,
      p_stop_id: insertedStop.id,
      p_new_position: 1,
    });

    const { data: delStops, error: delRpcErr } = await sb.rpc('delete_stop', {
      p_trip_id: trip.id,
      p_stop_id: insertedStop.id,
    });
    if (delRpcErr || !delStops) {
      console.log('[FAIL] RPC delete_stop:', delRpcErr?.message);
      failures++;
    } else {
      console.log('[PASS] RPC delete_stop -> count =', delStops.length);
    }
  } finally {
    await sb.from('trips').delete().eq('id', trip.id);
  }

  console.log(`DB check complete. Failures: ${failures}`);
  if (failures > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
