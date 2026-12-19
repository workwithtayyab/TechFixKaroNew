CREATE TABLE IF NOT EXISTS appointment_windows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 1 CHECK (capacity BETWEEN 1 AND 50),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS appointment_windows_active_start_idx
  ON appointment_windows(starts_at) WHERE is_active;

ALTER TABLE enquiries
  ADD COLUMN IF NOT EXISTS appointment_window_id UUID REFERENCES appointment_windows(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS appointment_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS appointment_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS appointment_responded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS appointment_note TEXT;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'enquiries_appointment_status_check') THEN
    ALTER TABLE enquiries ADD CONSTRAINT enquiries_appointment_status_check
      CHECK (appointment_status IN ('none', 'requested', 'confirmed', 'declined'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS enquiries_appointment_window_status_idx
  ON enquiries(appointment_window_id, appointment_status)
  WHERE appointment_status IN ('requested', 'confirmed');
