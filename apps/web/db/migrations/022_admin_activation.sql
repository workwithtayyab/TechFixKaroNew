-- Add is_active column to admin_users to allow account deactivation.
-- Idempotent: safe to re-run.

ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- Ensure inactive users cannot have active sessions.
DELETE FROM sessions WHERE user_id IN (SELECT id FROM admin_users WHERE NOT is_active);
