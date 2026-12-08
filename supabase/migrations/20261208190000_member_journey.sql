-- Add optional board_stop_id and alight_stop_id to members for display-only journey tracking.
-- NULL means "from the first stop" / "till the last stop".
ALTER TABLE members
  ADD COLUMN IF NOT EXISTS board_stop_id uuid NULL REFERENCES stops(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS alight_stop_id uuid NULL REFERENCES stops(id) ON DELETE SET NULL;
