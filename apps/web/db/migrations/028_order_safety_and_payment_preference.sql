ALTER TABLE service_orders
  ADD COLUMN IF NOT EXISTS idempotency_key UUID,
  ADD COLUMN IF NOT EXISTS request_fingerprint TEXT,
  ADD COLUMN IF NOT EXISTS payment_preference TEXT NOT NULL DEFAULT 'cash_after_service',
  ADD COLUMN IF NOT EXISTS discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_due NUMERIC(12,2);

UPDATE service_orders SET total_due = subtotal WHERE total_due IS NULL;
ALTER TABLE service_orders ALTER COLUMN total_due SET NOT NULL;
ALTER TABLE service_orders ALTER COLUMN total_due DROP DEFAULT;

-- Older application versions may still insert orders during a deployment.
CREATE OR REPLACE FUNCTION service_order_default_total_due() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.total_due IS NULL THEN NEW.total_due := NEW.subtotal; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS service_order_default_total_due_trigger ON service_orders;
CREATE TRIGGER service_order_default_total_due_trigger BEFORE INSERT ON service_orders
  FOR EACH ROW EXECUTE FUNCTION service_order_default_total_due();

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_orders_payment_preference_check') THEN
    ALTER TABLE service_orders ADD CONSTRAINT service_orders_payment_preference_check
      CHECK (payment_preference IN ('cash_after_service', 'advance_payment_arranged'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_orders_discount_check') THEN
    ALTER TABLE service_orders ADD CONSTRAINT service_orders_discount_check
      CHECK (discount_percent IN (0, 10) AND discount_amount >= 0 AND total_due >= 0);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS service_orders_customer_idempotency_idx
  ON service_orders(customer_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Apply the catalog decision once, so a later approval survives repeated migrations.
CREATE TABLE IF NOT EXISTS application_migration_markers (key TEXT PRIMARY KEY);
WITH marker AS (
  INSERT INTO application_migration_markers(key) VALUES ('028_hide_washing_machine_cleaning')
  ON CONFLICT DO NOTHING RETURNING key
)
UPDATE services SET is_active = FALSE
WHERE lower(trim(name)) = 'washing machine cleaning' AND EXISTS (SELECT 1 FROM marker);

-- Store customer change requests separately so the approved booking remains intact until staff acts.
ALTER TABLE enquiries DROP CONSTRAINT IF EXISTS enquiries_appointment_status_check;
ALTER TABLE enquiries ADD CONSTRAINT enquiries_appointment_status_check
  CHECK (appointment_status IN ('none', 'requested', 'confirmed', 'declined', 'cancelled'));
ALTER TABLE enquiries
  ADD COLUMN IF NOT EXISTS appointment_change_kind TEXT,
  ADD COLUMN IF NOT EXISTS appointment_change_window_id UUID REFERENCES appointment_windows(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS appointment_change_note TEXT,
  ADD COLUMN IF NOT EXISTS appointment_change_requested_at TIMESTAMPTZ;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'enquiries_appointment_change_kind_check') THEN
    ALTER TABLE enquiries ADD CONSTRAINT enquiries_appointment_change_kind_check
      CHECK (appointment_change_kind IS NULL OR appointment_change_kind IN ('cancel', 'reschedule'));
  END IF;
END $$;
