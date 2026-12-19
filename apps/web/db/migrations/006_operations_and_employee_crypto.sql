CREATE TABLE IF NOT EXISTS suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL UNIQUE,
  contact_name TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '', is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE inventory_items
  ADD COLUMN IF NOT EXISTS unit_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  ADD COLUMN IF NOT EXISTS supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), item_id UUID NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('opening','adjustment','correction','purchase_receipt')),
  quantity_change INTEGER NOT NULL CHECK (quantity_change <> 0), quantity_before INTEGER NOT NULL CHECK (quantity_before >= 0),
  quantity_after INTEGER NOT NULL CHECK (quantity_after >= 0), reason TEXT NOT NULL, purchase_order_id UUID,
  actor_id UUID REFERENCES admin_users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (quantity_after = quantity_before + quantity_change)
);
CREATE UNIQUE INDEX IF NOT EXISTS stock_movements_one_opening_per_item_idx ON stock_movements(item_id) WHERE movement_type='opening';
CREATE INDEX IF NOT EXISTS stock_movements_item_created_idx ON stock_movements(item_id,created_at DESC);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  order_number TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'ordered' CHECK(status IN ('ordered','received','cancelled')),
  notes TEXT NOT NULL DEFAULT '', created_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), received_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS purchase_order_items (
  purchase_order_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK(quantity > 0), unit_cost NUMERIC(12,2) NOT NULL CHECK(unit_cost >= 0),
  PRIMARY KEY(purchase_order_id,item_id)
);
ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS stock_movements_purchase_order_id_fkey;
ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_purchase_order_id_fkey FOREIGN KEY(purchase_order_id) REFERENCES purchase_orders(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS employee_job_titles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL UNIQUE,
  requires_government_ids BOOLEAN NOT NULL DEFAULT FALSE, is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS employee_departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL UNIQUE, is_active BOOLEAN NOT NULL DEFAULT TRUE
);
ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS requires_government_ids BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS aadhaar_ciphertext TEXT, ADD COLUMN IF NOT EXISTS pan_ciphertext TEXT,
  ADD COLUMN IF NOT EXISTS address_ciphertext TEXT, ADD COLUMN IF NOT EXISTS aadhaar_lookup_hash TEXT,
  ADD COLUMN IF NOT EXISTS pan_lookup_hash TEXT;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='employees' AND column_name='aadhaar_number') THEN
    EXECUTE 'INSERT INTO employee_job_titles(name,requires_government_ids) SELECT btrim(job_title), bool_or(coalesce(aadhaar_number, '''') <> '''' OR coalesce(pan_card_number, '''') <> '''') FROM employees WHERE btrim(job_title) <> '''' GROUP BY btrim(job_title) ON CONFLICT(name) DO NOTHING';
    EXECUTE 'INSERT INTO employee_departments(name) SELECT DISTINCT btrim(department) FROM employees WHERE btrim(department) <> '''' ON CONFLICT(name) DO NOTHING';
    EXECUTE 'UPDATE employees SET requires_government_ids = TRUE WHERE coalesce(aadhaar_number, '''') <> '''' OR coalesce(pan_card_number, '''') <> ''''';
    ALTER TABLE employees ALTER COLUMN aadhaar_number DROP NOT NULL;
    ALTER TABLE employees ALTER COLUMN pan_card_number DROP NOT NULL;
    ALTER TABLE employees ALTER COLUMN address DROP NOT NULL;
    ALTER TABLE employees ALTER COLUMN aadhaar_number DROP DEFAULT;
    ALTER TABLE employees ALTER COLUMN pan_card_number DROP DEFAULT;
    ALTER TABLE employees ALTER COLUMN address DROP DEFAULT;
  END IF;
END $$;
INSERT INTO employee_job_titles(name,requires_government_ids) VALUES ('Technician',FALSE),('Manager',FALSE),('Administrator',FALSE) ON CONFLICT(name) DO NOTHING;
CREATE UNIQUE INDEX IF NOT EXISTS employees_aadhaar_lookup_hash_unique_idx ON employees(aadhaar_lookup_hash) WHERE aadhaar_lookup_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS employees_pan_lookup_hash_unique_idx ON employees(pan_lookup_hash) WHERE pan_lookup_hash IS NOT NULL;
DROP INDEX IF EXISTS employees_aadhaar_unique_idx;
DROP INDEX IF EXISTS employees_pan_unique_idx;

CREATE TABLE IF NOT EXISTS employee_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES admin_users(id) ON DELETE SET NULL, action TEXT NOT NULL,
  changed_fields JSONB NOT NULL DEFAULT '[]'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS employee_audit_log_employee_created_idx ON employee_audit_log(employee_id,created_at DESC);
INSERT INTO stock_movements(item_id,movement_type,quantity_change,quantity_before,quantity_after,reason)
SELECT id,'opening',quantity,0,quantity,'Opening balance when stock history was enabled' FROM inventory_items i
WHERE quantity>0 AND NOT EXISTS(SELECT 1 FROM stock_movements m WHERE m.item_id=i.id AND m.movement_type='opening');
