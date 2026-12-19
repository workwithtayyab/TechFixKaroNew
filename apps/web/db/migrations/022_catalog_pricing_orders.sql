ALTER TABLE services ADD COLUMN IF NOT EXISTS price_amount NUMERIC(12,2);
ALTER TABLE services ADD COLUMN IF NOT EXISTS price_type TEXT NOT NULL DEFAULT 'unlisted'
  CHECK (price_type IN ('starting', 'on_request', 'unlisted'));

-- Published starting prices and pricing labels sourced from https://www.techfixkaro.com/ on 2026-12-14.
UPDATE services SET price_amount=499, price_type='starting'
  WHERE lower(name) LIKE '%laptop repair%';
UPDATE services SET price_amount=399, price_type='starting'
  WHERE lower(name) LIKE '%computer repair%';
UPDATE services SET price_amount=1499, price_type='starting'
  WHERE lower(name) LIKE '%cctv%' OR lower(name) LIKE '%camera installation%';
UPDATE services SET price_type='on_request'
  WHERE lower(name) LIKE '%security system installation%';
UPDATE services SET price_amount=2500, price_type='starting'
  WHERE lower(name) LIKE '%door access%';
UPDATE services SET price_amount=1500, price_type='starting'
  WHERE lower(name) LIKE '%biometric attendance%';

INSERT INTO services(name,description,icon,ordering,is_active,category,price_amount,price_type) VALUES
  ('Door Access System Installation','Card, fingerprint, and keypad door access control systems for secure entry management.','door',7,true,'Security',2500,'starting'),
  ('Biometric Attendance Systems','Biometric attendance system setup for employee time tracking.','fingerprint',8,true,'Business support',1500,'starting'),
  ('Security System Installation','Security system design and installation tailored to your premises.','shield',9,true,'Security',NULL,'on_request')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS service_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  service_area TEXT NOT NULL,
  preferred_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT 'cash_on_completion' CHECK (payment_method='cash_on_completion'),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','paid')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','in_progress','completed','cancelled')),
  subtotal NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_orders_customer_created_idx ON service_orders(customer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS service_orders_status_created_idx ON service_orders(status,created_at DESC);

CREATE TABLE IF NOT EXISTS service_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
  service_id UUID REFERENCES services(id) ON DELETE SET NULL,
  service_name TEXT NOT NULL,
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  price_type TEXT NOT NULL CHECK (price_type IN ('starting','on_request','unlisted')),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0)
);
