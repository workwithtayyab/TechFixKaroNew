WITH ranked_services AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY lower(btrim(name))
           ORDER BY created_at ASC, ordering ASC, id ASC
         ) AS duplicate_rank
  FROM services
)
DELETE FROM services
USING ranked_services
WHERE services.id = ranked_services.id
  AND ranked_services.duplicate_rank > 1;

CREATE UNIQUE INDEX IF NOT EXISTS services_name_normalized_unique_idx
  ON services (lower(btrim(name)));
