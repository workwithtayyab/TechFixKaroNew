import { TOTP, Secret } from 'otpauth';
import { toDataURL } from 'qrcode';
import type { Pool } from 'pg';

const ISSUER = 'TechFixKaro';

const totpFor = (email: string, secret: string) =>
	new TOTP({ issuer: ISSUER, label: email, secret, digits: 6, period: 30 });

/** RFC 6238 provisioning URI. Percent-encodes the label (email) and issuer. */
const provisioningUri = (email: string, secret: string) =>
	`otpauth://totp/${encodeURIComponent(ISSUER)}:${encodeURIComponent(email)}` +
	`?issuer=${encodeURIComponent(ISSUER)}&secret=${secret}&algorithm=SHA1&digits=6&period=30`;

/**
 * Does a valid TOTP code prove possession of the user's authenticator?
 * Used at the login gate: a password match alone is not enough when this user
 * has MFA enabled — the code must be current (±30 s window on each side).
 */
export function verifyTotp(user: { email: string; totp_secret: string | null }, code: string | undefined): boolean {
	if (!user.totp_secret) return false;
	return totpFor(user.email, user.totp_secret).validate({ token: (code ?? '').trim(), window: 1 }) !== null;
}

/**
 * Enroll: generate a fresh secret and a scannable QR, but keep MFA DISABLED until
 * the admin confirms they can read it (verifyMfaSetup). Until then a lost secret
 * cannot lock the account out, because login does not yet require the code.
 */
export async function setupMfa(client: Pool, user: { email: string }) {
	const secret = new Secret().base32;
	const updated = await client.query('UPDATE admin_users SET totp_secret = $1, totp_enabled = FALSE WHERE email = $2 AND totp_enabled = FALSE', [
		secret,
		user.email,
	]);
	if (!updated.rowCount) throw new Error('MFA is already enabled for this account. Turn it off before setting it up again.');
	const qr = await toDataURL(provisioningUri(user.email, secret), { width: 220, margin: 1 });
	return { secret, qr };
}

/** Confirm the admin can read the QR (or enter the secret by hand), then enable MFA. */
export async function verifyMfaSetup(
	client: Pool,
	user: { email: string },
	code: string,
): Promise<{ ok: true } | { error: string }> {
	const rows = await client.query('SELECT totp_secret FROM admin_users WHERE email = $1', [user.email]);
	const stored = rows.rows[0]?.totp_secret as string | null;
	if (!stored) return { error: 'No MFA secret to verify against. Generate one first.' };
	if (totpFor(user.email, stored).validate({ token: code.trim(), window: 1 }) === null) {
		return { error: 'Invalid code. Enter the 6-digit code from your authenticator.' };
	}
	await client.query('UPDATE admin_users SET totp_enabled = TRUE WHERE email = $1', [user.email]);
	return { ok: true };
}

/**
 * Turn MFA off. Requires a valid code from the current secret, so a hijacked
 * session cannot silently drop the second factor.
 */
export async function disableMfa(
	client: Pool,
	user: { email: string },
	code: string,
): Promise<{ ok: true } | { error: string }> {
	const rows = await client.query('SELECT totp_secret, totp_enabled FROM admin_users WHERE email = $1', [user.email]);
	const row = rows.rows[0] as { totp_secret: string | null; totp_enabled: boolean } | undefined;
	if (row?.totp_enabled && row.totp_secret) {
		if (totpFor(user.email, row.totp_secret).validate({ token: code.trim(), window: 1 }) === null) {
			return { error: 'Invalid code. MFA was not disabled.' };
		}
	}
	await client.query('UPDATE admin_users SET totp_enabled = FALSE WHERE email = $1', [user.email]);
	return { ok: true };
}
