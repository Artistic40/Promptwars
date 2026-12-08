import 'dotenv/config';
import { config } from 'dotenv';
config({ path: '.env.local' });

import { Client } from 'pg';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.log('DATABASE_URL missing; skipping LT- cleanup.');
    return;
  }
  const client = new Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    const res = await client.query<{ id: string; name: string }>(
      "DELETE FROM public.trips WHERE name LIKE 'LT-%' RETURNING id, name",
    );
    console.log(`Deleted LT- trips count: ${res.rowCount ?? 0}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
