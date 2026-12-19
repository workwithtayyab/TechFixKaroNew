-- Migration: Add icon column to services table
-- This was missing from the initial schema but is required for the admin services management UI

ALTER TABLE services ADD COLUMN IF NOT EXISTS icon TEXT DEFAULT 'camera';

-- Update existing services with appropriate icons based on service name
-- This ensures seeded data has meaningful icons
UPDATE services SET icon = 'camera' WHERE name = 'CCTV Camera Installation' OR (icon = 'camera' AND name IS NOT NULL);
UPDATE services SET icon = 'monitor' WHERE name = 'Computer Repair & Maintenance';
UPDATE services SET icon = 'laptop' WHERE name = 'Laptop Repair Services';
UPDATE services SET icon = 'wifi' WHERE name = 'Network & WiFi Setup';
UPDATE services SET icon = 'drive' WHERE name = 'Data Recovery';
UPDATE services SET icon = 'shield' WHERE name = 'IT AMC & Support';