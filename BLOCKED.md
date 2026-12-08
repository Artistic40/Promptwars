
---

## Pre-Release Verification: Missing `002_extras` SQL (Needs SQL in Supabase)

`audit/db-check.ts` verified all tables/columns from `supabase/schema.sql` and `supabase/migrations/003_billing.sql` pass, while `payments`, `trip_updates`, and `trips.pinned_note` (referenced by Advances, Updates feed, and Pinned Note) are missing from the live database:

```sql
ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS pinned_note text NULL;

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  from_member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  to_member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  kind text NOT NULL DEFAULT 'settlement' CHECK (kind IN ('settlement', 'advance')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected')),
  note text NULL,
  request_id text NULL,
  created_by uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz NULL,
  UNIQUE (trip_id, request_id)
);

CREATE INDEX IF NOT EXISTS idx_payments_trip_id ON payments(trip_id);

CREATE TABLE IF NOT EXISTS trip_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  member_id uuid NULL REFERENCES members(id) ON DELETE SET NULL,
  kind text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_updates_trip_id ON trip_updates(trip_id);

GRANT ALL PRIVILEGES ON TABLE payments TO service_role;
GRANT ALL PRIVILEGES ON TABLE trip_updates TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
```
