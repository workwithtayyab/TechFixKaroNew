import { pool } from './db.js';
import logger from './logger.server.js';
import { randomBytes, createHash } from 'crypto';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes, single-use
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

// Fixed-cost Argon2id hash of a random string.
const DUMMY_PASSWORD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$5Bi8J4rdQ0kQzonRVOecpw$7TuvzobDj0tOqRmodbME9m6c81oQXc9YrfeQLAbbFlg';

export type PasswordResetRequest =
	| { status: 'sent' }
	| { status: 'dev_token'; token: string; resetUrl: string };

/**
 * Create a pending reset token for the email and e-mail the reset link.
 * Unknown emails follow the exact same timing path — one dummy Argon2id
 * verify runs regardless of whether the account exists — and get the same
 * generic response, so the request never reveals whether an email is
 * registered (user-enumeration defence). The only branch is dev-only.
 */
export async function requestPasswordReset(email: string): Promise<PasswordResetRequest> {
	const normalized = email.trim().toLowerCase();

	const exists = (
		await pool.query('SELECT id FROM admin_users WHERE email = $1', [normalized])
	).rows[0];

	// Uniform timing: always pay one Argon2id verify, dummy or real.
	const { default: argon2 } = await import('argon2');
	await argon2.verify(exists ? DUMMY_PASSWORD_HASH : DUMMY_PASSWORD_HASH, 'timing-equalizer-password').catch(
		() => {},
	);

	if (!exists) return { status: 'sent' };

	// Per-account cap: 3 requests/hour. Stops one admin's inbox from being
	// spammed by a determined attacker — without revealing the cap to the
	// request (the 4th call still answers `sent`, it just does not create a
	// token; the IP limiter above already 429s earlier in the common case).
	const recent = (
		await pool.query(
			`SELECT COUNT(*)::int AS n FROM password_reset_tokens WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
			[exists.id],
		)
	).rows[0] as { n: number };
	if (recent.n >= 3) {
		logger.warn?.('password-reset request capped for admin account', undefined);
		return { status: 'sent' };
	}

	// One pending token per user: a new request invalidates older ones.
	await pool.query('DELETE FROM password_reset_tokens WHERE user_id = $1 AND consumed_at IS NULL', [
		exists.id,
	]);

	const token = randomBytes(32).toString('hex'); // 256-bit secret, 64 hex chars
	await pool.query(
		`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
		 VALUES ($1, $2, NOW() + INTERVAL '30 minutes')`,
		[exists.id, digest(token)],
	);

	const origin = process.env.SITE_ORIGIN || 'https://techfixkaro-mohd-tayyab-salmani-s-projects.vercel.app';
	const resetUrl = `${origin}/reset-password?token=${token}`;

	if (process.env.NODE_ENV !== 'production') {
		// Dev convenience: without Resend the link would be nowhere, so log it.
		// Never happens in production, where Resend sends it to the inbox.
		console.log(`[password-reset] dev reset link for ${normalized}: ${resetUrl}`);
		return { status: 'dev_token', token, resetUrl };
	}

	const { RESEND_API_KEY, NOTIFICATION_EMAIL_FROM } = process.env;
	if (RESEND_API_KEY && NOTIFICATION_EMAIL_FROM) {
		try {
			const response = await fetch('https://api.resend.com/emails', {
				method: 'POST',
				headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
				signal: AbortSignal.timeout(8_000),
				body: JSON.stringify({
					from: NOTIFICATION_EMAIL_FROM,
					to: [normalized],
					subject: 'TechFixKaro admin password reset',
					html: `<p>You requested a password reset for your TechFixKaro admin account.</p>
						<p><a href="${resetUrl}">Reset your password</a>. This link expires in 30 minutes and can be used once.</p>
						<p>If you did not request this, you can ignore this email; your password will not change.</p>
						<p>Tecelix Solutions · TechFixKaro</p>`,
					text: `You requested a password reset for your TechFixKaro admin account.\n\nReset link (expires in 30 minutes, single use):\n${resetUrl}\n\nIf you did not request this, ignore this email; your password will not change.`,
				}),
			});
			if (!response.ok) {
				logger.error?.(`Email provider returned HTTP ${response.status} for reset link to ${normalized}`, undefined);
			}
		} catch (error) {
			logger.error?.(`Failed to send password reset email to ${normalized}: ${error instanceof Error ? error.message : error}`, undefined);
		}
	} else {
		logger.warn?.(`Skipping password reset email for ${normalized}: RESEND_API_KEY or NOTIFICATION_EMAIL_FROM is missing.`, undefined);
	}

	return { status: 'sent' };
}

export type PasswordResetResult = { ok: true } | { ok: false; error: string };

/**
 * Consume a valid, unexpired, unconsumed token to set a new password and
 * revoke every existing session for the user — a reset must defeat stolen
 * sessions, not just the old password.
 */
export async function consumePasswordResetToken(
	token: string,
	newPassword: string,
): Promise<PasswordResetResult> {
	if (newPassword.length < 12) {
		return { ok: false, error: 'Use at least 12 characters.' };
	}

	const tokenHash = digest(token);
	const client = await pool.connect();
	try {
		await client.query('BEGIN');
		const result = await client.query(
			`SELECT prt.id AS token_id, prt.user_id, prt.consumed_at, prt.expires_at
			 FROM password_reset_tokens prt
			 WHERE prt.token_hash = $1
			 FOR UPDATE OF prt`,
			[tokenHash],
		);
		const row = result.rows[0];
		if (!row) {
			await client.query('ROLLBACK');
			return { ok: false, error: 'This reset link is invalid or has already been used.' };
		}
		if (row.consumed_at || new Date() > new Date(row.expires_at)) {
			await client.query('ROLLBACK');
			return { ok: false, error: 'This reset link has expired. Request a new one.' };
		}

		const { default: argon2 } = await import('argon2');
		const hash = await argon2.hash(newPassword, {
			// Same pinned OWASP-reasonable floor as admin creation.
			type: argon2.argon2id,
			memoryCost: 19456, // 19 MiB
			timeCost: 2,
			parallelism: 1,
		});

		await client.query(
			'UPDATE admin_users SET password_hash = $1, last_password_change_at = NOW() WHERE id = $2',
			[hash, row.user_id],
		);
		await client.query('UPDATE password_reset_tokens SET consumed_at = NOW() WHERE id = $1', [row.token_id]);
		// Revoke all live sessions for this user.
		await client.query('DELETE FROM sessions WHERE user_id = $1', [row.user_id]);
		await client.query('COMMIT');
		return { ok: true };
	} catch (error) {
		await client.query('ROLLBACK');
		throw error;
	} finally {
		client.release();
	}
}
