-- ============================================================================
-- Migration 003: Billing enhancements, guest members, and expense flags
-- Safe to run once on an initialized TripSplit schema.
-- ============================================================================

-- 1. Expenses: add itemised/nights/payment metadata and expand split_type options
ALTER TABLE expenses
  ADD COLUMN IF NOT EXISTS items jsonb NULL,
  ADD COLUMN IF NOT EXISTS extra_minor bigint NULL,
  ADD COLUMN IF NOT EXISTS payment_method text NULL,
  ADD COLUMN IF NOT EXISTS stay_from date NULL,
  ADD COLUMN IF NOT EXISTS stay_to date NULL;

ALTER TABLE expenses
  DROP CONSTRAINT IF EXISTS expenses_payment_method_check;

ALTER TABLE expenses
  ADD CONSTRAINT expenses_payment_method_check
  CHECK (payment_method IS NULL OR payment_method IN ('cash', 'upi', 'card', 'other'));

-- Drop existing split_type CHECK constraint (auto-named expenses_split_type_check in schema.sql)
-- and recreate it with the expanded split types.
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'expenses'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%split_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.expenses DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END $$;

ALTER TABLE expenses
  ADD CONSTRAINT expenses_split_type_check
  CHECK (split_type IN ('equal', 'exact', 'shares', 'itemised', 'nights'));

-- 2. Payments: add kind ('settlement' or 'advance') when payments table exists
DO $$
BEGIN
  IF to_regclass('public.payments') IS NOT NULL THEN
    ALTER TABLE payments
      ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'settlement';

    ALTER TABLE payments
      DROP CONSTRAINT IF EXISTS payments_kind_check;

    ALTER TABLE payments
      ADD CONSTRAINT payments_kind_check
      CHECK (kind IN ('settlement', 'advance'));
  END IF;
END $$;

-- 3. Members: support guest members covered by another member
ALTER TABLE members
  ADD COLUMN IF NOT EXISTS is_guest boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS covered_by uuid NULL REFERENCES members(id) ON DELETE SET NULL;

-- 4. Trips: optional threshold for flagging large expenses
ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS large_expense_minor bigint NULL;

-- 5. Expense Flags: member flags on expenses for review/resolution
CREATE TABLE IF NOT EXISTS expense_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  note text NULL CHECK (note IS NULL OR char_length(note) <= 140),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_by uuid NULL REFERENCES members(id) ON DELETE SET NULL,
  resolved_at timestamptz NULL,
  UNIQUE (expense_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_expense_flags_trip_id ON expense_flags(trip_id);

-- 6. Grants for Supabase service_role
GRANT ALL PRIVILEGES ON TABLE expense_flags TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
