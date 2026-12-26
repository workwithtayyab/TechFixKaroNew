import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { pool } from '@/lib/db.js';
import { getSessionUser, sessionStorage } from '@/lib/auth.server';
import { setupMfa, verifyMfaSetup, disableMfa } from '@/lib/mfa.server';
import { logAdminAction } from '@/lib/admin-audit.server';

const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
async function technician(request: Request) {
	const session = await sessionStorage.getSession(request.headers.get('Cookie'));
	const token = session.get('token');
	const user = typeof token === 'string' ? await getSessionUser(token) : null;
	return user?.role === 'technician' ? user : null;
}
export async function loader({ request }: LoaderFunctionArgs) {
	const user = await technician(request);
	if (!user) return fail(403, 'Technician sign-in required.');
	const path = new URL(request.url).pathname;
	if (path.endsWith('/mfa')) {
		const result = await pool.query('SELECT totp_enabled FROM admin_users WHERE id=$1', [user.id]);
		return Response.json({ enabled: Boolean(result.rows[0]?.totp_enabled) }, { headers });
	}
	if (!path.endsWith('/orders')) return fail(404, 'Not found.');
	const result = await pool.query(`SELECT o.id,o.customer_name,o.phone,o.service_area,o.preferred_date,o.notes,o.status,o.created_at,
		COALESCE(json_agg(json_build_object('name',i.service_name)) FILTER (WHERE i.id IS NOT NULL),'[]'::json) AS items
		FROM service_orders o LEFT JOIN service_order_items i ON i.order_id=o.id WHERE o.technician_id=$1
		GROUP BY o.id ORDER BY o.created_at DESC LIMIT 100`, [user.id]);
	return Response.json({ orders: result.rows }, { headers });
}
export async function action({ request }: ActionFunctionArgs) {
	if (request.headers.get('origin') !== new URL(request.url).origin) return fail(403, 'Request origin not allowed.');
	const user = await technician(request);
	if (!user) return fail(403, 'Technician sign-in required.');
	const path = new URL(request.url).pathname;
	const body = await request.json().catch(() => ({}));
	if (path.endsWith('/mfa/setup')) return Response.json(await setupMfa(pool, user), { headers });
	if (path.endsWith('/mfa/verify') || path.endsWith('/mfa/disable')) {
		if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) return fail(400, 'Enter a 6-digit code.');
		const result = path.endsWith('/verify') ? await verifyMfaSetup(pool, user, body.code) : await disableMfa(pool, user, body.code);
		return 'error' in result ? fail(400, result.error) : Response.json({ success: true }, { headers });
	}
	if (!path.endsWith('/orders/update')) return fail(404, 'Not found.');
	if (typeof body.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.id) || !['in_progress', 'completed'].includes(body.status)) return fail(400, 'Invalid order update.');
	const client = await pool.connect();
	try {
		await client.query('BEGIN');
		const result = await client.query("UPDATE service_orders SET status=$1,updated_at=NOW() WHERE id=$2 AND technician_id=$3 AND status IN ('confirmed','in_progress') AND (status<>'confirmed' OR $1='in_progress') RETURNING id", [body.status, body.id, user.id]);
		if (!result.rowCount) { await client.query('ROLLBACK'); return fail(409, 'This order is unavailable or its status cannot be changed.'); }
		await logAdminAction(client, { actorId: user.id, action: 'technician_update_order', details: { orderId: body.id, status: body.status } });
		await client.query('COMMIT');
		return Response.json({ success: true }, { headers });
	} catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; } finally { client.release(); }
}
