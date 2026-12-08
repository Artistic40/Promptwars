-- TripSplit PostgreSQL schema for Supabase
-- Run this in the Supabase SQL Editor to initialize tables, indexes, and route RPC functions.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Trips
CREATE TABLE IF NOT EXISTS trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  origin text NOT NULL,
  destination text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  currency text NOT NULL,
  join_code text NOT NULL UNIQUE CHECK (join_code ~ '^[A-Z0-9]{6}$'),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

-- 2. Members
CREATE TABLE IF NOT EXISTS members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  name text NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  joined_on date NOT NULL DEFAULT CURRENT_DATE,
  left_on date NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (left_on IS NULL OR left_on >= joined_on)
);

-- 3. Route Stops
CREATE TABLE IF NOT EXISTS stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  name text NOT NULL,
  arrive_at timestamptz NULL,
  depart_at timestamptz NULL,
  stay_minutes integer NULL CHECK (stay_minutes IS NULL OR stay_minutes >= 0),
  notes text NULL,
  mode_to_next text NULL CHECK (
    mode_to_next IS NULL OR mode_to_next IN ('car', 'bus', 'train', 'flight', 'bike', 'walk')
  ),
  lat double precision NULL,
  lng double precision NULL,
  version integer NOT NULL DEFAULT 1,
  -- Deferrable unique constraint allows shifting positions in one UPDATE statement
  CONSTRAINT stops_trip_position_unique UNIQUE (trip_id, position) DEFERRABLE INITIALLY DEFERRED
);

-- 4. Expenses (all monetary amounts stored as integer minor units)
CREATE TABLE IF NOT EXISTS expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  category text NOT NULL CHECK (
    category IN ('stay', 'food', 'transport', 'activities', 'shopping', 'other')
  ),
  expense_date date NOT NULL,
  paid_by uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  split_type text NOT NULL CHECK (split_type IN ('equal', 'exact')),
  is_fixed boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  request_id text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  CONSTRAINT expenses_trip_request_id_unique UNIQUE (trip_id, request_id)
);

-- 5. Expense Shares
CREATE TABLE IF NOT EXISTS expense_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  share_minor bigint NOT NULL CHECK (share_minor >= 0),
  is_override boolean NOT NULL DEFAULT false,
  UNIQUE (expense_id, member_id)
);

-- Indexes on trip_id and join keys
CREATE INDEX IF NOT EXISTS idx_members_trip_id ON members(trip_id);
CREATE INDEX IF NOT EXISTS idx_stops_trip_id ON stops(trip_id);
CREATE INDEX IF NOT EXISTS idx_expenses_trip_id ON expenses(trip_id);
CREATE INDEX IF NOT EXISTS idx_expense_shares_expense_id ON expense_shares(expense_id);
CREATE INDEX IF NOT EXISTS idx_expense_shares_member_id ON expense_shares(member_id);

-- ============================================================================
-- ROUTE MODEL TRANSACTION FUNCTIONS (called via supabase.rpc)
-- ============================================================================

-- Insert a new stop immediately after p_after_stop_id.
-- Shifts all later stops by +1 and copies mode_to_next from the preceding stop.
CREATE OR REPLACE FUNCTION insert_stop_after(
  p_trip_id uuid,
  p_after_stop_id uuid,
  p_name text,
  p_arrive_at timestamptz DEFAULT NULL,
  p_depart_at timestamptz DEFAULT NULL,
  p_stay_minutes integer DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL
)
RETURNS stops
LANGUAGE plpgsql
AS $$
DECLARE
  v_trip_status text;
  v_after_pos integer;
  v_after_mode text;
  v_new_stop stops;
BEGIN
  -- Lock trip row to serialize concurrent route edits on this trip
  SELECT status INTO v_trip_status
  FROM trips
  WHERE id = p_trip_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;

  IF v_trip_status = 'closed' THEN
    RAISE EXCEPTION 'Trip is closed';
  END IF;

  SELECT position, mode_to_next INTO v_after_pos, v_after_mode
  FROM stops
  WHERE id = p_after_stop_id AND trip_id = p_trip_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reference stop not found in this trip';
  END IF;

  -- Shift later stops down by +1
  UPDATE stops
  SET position = position + 1,
      version = version + 1
  WHERE trip_id = p_trip_id
    AND position > v_after_pos;

  -- New stop inherits the mode_to_next of the stop before it
  INSERT INTO stops (
    trip_id, position, name, arrive_at, depart_at, stay_minutes, notes, mode_to_next, lat, lng
  )
  VALUES (
    p_trip_id, v_after_pos + 1, p_name, p_arrive_at, p_depart_at, p_stay_minutes, p_notes, v_after_mode, p_lat, p_lng
  )
  RETURNING * INTO v_new_stop;

  RETURN v_new_stop;
END;
$$;

