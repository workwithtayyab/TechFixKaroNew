-- Admin management: global session revocation (session generation), deactivation
-- metadata, and an append-only admin audit log.
-- Idempotent: safe to re-run (migrate.js re-applies every file).

-- The per-account revocation counter. Bumped whenever an admin's status or
-- credential changes in a way that must invalidate every session they hold
-- (deactivation, forced password reset). Existing session rows record the
-- generation they were created at and validate only while it matches.
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS session_generation INTEGER NOT NULL DEFAULT 0;

-- Deactivation metadata (who/when), cleared on reactivation.
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS deactivated_by UUID REFERENCES admin_users(id) ON DELETE SET NULL;

-- The account generation captured at session creation time.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS generation INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS sessions_user_generation_idx ON sessions(user_id, generation);

-- Append-only log of sensitive administrator actions. No UPDATE/DELETE path
-- is exposed through the admin API; rows are write-once.
CREATE TABLE IF NOT EXISTS admin_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  target_admin_id UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx ON admin_audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_target_idx ON admin_audit_log(target_admin_id, created_at DESC);
