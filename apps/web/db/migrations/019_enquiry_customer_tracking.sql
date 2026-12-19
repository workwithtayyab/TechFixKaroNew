ALTER TABLE enquiries
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES customer_accounts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS enquiries_customer_recent_idx
  ON enquiries(customer_id, created_at DESC)
  WHERE customer_id IS NOT NULL;
