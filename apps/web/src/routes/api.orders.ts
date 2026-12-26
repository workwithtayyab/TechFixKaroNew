import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { createHash } from 'node:crypto';
import { pool } from '@/lib/db.js';
import { getCustomerSession } from '@/lib/customer-auth.server';

const noStore = { 'Cache-Control': 'no-store' };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers: noStore });
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export async function loader({ request }: LoaderFunctionArgs) {
	try {
		const { user } = await getCustomerSession(request);
		if (!user) return fail(401, 'Sign in to see your orders.');
		const result = await pool.query(`SELECT o.*, COALESCE(json_agg(json_build_object('name',i.service_name,'unit_price',i.unit_price,'quantity',i.quantity,'line_total',i.line_total)) FILTER (WHERE i.id IS NOT NULL),'[]'::json) AS items
			FROM service_orders o LEFT JOIN service_order_items i ON i.order_id=o.id WHERE o.customer_id=$1 GROUP BY o.id ORDER BY o.created_at DESC LIMIT 100`, [user.id]);
		return Response.json({ orders: result.rows }, { headers: noStore });
	} catch { return fail(503, 'Orders are temporarily unavailable.'); }
}

export async function action({ request }: ActionFunctionArgs) {
	const origin = request.headers.get('origin');
	if (!origin || origin !== new URL(request.url).origin) return fail(403, 'Request origin not allowed.');
	try {
		const { user } = await getCustomerSession(request);
		if (!user) return fail(401, 'Sign in before placing your order.');
		const value: unknown = await request.json().catch(() => null);
		const body = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
		const serviceIds = Array.isArray(body.serviceIds) ? [...new Set(body.serviceIds)] : [];
		const name = typeof body.name === 'string' ? body.name.trim() : '';
		const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
		const serviceArea = typeof body.serviceArea === 'string' ? body.serviceArea.trim() : '';
		const preferredDate = typeof body.preferredDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.preferredDate) ? body.preferredDate : null;
		const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
		const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '';
		const paymentPreference = body.paymentPreference === 'advance_payment_arranged' ? 'advance_payment_arranged' : body.paymentPreference === 'cash_after_service' ? 'cash_after_service' : '';
		if (!serviceIds.length || serviceIds.length > 20 || !serviceIds.every(uuid)) return fail(400, 'Choose one or more priced services.');
		if (!uuid(idempotencyKey)) return fail(400, 'Refresh checkout and try placing your order again.');
		if (!paymentPreference) return fail(400, 'Choose a payment option.');
		if (!name || name.length > 160 || !/^\+?[\d\s().-]{8,25}$/.test(phone) || phone.replace(/\D/g, '').length < 10 || phone.replace(/\D/g, '').length > 15 || !serviceArea || serviceArea.length > 500 || notes.length > 3000) return fail(400, 'Check your name, phone, service address, and notes.');
		const requestFingerprint = createHash('sha256').update(JSON.stringify({
			serviceIds: serviceIds.map(String).sort(), name, phone, serviceArea, preferredDate, notes, paymentPreference,
		})).digest('hex');
		const existing = await pool.query<{ id: string; request_fingerprint: string }>('SELECT id,request_fingerprint FROM service_orders WHERE customer_id=$1 AND idempotency_key=$2', [user.id, idempotencyKey]);
		if (existing.rowCount) return existing.rows[0].request_fingerprint === requestFingerprint
			? Response.json({ orderId: existing.rows[0].id, reused: true }, { headers: noStore })
			: fail(409, 'Checkout details changed. Review your order and submit it again.');
		const services = await pool.query<{ id: string; name: string; price_amount: string; price_type: string }>('SELECT id,name,price_amount,price_type FROM services WHERE id=ANY($1::uuid[]) AND is_active AND price_type=\'starting\' AND price_amount IS NOT NULL', [serviceIds]);
		if (services.rowCount !== serviceIds.length) return fail(400, 'One or more selected services can no longer be ordered at the listed price. Refresh your cart and try again.');
		const subtotal = Math.round(services.rows.reduce((sum, service) => sum + Number(service.price_amount), 0) * 100) / 100;
		const discountPercent = paymentPreference === 'advance_payment_arranged' ? 10 : 0;
		const discountAmount = Math.round(subtotal * discountPercent) / 100;
		const totalDue = Math.round((subtotal - discountAmount) * 100) / 100;
		const client = await pool.connect();
		try {
			await client.query('BEGIN');
			const order = await client.query<{ id: string }>(`INSERT INTO service_orders(customer_id,customer_name,email,phone,service_area,preferred_date,notes,subtotal,idempotency_key,request_fingerprint,payment_preference,discount_percent,discount_amount,total_due)
				VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
				ON CONFLICT (customer_id,idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING RETURNING id`, [user.id, name, user.email, phone, serviceArea, preferredDate, notes, subtotal, idempotencyKey, requestFingerprint, paymentPreference, discountPercent, discountAmount, totalDue]);
			if (!order.rowCount) {
				const previous = await client.query<{ id: string; request_fingerprint: string }>('SELECT id,request_fingerprint FROM service_orders WHERE customer_id=$1 AND idempotency_key=$2 FOR UPDATE', [user.id, idempotencyKey]);
				if (!previous.rowCount || previous.rows[0].request_fingerprint !== requestFingerprint) {
					await client.query('ROLLBACK');
					return fail(409, 'Checkout details changed. Review your order and submit it again.');
				}
				await client.query('COMMIT');
				return Response.json({ orderId: previous.rows[0].id, reused: true }, { headers: noStore });
			}
			for (const service of services.rows) {
				const amount = Number(service.price_amount);
				await client.query('INSERT INTO service_order_items(order_id,service_id,service_name,unit_price,price_type,quantity,line_total) VALUES($1,$2,$3,$4,$5,1,$4)', [order.rows[0].id, service.id, service.name, amount, service.price_type]);
			}
			await client.query('COMMIT');
			return Response.json({ orderId: order.rows[0].id }, { status: 201, headers: noStore });
		} catch { await client.query('ROLLBACK'); return fail(500, 'Your order could not be saved. Please try again.'); }
		finally { client.release(); }
	} catch { return fail(503, 'Ordering is temporarily unavailable. Please try again.'); }
}