-- Move a stop to p_new_position and rewrite positions cleanly as 0..n-1.
CREATE OR REPLACE FUNCTION move_stop(
  p_trip_id uuid,
  p_stop_id uuid,
  p_new_position integer
)
RETURNS SETOF stops
LANGUAGE plpgsql
AS $$
DECLARE
  v_trip_status text;
  v_old_pos integer;
  v_count integer;
BEGIN
  SELECT status INTO v_trip_status
  FROM trips
  WHERE id = p_trip_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;

  IF v_trip_status = 'closed' THEN
    RAISE EXCEPTION 'Trip is closed';
  END IF;

  PERFORM id FROM stops WHERE trip_id = p_trip_id ORDER BY position FOR UPDATE;

  SELECT position INTO v_old_pos
  FROM stops
  WHERE id = p_stop_id AND trip_id = p_trip_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stop not found in this trip';
  END IF;

  SELECT COUNT(*)::integer INTO v_count
  FROM stops
  WHERE trip_id = p_trip_id;

  IF p_new_position < 0 OR p_new_position >= v_count THEN
    RAISE EXCEPTION 'Target position % is out of bounds (0..%)', p_new_position, v_count - 1;
  END IF;

  IF v_old_pos <> p_new_position THEN
    IF p_new_position < v_old_pos THEN
      UPDATE stops
      SET position = position + 1,
          version = version + 1
      WHERE trip_id = p_trip_id
        AND position >= p_new_position
        AND position < v_old_pos;
    ELSE
      UPDATE stops
      SET position = position - 1,
          version = version + 1
      WHERE trip_id = p_trip_id
        AND position > v_old_pos
        AND position <= p_new_position;
    END IF;

    UPDATE stops
    SET position = p_new_position,
        version = version + 1
    WHERE id = p_stop_id;
  END IF;

  -- Normalize positions 0..n-1 with no gaps and clear mode_to_next on the final stop
  WITH ordered AS (
    SELECT id, (ROW_NUMBER() OVER (ORDER BY position ASC, id ASC) - 1)::integer AS new_pos
    FROM stops
    WHERE trip_id = p_trip_id
  )
  UPDATE stops s
  SET position = o.new_pos,
      mode_to_next = CASE WHEN o.new_pos = v_count - 1 THEN NULL ELSE s.mode_to_next END
  FROM ordered o
  WHERE s.id = o.id
    AND (s.position <> o.new_pos OR (o.new_pos = v_count - 1 AND s.mode_to_next IS NOT NULL));

  RETURN QUERY
  SELECT *
  FROM stops
  WHERE trip_id = p_trip_id
  ORDER BY position ASC;
END;
$$;

-- Delete a middle stop and rewrite positions cleanly as 0..n-1.
-- Rejects deleting the first (origin) or last (destination) stop.
CREATE OR REPLACE FUNCTION delete_stop(
  p_trip_id uuid,
  p_stop_id uuid
)
RETURNS SETOF stops
LANGUAGE plpgsql
AS $$
DECLARE
  v_trip_status text;
  v_pos integer;
  v_min_pos integer;
  v_max_pos integer;
BEGIN
  SELECT status INTO v_trip_status
  FROM trips
  WHERE id = p_trip_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;

  IF v_trip_status = 'closed' THEN
    RAISE EXCEPTION 'Trip is closed';
  END IF;

  PERFORM id FROM stops WHERE trip_id = p_trip_id ORDER BY position FOR UPDATE;

  SELECT position INTO v_pos
  FROM stops
  WHERE id = p_stop_id AND trip_id = p_trip_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stop not found in this trip';
  END IF;

  SELECT MIN(position), MAX(position) INTO v_min_pos, v_max_pos
  FROM stops
  WHERE trip_id = p_trip_id;

  IF v_pos = v_min_pos THEN
    RAISE EXCEPTION 'Cannot delete the origin stop while it is first';
  END IF;

  IF v_pos = v_max_pos THEN
    RAISE EXCEPTION 'Cannot delete the destination stop while it is last';
  END IF;

  DELETE FROM stops
  WHERE id = p_stop_id AND trip_id = p_trip_id;

  -- Normalize remaining positions 0..n-1 with no gaps
  WITH ordered AS (
    SELECT id, (ROW_NUMBER() OVER (ORDER BY position ASC, id ASC) - 1)::integer AS new_pos
    FROM stops
    WHERE trip_id = p_trip_id
  )
  UPDATE stops s
  SET position = o.new_pos,
      version = s.version + 1
  FROM ordered o
  WHERE s.id = o.id AND s.position <> o.new_pos;

  RETURN QUERY
  SELECT *
  FROM stops
  WHERE trip_id = p_trip_id
  ORDER BY position ASC;
END;
$$;

-- Ensure Supabase service_role has full access to all tables, sequences, and route RPCs
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;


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
