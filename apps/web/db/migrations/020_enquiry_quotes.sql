ALTER TABLE enquiries
  ADD COLUMN IF NOT EXISTS quote_scope TEXT,
  ADD COLUMN IF NOT EXISTS quote_amount NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS quote_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS quote_question TEXT,
  ADD COLUMN IF NOT EXISTS quote_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS quote_responded_at TIMESTAMPTZ;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'enquiries_quote_status_check') THEN
    ALTER TABLE enquiries ADD CONSTRAINT enquiries_quote_status_check
      CHECK (quote_status IN ('none', 'draft', 'sent', 'accepted', 'question'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'enquiries_quote_amount_check') THEN
    ALTER TABLE enquiries ADD CONSTRAINT enquiries_quote_amount_check
      CHECK (quote_amount IS NULL OR quote_amount >= 0);
  END IF;
END $$;
