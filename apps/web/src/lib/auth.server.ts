import { createCookieSessionStorage } from 'react-router';
import { pool } from './db.js';
import { randomBytes, createHash } from 'crypto';

const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET) {
  throw new Error('SESSION_SECRET is not set');
}
// The cookie is HMAC-signed with this secret; a short one is forgeable. Require
// 32+ chars so an accidental weak value fails at boot, not in production.
if (SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRET must be at least 32 characters');
}

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 4; // 4 hours

export const sessionStorage = createCookieSessionStorage({
  cookie: {
    name: '__session',
    httpOnly: true,
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: '/',
    sameSite: 'strict',
    // The current secret signs new sessions; the optional previous secret still
    // verifies existing ones for a short rotation window.
    secrets: [SESSION_SECRET, ...(process.env.SESSION_SECRET_PREVIOUS ? [process.env.SESSION_SECRET_PREVIOUS] : [])],
    secure: process.env.NODE_ENV === 'production',
  },
});

export async function createSession(userId: string, ip?: string, userAgent?: string) {
  const token = randomBytes(32).toString('hex');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);

  await pool.query(
    'INSERT INTO sessions (user_id, token_hash, expires_at, ip, user_agent) VALUES ($1, $2, $3, $4, $5)',
    [userId, tokenHash, expiresAt, ip, userAgent]
  );

  return token;
}

export async function getSessionUser(token: string) {
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const res = await pool.query(
    `SELECT admin_users.id, admin_users.email, admin_users.role FROM sessions
     JOIN admin_users ON sessions.user_id = admin_users.id
     WHERE sessions.token_hash = $1 AND sessions.expires_at > NOW()`,
    [tokenHash]
  );
  return res.rows[0] || null;
}

export async function deleteSession(token: string) {
  const tokenHash = createHash('sha256').update(token).digest('hex');
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}
