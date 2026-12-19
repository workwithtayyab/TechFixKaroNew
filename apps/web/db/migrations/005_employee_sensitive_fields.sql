UPDATE employees SET phone = '' WHERE phone IS NULL;

ALTER TABLE employees ALTER COLUMN phone SET DEFAULT '';
ALTER TABLE employees ALTER COLUMN phone SET NOT NULL;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS aadhaar_number TEXT NOT NULL DEFAULT '';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS pan_card_number TEXT NOT NULL DEFAULT '';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS employees_aadhaar_unique_idx
  ON employees (aadhaar_number) WHERE aadhaar_number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS employees_pan_unique_idx
  ON employees (pan_card_number) WHERE pan_card_number <> '';
