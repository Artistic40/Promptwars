import fs from 'node:fs';
import { config } from 'dotenv';
config({ path: '.env.local' });

import { Client } from 'pg';

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    const sql = fs.readFileSync(
      'supabase/migrations/20261208182500_create_expense_rpc.sql',
      'utf8',
    );
    await client.query(sql);
    console.log('Migration 20261208182500_create_expense_rpc.sql applied successfully.');
    await client.query("NOTIFY pgrst, 'reload schema'");
    const r = await client.query<{ proname: string }>(
      "SELECT proname FROM pg_proc WHERE proname LIKE '%expense%with_shares' ORDER BY proname",
    );
    console.log('pg_proc:', JSON.stringify(r.rows));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
