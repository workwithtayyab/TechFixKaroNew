import { createHash, randomBytes } from 'node:crypto';
import { createCookieSessionStorage } from 'react-router';
import { pool } from './db.js';

const secret = process.env.SESSION_SECRET;
if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
const maxAge = 60 * 60 * 24 * 30;
export const customerCookie = createCookieSessionStorage({ cookie: { name: '__customer', httpOnly: true, maxAge, path: '/', sameSite: 'lax', secrets: [secret, ...(process.env.SESSION_SECRET_PREVIOUS ? [process.env.SESSION_SECRET_PREVIOUS] : [])], secure: process.env.NODE_ENV === 'production' } });
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createCustomerSession(customerId: string) {
	const token = randomBytes(32).toString('hex');
	await pool.query('INSERT INTO customer_sessions(customer_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL \'30 days\')', [customerId, hashToken(token)]);
	const session = await customerCookie.getSession();
	session.set('token', token);
	return customerCookie.commitSession(session);
}

export async function getCustomerSession(request: Request) {
	const session = await customerCookie.getSession(request.headers.get('Cookie'));
	const token = session.get('token');
	if (typeof token !== 'string') return { session, user: null };
	const result = await pool.query('SELECT a.id,a.email,a.full_name FROM customer_sessions s JOIN customer_accounts a ON a.id=s.customer_id WHERE s.token_hash=$1 AND s.expires_at>NOW()', [hashToken(token)]);
	return { session, user: result.rows[0] ?? null, token };
}

export async function destroyCustomerSession(request: Request) {
	const { session, token } = await getCustomerSession(request);
	if (token) await pool.query('DELETE FROM customer_sessions WHERE token_hash=$1', [hashToken(token)]);
	return customerCookie.destroySession(session);
}
