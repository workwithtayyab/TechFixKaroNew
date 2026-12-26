import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { pool } from '@/lib/db.js';
import { createSession, deleteSession, getSessionUser, isAdminRole, sessionStorage } from '@/lib/auth.server.js';
import { verifyTotp } from '@/lib/mfa.server.js';
import { requestPasswordReset, consumePasswordResetToken } from '@/lib/password-reset.server.js';
import argon2 from 'argon2';
import { clientAddress, createRateLimiter } from '@/lib/rate-limit.server.js';
import logger from '@/lib/logger.server.js';
import { createCustomerSession, destroyCustomerSession, getCustomerSession } from '@/lib/customer-auth.server';

// 10/15min so the two-step MFA login (password, then TOTP) plus a few code
// retries does not lock the admin out on the first attempt.
const loginLimiter = createRateLimiter({ maxRequests: 10, windowSeconds: 900 });
// Reset-link requests: 5 per hour per IP; the email-level cap lives in the
// service (max 3 pending tokens per hour) so it follows the account, not the IP.
const resetRequestLimiter = createRateLimiter({ maxRequests: 5, windowSeconds: 3600 });
// Confirm attempts are bounded by token single-use + expiry, but a per-IP cap
// stops offline dictionary spray against the confirm endpoint.
const resetConfirmLimiter = createRateLimiter({ maxRequests: 10, windowSeconds: 1800 });
const noStore = { 'Cache-Control': 'no-store' };
const authError = (status: number, error: string) => Response.json({ error }, { status, headers: noStore });

export async function loader({ request }: LoaderFunctionArgs) {
	if (new URL(request.url).pathname.endsWith('/customer/me')) {
		try { const { user } = await getCustomerSession(request); return user ? Response.json({ user }, { headers: noStore }) : authError(401, 'Sign in to view your account.'); }
		catch { return authError(503, 'Customer account is temporarily unavailable.'); }
	}
	if (new URL(request.url).pathname.endsWith('/customer/requests')) {
		try {
			const { user } = await getCustomerSession(request);
			if (!user) return authError(401, 'Sign in to view your service requests.');
			const requests = await pool.query(`
				SELECT e.id,e.service_name,e.status,e.created_at,e.quote_scope,e.quote_amount,e.quote_status,e.quote_question,e.quote_sent_at,e.quote_responded_at,
					e.appointment_status,e.appointment_requested_at,e.appointment_responded_at,e.appointment_note,e.appointment_change_kind,e.appointment_change_note,e.appointment_change_requested_at,cw.starts_at AS change_visit_starts_at,cw.ends_at AS change_visit_ends_at,aw.starts_at AS visit_starts_at,aw.ends_at AS visit_ends_at,
					COALESCE((SELECT MAX(a.created_at) FROM enquiry_activity a WHERE a.enquiry_id=e.id),e.created_at) AS updated_at
				FROM enquiries e LEFT JOIN appointment_windows aw ON aw.id=e.appointment_window_id LEFT JOIN appointment_windows cw ON cw.id=e.appointment_change_window_id
				WHERE e.customer_id=$1 AND e.service_name IS NOT NULL
				ORDER BY e.created_at DESC
				LIMIT 100`, [user.id]);
			return Response.json({ requests: requests.rows }, { headers: noStore });
		} catch {
			return authError(503, 'Service request history is temporarily unavailable.');
		}
	}
	if (new URL(request.url).pathname.endsWith('/customer/visit-windows')) {
		try {
			const { user } = await getCustomerSession(request);
			if (!user) return authError(401, 'Sign in to view visit windows.');
			const enquiryId = new URL(request.url).searchParams.get('enquiryId') || '';
			if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(enquiryId)) return authError(400, 'Invalid service request.');
			const eligible = await pool.query("SELECT id FROM enquiries WHERE id=$1 AND customer_id=$2 AND quote_status='accepted' AND status NOT IN ('completed','closed')", [enquiryId, user.id]);
			if (!eligible.rowCount) return authError(403, 'Accept the quote before requesting a visit window.');
			const windows = await pool.query(`SELECT w.id,w.starts_at,w.ends_at,w.capacity,w.capacity-COUNT(DISTINCT e.id)::int AS spots_left
				FROM appointment_windows w LEFT JOIN enquiries e ON ((e.appointment_window_id=w.id AND e.appointment_status IN ('requested','confirmed')) OR (e.appointment_change_window_id=w.id AND e.appointment_change_kind='reschedule')) AND e.id<>$1
				WHERE w.is_active AND w.starts_at > NOW() GROUP BY w.id HAVING COUNT(e.id) < w.capacity ORDER BY w.starts_at ASC LIMIT 50`, [enquiryId]);
			return Response.json({ windows: windows.rows }, { headers: noStore });
		} catch { return authError(503, 'Visit windows are temporarily unavailable.'); }
	}
	try {
		const session = await sessionStorage.getSession(request.headers.get('Cookie'));
		const token = session.get('token');
		if (!token) return new Response(null, { status: 401, headers: noStore });

		const user = await getSessionUser(token);
		if (!user) return new Response(null, { status: 401, headers: noStore });
		return Response.json({ user }, { headers: noStore });
	} catch (error) {
		logger.error('Unable to validate admin session', error instanceof Error ? error.message : error);
		return authError(503, 'Sign-in is temporarily unavailable. Check the database connection and try again.');
	}
}

