ALTER TABLE enquiries
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS follow_up_at TIMESTAMPTZ;

UPDATE enquiries SET status = CASE WHEN handled THEN 'completed' ELSE 'new' END
WHERE status = 'new' AND handled = TRUE;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'enquiries_status_check') THEN
    ALTER TABLE enquiries ADD CONSTRAINT enquiries_status_check
      CHECK (status IN ('new', 'contacted', 'scheduled', 'completed', 'closed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS enquiries_status_follow_up_idx
  ON enquiries(status, follow_up_at) WHERE status NOT IN ('completed', 'closed');

CREATE TABLE IF NOT EXISTS enquiry_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id UUID NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS enquiry_activity_recent_idx
  ON enquiry_activity(enquiry_id, created_at DESC);
