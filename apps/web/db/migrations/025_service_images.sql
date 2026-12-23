-- Optional image per service, managed from the admin panel. The file lives in the
-- shared image store (Vercel Blob, or the local .service-images directory in dev);
-- the DB only stores the storage key plus metadata. A NULL image_storage_key means
-- "no custom image", and the public site falls back to the default category photo.
ALTER TABLE services ADD COLUMN IF NOT EXISTS image_storage_key TEXT;
ALTER TABLE services ADD COLUMN IF NOT EXISTS image_mime_type TEXT;
ALTER TABLE services ADD COLUMN IF NOT EXISTS image_byte_size INTEGER;
