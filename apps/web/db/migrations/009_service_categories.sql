ALTER TABLE services ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Other';

UPDATE services
SET category = CASE
  WHEN lower(name) LIKE '%cctv%' OR lower(name) LIKE '%camera%' OR lower(name) LIKE '%security%' THEN 'Security'
  WHEN lower(name) LIKE '%network%' OR lower(name) LIKE '%wifi%' OR lower(name) LIKE '%wi-fi%' THEN 'Networks'
  WHEN lower(name) LIKE '%data%' THEN 'Data recovery'
  WHEN lower(name) LIKE '%computer%' OR lower(name) LIKE '%laptop%' OR lower(name) LIKE '%printer%' OR lower(name) LIKE '%phone%' THEN 'Computer & IT'
  ELSE 'Business support'
END
WHERE category = 'Other';

CREATE INDEX IF NOT EXISTS services_category_active_idx ON services (category, is_active, ordering);
