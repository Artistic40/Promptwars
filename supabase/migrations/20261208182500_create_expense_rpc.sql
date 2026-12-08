-- ============================================================================
-- Migration: Atomic create_expense_with_shares and update_expense_with_shares RPCs
-- Fixes B1 (transient /summary 500 from split expenses/shares inserts) and
-- B5 (TOCTOU race between member left_on/joined_on edits and expense creation).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_expense_with_shares(
  p_trip_id uuid,
  p_title text,
  p_amount_minor bigint,
  p_category text,
  p_expense_date date,
  p_paid_by uuid,
  p_split_type text,
  p_is_fixed boolean,
  p_items jsonb,
  p_extra_minor bigint,
  p_payment_method text,
  p_stay_from date,
  p_stay_to date,
  p_created_by uuid,
  p_request_id text,
  p_override boolean,
  p_shares jsonb
)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
  v_trip_status text;
  v_existing_id uuid;
  v_expense_id uuid;
  v_share jsonb;
  v_member_id uuid;
  v_member_name text;
  v_joined_on date;
  v_left_on date;
BEGIN
  -- Serialize trip mutations and verify trip is open
  SELECT status INTO v_trip_status
  FROM public.trips
  WHERE id = p_trip_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;

  IF v_trip_status = 'closed' THEN
    RAISE EXCEPTION 'Trip is closed';
  END IF;

  -- Idempotency check under trip lock
  IF p_request_id IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.expenses
    WHERE trip_id = p_trip_id AND request_id = p_request_id;
    IF FOUND THEN
      RETURN v_existing_id;
    END IF;
  END IF;

  -- (a) Lock all members of this trip to prevent TOCTOU eligibility races
  PERFORM id
  FROM public.members
  WHERE trip_id = p_trip_id
  FOR UPDATE;

  -- (b) Re-check eligibility for every share member when not overridden and not nights-split
  IF p_split_type <> 'nights' AND NOT COALESCE(p_override, false) THEN
    FOR v_share IN SELECT * FROM jsonb_array_elements(p_shares)
    LOOP
      v_member_id := (v_share->>'member_id')::uuid;
      SELECT name, joined_on, left_on
      INTO v_member_name, v_joined_on, v_left_on
      FROM public.members
      WHERE id = v_member_id AND trip_id = p_trip_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Participant % is not a member of this trip.', v_member_id;
      END IF;

      IF v_joined_on > p_expense_date THEN
        RAISE EXCEPTION '% is not eligible for an expense on % (joined on %).',
          v_member_name, p_expense_date, v_joined_on;
      END IF;

      IF v_left_on IS NOT NULL AND p_expense_date > v_left_on THEN
        RAISE EXCEPTION '% is not eligible for an expense on % (left on %).',
          v_member_name, p_expense_date, v_left_on;
      END IF;
    END LOOP;
  END IF;

  -- (c) Insert expense
  INSERT INTO public.expenses (
    trip_id, title, amount_minor, category, expense_date, paid_by,
    split_type, is_fixed, items, extra_minor, payment_method,
    stay_from, stay_to, created_by, request_id
  )
  VALUES (
    p_trip_id, p_title, p_amount_minor, p_category, p_expense_date, p_paid_by,
    p_split_type, COALESCE(p_is_fixed, false), p_items, p_extra_minor, p_payment_method,
    p_stay_from, p_stay_to, p_created_by, p_request_id
  )
  RETURNING id INTO v_expense_id;

  -- (d) Insert all shares atomically in the same transaction
  INSERT INTO public.expense_shares (expense_id, member_id, share_minor, is_override)
  SELECT
    v_expense_id,
    (elem->>'member_id')::uuid,
    (elem->>'share_minor')::bigint,
    COALESCE((elem->>'is_override')::boolean, false)
  FROM jsonb_array_elements(p_shares) AS elem;

  -- (e) Return new expense id
  RETURN v_expense_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_expense_with_shares(
  p_expense_id uuid,
  p_trip_id uuid,
  p_version integer,
  p_title text,
  p_amount_minor bigint,
  p_category text,
  p_expense_date date,
  p_paid_by uuid,
  p_split_type text,
  p_is_fixed boolean,
  p_items jsonb,
  p_extra_minor bigint,
  p_payment_method text,
  p_stay_from date,
  p_stay_to date,
  p_override boolean,
  p_shares jsonb
)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
  v_trip_status text;
  v_updated_id uuid;
  v_share jsonb;
  v_member_id uuid;
  v_member_name text;
  v_joined_on date;
  v_left_on date;
BEGIN
  SELECT status INTO v_trip_status
  FROM public.trips
  WHERE id = p_trip_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;

  IF v_trip_status = 'closed' THEN
    RAISE EXCEPTION 'Trip is closed';
  END IF;

  PERFORM id
  FROM public.members
  WHERE trip_id = p_trip_id
  FOR UPDATE;

  IF p_split_type <> 'nights' AND NOT COALESCE(p_override, false) THEN
    FOR v_share IN SELECT * FROM jsonb_array_elements(p_shares)
    LOOP
      v_member_id := (v_share->>'member_id')::uuid;
      SELECT name, joined_on, left_on
      INTO v_member_name, v_joined_on, v_left_on
      FROM public.members
      WHERE id = v_member_id AND trip_id = p_trip_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Participant % is not a member of this trip.', v_member_id;
      END IF;

      IF v_joined_on > p_expense_date THEN
        RAISE EXCEPTION '% is not eligible for an expense on % (joined on %).',
          v_member_name, p_expense_date, v_joined_on;
      END IF;

      IF v_left_on IS NOT NULL AND p_expense_date > v_left_on THEN
        RAISE EXCEPTION '% is not eligible for an expense on % (left on %).',
          v_member_name, p_expense_date, v_left_on;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.expenses
  SET
    title = p_title,
    amount_minor = p_amount_minor,
    category = p_category,
    expense_date = p_expense_date,
    paid_by = p_paid_by,
    split_type = p_split_type,
    is_fixed = COALESCE(p_is_fixed, false),
    items = p_items,
    extra_minor = p_extra_minor,
    payment_method = p_payment_method,
    stay_from = p_stay_from,
    stay_to = p_stay_to,
    updated_at = now(),
    version = p_version + 1
  WHERE id = p_expense_id
    AND trip_id = p_trip_id
    AND version = p_version
  RETURNING id INTO v_updated_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conflict: version mismatch';
  END IF;

  DELETE FROM public.expense_shares WHERE expense_id = p_expense_id;

  INSERT INTO public.expense_shares (expense_id, member_id, share_minor, is_override)
  SELECT
    p_expense_id,
    (elem->>'member_id')::uuid,
    (elem->>'share_minor')::bigint,
    COALESCE((elem->>'is_override')::boolean, false)
  FROM jsonb_array_elements(p_shares) AS elem;

  RETURN v_updated_id;
END;
$$;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
