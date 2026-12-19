-- Hero technician images shown in the homepage hero rotation, managed from the
-- admin panel. Files live in the shared image store (Vercel Blob, or the local
-- directory in dev); the DB only stores the storage key plus metadata.

CREATE TABLE IF NOT EXISTS hero_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  storage_key TEXT NOT NULL UNIQUE,
  image_url TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0 AND byte_size <= 5242880),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Public homepage rotation: fetch only active images, in the admin-defined order.
CREATE INDEX IF NOT EXISTS hero_images_active_order_idx
  ON hero_images(display_order) WHERE is_active;

-- Admin management list: newest first, with active order as the tie-break.
CREATE INDEX IF NOT EXISTS hero_images_created_idx
  ON hero_images(created_at DESC, display_order);