export async function action({ request }: ActionFunctionArgs) {
	const url = new URL(request.url);
	const ip = clientAddress(request) || 'unknown';
	if (url.pathname.includes('/customer/')) {
		const origin = request.headers.get('origin');
		if (!origin || origin !== url.origin) return authError(403, 'Request origin not allowed.');
		const bodyValue: unknown = await request.json().catch(() => null);
		const body = bodyValue && typeof bodyValue === 'object' && !Array.isArray(bodyValue) ? bodyValue as Record<string, unknown> : {};
		if (url.pathname.endsWith('/customer/logout')) {
			try { return new Response(null, { status: 200, headers: { ...noStore, 'Set-Cookie': await destroyCustomerSession(request) } }); }
			catch { return authError(503, 'Could not sign out. Please try again.'); }
		}
		if (url.pathname.endsWith('/customer/quote-response')) {
			try {
				const { user } = await getCustomerSession(request);
				if (!user) return authError(401, 'Sign in to respond to this quote.');
				const enquiryId = typeof body.enquiryId === 'string' ? body.enquiryId : '';
				const responseType = body.response;
				const question = typeof body.question === 'string' ? body.question.trim() : '';
				if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(enquiryId) || !['accepted', 'question'].includes(String(responseType)) || responseType === 'question' && (question.length < 3 || question.length > 2000)) return authError(400, 'Provide a valid quote response.');
				const client = await pool.connect();
				try {
					await client.query('BEGIN');
					const quote = await client.query("SELECT id FROM enquiries WHERE id=$1 AND customer_id=$2 AND quote_status='sent' FOR UPDATE", [enquiryId, user.id]);
					if (!quote.rowCount) { await client.query('ROLLBACK'); return authError(409, 'This quote is unavailable or has already been answered.'); }
					await client.query('UPDATE enquiries SET quote_status=$1,quote_question=$2,quote_responded_at=NOW() WHERE id=$3', [responseType, responseType === 'question' ? question : null, enquiryId]);
					await client.query('INSERT INTO enquiry_activity(enquiry_id,action,details) VALUES($1,$2,$3)', [enquiryId, 'quote_response', JSON.stringify({ response: responseType, question: responseType === 'question' ? question : null })]);
					await client.query('COMMIT');
					return Response.json({ success: true }, { headers: noStore });
				} catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
			} catch { return authError(503, 'Could not save your quote response. Please try again.'); }
		}
		if (url.pathname.endsWith('/customer/appointment-request')) {
			try {
				const { user } = await getCustomerSession(request);
				if (!user) return authError(401, 'Sign in to request a visit window.');
				const enquiryId = typeof body.enquiryId === 'string' ? body.enquiryId : '';
				const windowId = typeof body.windowId === 'string' ? body.windowId : '';
				const note = typeof body.note === 'string' ? body.note.trim() : '';
				const validUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
				if (!validUuid(enquiryId) || !validUuid(windowId) || note.length > 500) return authError(400, 'Select a visit window and enter a note under 500 characters.');
				const client = await pool.connect();
				try {
					await client.query('BEGIN');
					const enquiry = await client.query("SELECT id,appointment_status FROM enquiries WHERE id=$1 AND customer_id=$2 AND quote_status='accepted' AND status NOT IN ('completed','closed') FOR UPDATE", [enquiryId, user.id]);
					if (!enquiry.rowCount) { await client.query('ROLLBACK'); return authError(403, 'Accept the quote before requesting a visit window.'); }
					if (['requested', 'confirmed'].includes(enquiry.rows[0].appointment_status)) { await client.query('ROLLBACK'); return authError(409, 'A visit window is already awaiting approval or confirmed.'); }
					const visitWindow = await client.query('SELECT id,starts_at,ends_at,capacity FROM appointment_windows WHERE id=$1 AND is_active AND starts_at>NOW() FOR UPDATE', [windowId]);
					if (!visitWindow.rowCount) { await client.query('ROLLBACK'); return authError(409, 'That visit window is no longer available. Refresh the list and choose another.'); }
					const reserved = await client.query("SELECT COUNT(DISTINCT id)::int count FROM enquiries WHERE (appointment_window_id=$1 AND appointment_status IN ('requested','confirmed')) OR (appointment_change_window_id=$1 AND appointment_change_kind='reschedule')", [windowId]);
					if (reserved.rows[0].count >= visitWindow.rows[0].capacity) { await client.query('ROLLBACK'); return authError(409, 'That visit window has just filled. Please choose another.'); }
					await client.query("UPDATE enquiries SET appointment_window_id=$1,appointment_status='requested',appointment_requested_at=NOW(),appointment_responded_at=NULL,appointment_note=$2 WHERE id=$3", [windowId, note || null, enquiryId]);
					await client.query("INSERT INTO enquiry_activity(enquiry_id,action,details) VALUES($1,'appointment_requested',$2)", [enquiryId, JSON.stringify({ window_id: windowId, starts_at: visitWindow.rows[0].starts_at, ends_at: visitWindow.rows[0].ends_at })]);
					await client.query('COMMIT');
					return Response.json({ success: true, status: 'requested' }, { headers: noStore });
				} catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
			} catch { return authError(503, 'Could not request this visit window. Please try again.'); }
		}
		if (url.pathname.endsWith('/customer/appointment-change')) {
			try {
				const { user } = await getCustomerSession(request);
				if (!user) return authError(401, 'Sign in to request an appointment change.');
				const enquiryId = typeof body.enquiryId === 'string' ? body.enquiryId : '';
				const kind = body.kind;
				const windowId = typeof body.windowId === 'string' ? body.windowId : null;
				const note = typeof body.note === 'string' ? body.note.trim() : '';
				const validUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
				if (!validUuid(enquiryId) || !['cancel', 'reschedule'].includes(String(kind)) || note.length > 500 || kind === 'reschedule' && (!windowId || !validUuid(windowId)) || kind === 'cancel' && windowId) return authError(400, 'Choose a valid cancellation or replacement visit request.');
				const client = await pool.connect();
				try {
					await client.query('BEGIN');
					const enquiry = await client.query("SELECT e.id,e.appointment_window_id FROM enquiries e JOIN appointment_windows current_window ON current_window.id=e.appointment_window_id WHERE e.id=$1 AND e.customer_id=$2 AND e.quote_status='accepted' AND e.appointment_status='confirmed' AND current_window.starts_at>NOW() AND e.status NOT IN ('completed','closed') AND e.appointment_change_kind IS NULL FOR UPDATE OF e", [enquiryId, user.id]);
					if (!enquiry.rowCount) { await client.query('ROLLBACK'); return authError(409, 'A future confirmed visit is required, and only one change request may be open at a time.'); }
					let changeWindow = null as { starts_at: Date; ends_at: Date; capacity: number } | null;
					if (kind === 'reschedule') {
						const slot = await client.query('SELECT starts_at,ends_at,capacity FROM appointment_windows WHERE id=$1 AND is_active AND starts_at>NOW() FOR UPDATE', [windowId]);
						if (!slot.rowCount) { await client.query('ROLLBACK'); return authError(409, 'That replacement window is no longer available. Refresh the list.'); }
						const reserved = await client.query("SELECT COUNT(DISTINCT id)::int count FROM enquiries WHERE ((appointment_window_id=$1 AND appointment_status IN ('requested','confirmed')) OR (appointment_change_window_id=$1 AND appointment_change_kind='reschedule')) AND id<>$2", [windowId, enquiryId]);
						if (reserved.rows[0].count >= slot.rows[0].capacity) { await client.query('ROLLBACK'); return authError(409, 'That replacement window just filled. Choose another.'); }
						changeWindow = slot.rows[0];
					}
					await client.query('UPDATE enquiries SET appointment_change_kind=$1,appointment_change_window_id=$2,appointment_change_note=$3,appointment_change_requested_at=NOW() WHERE id=$4', [kind, windowId, note || null, enquiryId]);
					await client.query('INSERT INTO enquiry_activity(enquiry_id,action,details) VALUES($1,$2,$3)', [enquiryId, `appointment_${kind}_requested`, JSON.stringify({ window_id: windowId, starts_at: changeWindow?.starts_at ?? null, ends_at: changeWindow?.ends_at ?? null, note: note || null })]);
					await client.query('COMMIT');
					return Response.json({ success: true, kind, starts_at: changeWindow?.starts_at ?? null, ends_at: changeWindow?.ends_at ?? null }, { headers: noStore });
				} catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
			} catch { return authError(503, 'Could not request this appointment change. Please try again.'); }
		}
		if (!await loginLimiter(`customer:${ip}`)) return authError(429, 'Too many attempts. Please wait and try again.');
		const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
		const password = typeof body.password === 'string' ? body.password : '';
		try {
			if (url.pathname.endsWith('/customer/register')) {
				const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
				if (!fullName || fullName.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 12 || password.length > 1024) return authError(400, 'Enter your name and a valid email. Passwords must be at least 12 characters.');
				const passwordHash = await argon2.hash(password);
				const inserted = await pool.query('INSERT INTO customer_accounts(email,full_name,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id,email,full_name', [email, fullName, passwordHash]);
				if (!inserted.rowCount) return authError(409, 'An account with this email already exists. Sign in instead.');
				return Response.json({ user: inserted.rows[0] }, { status: 201, headers: { ...noStore, 'Set-Cookie': await createCustomerSession(inserted.rows[0].id) } });
			}
			if (url.pathname.endsWith('/customer/login')) {
				if (!email || email.length > 254 || !password || password.length > 1024) return authError(400, 'Enter your email and password.');
				const result = await pool.query('SELECT id,email,full_name,password_hash FROM customer_accounts WHERE email=$1', [email]);
				const account = result.rows[0];
				if (!account || !await argon2.verify(account.password_hash, password).catch(() => false)) return authError(401, 'Email or password is incorrect.');
				return Response.json({ user: { id: account.id, email: account.email, full_name: account.full_name } }, { headers: { ...noStore, 'Set-Cookie': await createCustomerSession(account.id) } });
			}
			return authError(404, 'Customer account route not found.');
		} catch (error) {
			logger.error('Customer account action failed', error instanceof Error ? error.message : error);
			return authError(503, 'Customer account is temporarily unavailable. Please try again.');
		}
	}

	if (url.pathname.endsWith('/login')) {
		if (!(await loginLimiter(ip))) {
			return authError(429, 'Too many sign-in attempts. Please wait before trying again.');
		}

		const parsedBody: unknown = await request.json().catch(() => null);
		const body = parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)
			? parsedBody as Record<string, unknown>
			: {};
		const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
		const password = typeof body.password === 'string' ? body.password : '';
		const code = typeof body.code === 'string' ? body.code.trim() : '';
		if (!email || email.length > 254 || !password || password.length > 1024) {
			return authError(400, 'Invalid email or password.');
		}

		try {
			const res = await pool.query(
				'SELECT id, email, password_hash, role, totp_secret, totp_enabled, is_active FROM admin_users WHERE email = $1',
				[email],
			);
			const user = res.rows[0];
			const passwordMatches = user ? await argon2.verify(user.password_hash, password).catch(() => false) : false;

			if (!user || (!isAdminRole(user.role) && user.role !== 'technician') || !passwordMatches || !user.is_active) {
				return authError(401, 'Invalid email or password.');
			}

			if (user.totp_enabled) {
				if (!code) {
					return authError(401, 'Enter the authentication code.');
				}
				if (!verifyTotp(user, code)) {
					return authError(401, 'Authentication code is invalid.');
				}
			}

			await pool.query('UPDATE admin_users SET last_login_at = NOW() WHERE id = $1', [user.id]);
			const token = await createSession(user.id, ip, request.headers.get('user-agent') || undefined);
			const session = await sessionStorage.getSession();
			session.set('token', token);

			return Response.json(
				{ user: { id: user.id, email: user.email, role: user.role } },
				{ status: 200, headers: { ...noStore, 'Set-Cookie': await sessionStorage.commitSession(session) } },
			);
		} catch (error) {
			logger.error('Admin sign-in failed because the authentication service is unavailable', error instanceof Error ? error.message : error);
			return authError(503, 'Sign-in is temporarily unavailable. Check the database connection and try again.');
		}
	}

	if (url.pathname.endsWith('/logout')) {
		try {
			const session = await sessionStorage.getSession(request.headers.get('Cookie'));
			const token = session.get('token');
			if (token) await deleteSession(token);
			return new Response(null, { status: 200, headers: { ...noStore, 'Set-Cookie': await sessionStorage.destroySession(session) } });
		} catch (error) {
			logger.error('Admin sign-out failed', error instanceof Error ? error.message : error);
			return authError(503, 'Sign-out is temporarily unavailable. Please try again.');
		}
	}

	if (url.pathname.endsWith('/password-reset')) {
		const ip = clientAddress(request) || 'unknown';
		if (!(await resetRequestLimiter(ip))) {
			return authError(429, 'Too many reset requests. Please wait an hour and try again.');
		}

		const parsedBody: unknown = await request.json().catch(() => null);
		const body = parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)
			? parsedBody as Record<string, unknown>
			: {};
		const email = typeof body.email === 'string' ? body.email.trim() : '';
		if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
			// Same generic answer for a malformed email and a non-registered one:
			// the endpoint never distinguishes them to the caller.
			return authError(400, 'Enter the email address on your admin account.');
		}

		try {
			const result = await requestPasswordReset(email);
			if (result.status === 'dev_token') {
				// Dev-only: no mail provider configured, so hand the link back to
				// the caller for testing. The production path only ever says `sent`.
				return Response.json(
					{ sent: true, dev: { token: result.token, resetUrl: result.resetUrl } },
					{ headers: noStore },
				);
			}
			return Response.json({ sent: true }, { headers: noStore });
		} catch (error) {
			logger.error('Password reset request failed', error instanceof Error ? error.message : error);
			return authError(503, 'Reset requests are temporarily unavailable. Please try again later.');
		}
	}

	if (url.pathname.endsWith('/password-reset/confirm')) {
		const ip = clientAddress(request) || 'unknown';
		if (!(await resetConfirmLimiter(ip))) {
			return authError(429, 'Too many attempts. Please wait before trying again.');
		}

		const parsedBody: unknown = await request.json().catch(() => null);
		const body = parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)
			? parsedBody as Record<string, unknown>
			: {};
		const token = typeof body.token === 'string' ? body.token : '';
		const password = typeof body.password === 'string' ? body.password : '';
		const confirm = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

		// 64-hex-char shape check first so malformed input does not touch the DB
		// (and so the timing of a bad shape differs only in the cheap parts).
		if (token.length !== 64 || !/^[0-9a-f]{64}$/.test(token)) {
			return authError(400, 'This reset link is invalid. Request a new one.');
		}
		if (!password || password.length > 1024 || password !== confirm) {
			return authError(400, 'Enter a matching new password.');
		}

		try {
			const result = await consumePasswordResetToken(token, password);
			if (!result.ok) {
				return authError(400, result.error);
			}
			logger.info(`Password reset completed from ${ip}`);
			return Response.json({ ok: true }, { headers: noStore });
		} catch (error) {
			logger.error('Password reset confirmation failed', error instanceof Error ? error.message : error);
			return authError(503, 'Password reset is temporarily unavailable. Please try again later.');
		}
	}

	return new Response(null, { status: 404, headers: noStore });
}
