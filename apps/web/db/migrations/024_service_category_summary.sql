-- Add category_summary column to services if not present
ALTER TABLE services ADD COLUMN IF NOT EXISTS category_summary TEXT;
