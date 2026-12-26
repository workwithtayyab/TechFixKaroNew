ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS technician_id UUID REFERENCES admin_users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS service_orders_technician_idx ON service_orders(technician_id) WHERE technician_id IS NOT NULL;
