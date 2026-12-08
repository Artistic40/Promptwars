import 'dotenv/config';
import { config } from 'dotenv';
config({ path: '.env.local' });

import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

function sanitizeConnectionError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  // Strip any embedded postgres://user:password@host credentials if present
  return msg.replace(/(postgres(?:ql)?:\/\/[^:]+:)[^@]+(@)/gi, '$1***$2');
}

function appendBlocked(title: string, errorMsg: string, fixText: string) {
  const blockedPath = path.resolve('BLOCKED.md');
  const section = `\n---\n\n## ${title}\n\n- **Error:** \`${errorMsg}\`\n- **Fix:** ${fixText}\n`;
  fs.appendFileSync(blockedPath, section, 'utf8');
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || !databaseUrl.trim()) {
    const errText = 'Missing DATABASE_URL in .env.local';
    console.error(errText);
    appendBlocked(
      'Database Sync Blocked: Missing DATABASE_URL',
      errText,
      'Add `DATABASE_URL=postgresql://postgres.<project-ref>:<db-password>@aws-0-<region>.pooler.supabase.com:6543/postgres` (or direct `db.<project-ref>.supabase.co:5432`) to `.env.local`, then run `npx tsx audit/db-sync.ts`.',
    );
    process.exit(1);
  }

  const client = new Client({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
  });

  try {
    await client.connect();
  } catch (err) {
    const cleanErr = sanitizeConnectionError(err);
    console.error('Database connection failed:', cleanErr);
    appendBlocked(
      'Database Sync Blocked: Connection Failed',
      cleanErr,
      'Verify `DATABASE_URL` in `.env.local` (host, port, database, and URL-encoded password) and ensure SSL network access to Supabase is allowed, then rerun `npx tsx audit/db-sync.ts`.',
    );
    process.exit(1);
  }

  try {
    // 1. Inspect existing tables & columns in public schema via information_schema
    const { rows: colRows } = await client.query<{
      table_name: string;
      column_name: string;
    }>(
      `SELECT table_name, column_name
       FROM information_schema.columns
       WHERE table_schema = 'public'`,
    );

    const existingCols = new Map<string, Set<string>>();
    for (const r of colRows) {
      if (!existingCols.has(r.table_name)) {
        existingCols.set(r.table_name, new Set());
      }
      existingCols.get(r.table_name)!.add(r.column_name);
    }

    const { rows: fnRows } = await client.query<{ routine_name: string }>(
      `SELECT routine_name
       FROM information_schema.routines
       WHERE routine_schema = 'public'
         AND routine_name IN ('insert_stop_after', 'move_stop', 'delete_stop')`,
    );
    console.log(
      'Stop functions present:',
      fnRows.map((r) => r.routine_name).sort().join(', ') || 'none',
    );

    const statements: string[] = [];

    if (!existingCols.get('trips')?.has('pinned_note')) {
      statements.push(`ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS pinned_note text NULL;`);
    }
    if (!existingCols.get('trips')?.has('large_expense_minor')) {
      statements.push(
        `ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS large_expense_minor bigint NULL;`,
      );
    }

    if (!existingCols.has('payments')) {
      statements.push(`
        CREATE TABLE IF NOT EXISTS public.payments (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
          from_member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
          to_member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
          amount_minor bigint NOT NULL CHECK (amount_minor > 0),
          kind text NOT NULL DEFAULT 'settlement' CHECK (kind IN ('settlement', 'advance')),
          status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected')),
          note text NULL,
          request_id text NULL,
          created_by uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
          created_at timestamptz NOT NULL DEFAULT now(),
          confirmed_at timestamptz NULL,
          UNIQUE (trip_id, request_id)
        );
      `);
      statements.push(
        `CREATE INDEX IF NOT EXISTS idx_payments_trip_id ON public.payments(trip_id);`,
      );
    } else if (!existingCols.get('payments')?.has('kind')) {
      statements.push(`
        ALTER TABLE public.payments
          ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'settlement'
          CHECK (kind IN ('settlement', 'advance'));
      `);
    }

    if (!existingCols.has('trip_updates')) {
      statements.push(`
        CREATE TABLE IF NOT EXISTS public.trip_updates (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
          member_id uuid NULL REFERENCES public.members(id) ON DELETE SET NULL,
          kind text NOT NULL,
          message text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        );
      `);
      statements.push(
        `CREATE INDEX IF NOT EXISTS idx_trip_updates_trip_id ON public.trip_updates(trip_id);`,
      );
    }

    // 2. Apply missing statements + grants inside a single transaction
    await client.query('BEGIN');
    for (const sql of statements) {
      await client.query(sql);
    }
    await client.query(`GRANT USAGE ON SCHEMA public TO service_role;`);
    await client.query(`GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;`);
    await client.query(`GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;`);
    await client.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;`);
    await client.query(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;`,
    );
    await client.query('COMMIT');

    console.log(`Applied ${statements.length} missing DDL statements and refreshed grants.`);

    // 3. Reload PostgREST schema cache and wait 10 seconds
    await client.query(`NOTIFY pgrst, 'reload schema';`);
    console.log("Sent NOTIFY pgrst, 'reload schema'. Waiting 10 seconds...");
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    console.log('Done.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    const cleanErr = sanitizeConnectionError(err);
    console.error('Migration failed:', cleanErr);
    appendBlocked('Database Sync Blocked: SQL Execution Failed', cleanErr, 'Inspect the SQL error and rerun.');
    process.exit(1);
  } finally {
    await client.end().catch(() => undefined);
  }
}

main();
