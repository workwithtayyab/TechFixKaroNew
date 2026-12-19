import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { randomUUID } from 'node:crypto';
import { pool } from '@/lib/db.js';
import { getSessionUser, sessionStorage } from '@/lib/auth.server.js';
import { setupMfa, verifyMfaSetup, disableMfa } from '@/lib/mfa.server.js';
import { decryptEmployeeValue, employeeLookupHash, encryptEmployeeValue } from '../../employee-crypto.js';
import { allowedEmployeeFileType, deleteEmployeeFile, employeeFileStorageName, loadEmployeeFile, saveEmployeeFile } from '../../employee-files.js';
import { allowedHeroImageType, deleteHeroFile, heroFileMimeType, heroImageMaxBytes, heroImageStorageName, loadHeroFile, saveHeroFile } from '../../hero-files.js';
import { readFormData } from '@/lib/api.server';
import { notifyCustomerQuote } from '@/lib/enquiry-notifications.server';
import argon2 from 'argon2';

const noStore = { 'Cache-Control': 'no-store' };
async function checkAdmin(request: Request) {
	const session = await sessionStorage.getSession(request.headers.get('Cookie'));
	const token = session.get('token');
	if (!token) return null;
	return getSessionUser(token);
}
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const nonempty = (v: unknown, max: number): v is string => typeof v === 'string' && !!v.trim() && v.trim().length <= max;
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const money = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1_000_000_000;
const integer = (v: unknown, min = 0, max = 1_000_000_000): v is number => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max;
const json = (items: unknown) => Response.json({ items }, { headers: noStore });
const fail = (message: string, status = 400) => new Response(message, { status, headers: noStore });

export async function loader({ request }: LoaderFunctionArgs) {
	const user = await checkAdmin(request);
	if (!user || user.role !== 'admin') return fail('Unauthorized', 403);
	const path = new URL(request.url).pathname.replace('/api/admin/', '');
	if (path === 'enquiries') {
		const [items, admins] = await Promise.all([
			pool.query(`SELECT e.*, a.email AS assigned_email, aw.starts_at AS visit_starts_at,aw.ends_at AS visit_ends_at, COALESCE((SELECT json_agg(json_build_object('action',ea.action,'details',ea.details,'created_at',ea.created_at,'actor_email',actor.email) ORDER BY ea.created_at DESC) FROM enquiry_activity ea LEFT JOIN admin_users actor ON actor.id=ea.actor_id WHERE ea.enquiry_id=e.id),'[]'::json) AS activity FROM enquiries e LEFT JOIN admin_users a ON a.id=e.assigned_to LEFT JOIN appointment_windows aw ON aw.id=e.appointment_window_id ORDER BY e.created_at DESC`),
			pool.query("SELECT id,email,role,created_at FROM admin_users WHERE role='admin' ORDER BY email"),
		]);
		return Response.json({items: items.rows, admins: admins.rows}, {headers: noStore});
	}
	if (path === 'services') return json((await pool.query('SELECT * FROM services ORDER BY ordering ASC')).rows);
	if (path === 'orders') return json((await pool.query(`SELECT o.*,COALESCE(a.email, o.email) AS customer_email,COALESCE(json_agg(json_build_object('name',i.service_name,'unit_price',i.unit_price,'quantity',i.quantity,'line_total',i.line_total)) FILTER (WHERE i.id IS NOT NULL),'[]'::json) AS items FROM service_orders o LEFT JOIN customer_accounts a ON a.id=o.customer_id LEFT JOIN service_order_items i ON i.order_id=o.id GROUP BY o.id,a.email ORDER BY o.created_at DESC LIMIT 300`)).rows);
	if (path === 'overview') {
		const [inventory, orders, employees, enquiries, newEnquiries, overdueFollowups, recentActivity, attentionEnquiries, attentionFollowups] = await Promise.all([
			pool.query('SELECT COUNT(*)::int count FROM inventory_items WHERE is_active AND quantity <= reorder_level'),
			pool.query("SELECT COUNT(*)::int count FROM service_orders WHERE status='pending'"),
			pool.query("SELECT COUNT(*)::int count FROM employees WHERE employment_status='active'"),
			pool.query('SELECT id,name,email,message,handled,status,created_at FROM enquiries WHERE status NOT IN (\'completed\',\'closed\') ORDER BY created_at DESC LIMIT 5'),
			pool.query("SELECT COUNT(*)::int count FROM enquiries WHERE status='new'"),
			pool.query("SELECT COUNT(*)::int count FROM enquiries WHERE follow_up_at <= NOW() AND status NOT IN ('completed','closed')"),
			pool.query(`SELECT ea.action,ea.details,ea.created_at,e.name AS enquiry_name,u.email AS actor_email FROM enquiry_activity ea JOIN enquiries e ON e.id=ea.enquiry_id LEFT JOIN admin_users u ON u.id=ea.actor_id ORDER BY ea.created_at DESC LIMIT 5`),
			pool.query("SELECT id,name,service_name,status,follow_up_at FROM enquiries WHERE status='new' ORDER BY created_at ASC LIMIT 5"),
			pool.query("SELECT id,name,service_name,status,follow_up_at FROM enquiries WHERE follow_up_at <= NOW() AND status NOT IN ('completed','closed') ORDER BY follow_up_at ASC LIMIT 5"),
		]);
		const lowStockItems = await pool.query('SELECT id,sku,name,quantity,reorder_level FROM inventory_items WHERE is_active AND quantity <= reorder_level ORDER BY (reorder_level-quantity) DESC,name LIMIT 5');
		const openOrderRows = await pool.query("SELECT id,customer_name,status,created_at FROM service_orders WHERE status='pending' ORDER BY created_at ASC LIMIT 5");
		return Response.json({ lowStock: inventory.rows[0].count, openOrders: orders.rows[0].count, activeEmployees: employees.rows[0].count, newEnquiries: newEnquiries.rows[0].count, overdueFollowups: overdueFollowups.rows[0].count, recentEnquiries: enquiries.rows, recentActivity: recentActivity.rows, attentionEnquiries: attentionEnquiries.rows, attentionFollowups: attentionFollowups.rows, lowStockItems: lowStockItems.rows, openOrderRows: openOrderRows.rows }, { headers: noStore });
	}
	if (path === 'settings') {
		const rows = (await pool.query('SELECT * FROM site_settings')).rows;
		return Response.json({ items: Object.fromEntries(rows.map(row => [row.key, row.value])) }, { headers: noStore });
	}
	if (path === 'mfa') {
		const rows = (await pool.query('SELECT totp_enabled FROM admin_users WHERE id=$1', [user.id])).rows;
		return Response.json({ enabled: Boolean(rows[0]?.totp_enabled) }, { headers: noStore });
	}
	// Inventory loader routes are commented out while inventory management is disabled
	// if (path === 'inventory') return json((await pool.query(`SELECT i.*, s.name AS supplier_name FROM inventory_items i LEFT JOIN suppliers s ON s.id=i.supplier_id WHERE i.is_active ORDER BY i.name`)).rows);
	// if (path === 'inventory/suppliers') return json((await pool.query('SELECT * FROM suppliers WHERE is_active ORDER BY name')).rows);
	// if (path === 'inventory/history') return json((await pool.query(`SELECT m.*, i.sku, i.name AS item_name, u.email AS actor_email FROM stock_movements m JOIN inventory_items i ON i.id=m.item_id LEFT JOIN admin_users u ON u.id=m.actor_id ORDER BY m.created_at DESC LIMIT 300`)).rows);
	// if (path === 'inventory/orders') return json((await pool.query(`SELECT p.*,s.name supplier_name, COALESCE(json_agg(json_build_object('item_id',i.id,'sku',i.sku,'name',i.name,'quantity',pi.quantity,'unit_cost',pi.unit_cost)) FILTER (WHERE i.id IS NOT NULL),'[]' items FROM purchase_orders p JOIN suppliers s ON s.id=p.supplier_id LEFT JOIN purchase_order_items pi ON pi.purchase_order_id=p.id LEFT JOIN inventory_items i ON i.id=pi.item_id GROUP BY p.id,s.name ORDER BY p.created_at DESC`)).rows);
	if (path === 'employees') return json((await pool.query(`SELECT e.id,e.employee_code,e.full_name,e.email,phone,e.job_title,e.department,e.hire_date,e.employment_status,e.notes,e.requires_government_ids,(e.aadhaar_ciphertext IS NOT NULL) has_aadhaar,(e.pan_ciphertext IS NOT NULL) has_pan,photo.id photo_document_id FROM employees e LEFT JOIN LATERAL (SELECT id FROM employee_documents WHERE employee_id=e.id AND category='photo' ORDER BY created_at DESC LIMIT 1) photo ON TRUE ORDER BY e.full_name`)).rows);
	if (path === 'appointment-windows') return json((await pool.query(`SELECT w.id,w.starts_at,w.ends_at,w.capacity,w.is_active,w.created_at,COUNT(e.id) FILTER (WHERE e.appointment_status IN ('requested','confirmed'))::int AS reserved FROM appointment_windows w LEFT JOIN enquiries e ON e.appointment_window_id=w.id WHERE w.starts_at>NOW() GROUP BY w.id ORDER BY w.starts_at ASC LIMIT 100`)).rows);
	if (path === 'employees/job-titles') return json((await pool.query('SELECT * FROM employee_job_titles WHERE is_active ORDER BY name')).rows);
	if (path === 'employees/departments') return json((await pool.query('SELECT * FROM employee_departments WHERE is_active ORDER BY name')).rows);
	if (path === 'hero-images') {
		const [rows, counts] = await Promise.all([
			pool.query('SELECT id,title,alt_text,storage_key,mime_type,byte_size,is_active,display_order,created_at FROM hero_images ORDER BY display_order ASC, created_at ASC'),
			pool.query('SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE is_active)::int AS active, COUNT(*) FILTER (WHERE NOT is_active)::int AS inactive FROM hero_images'),
		]);
		const summary = counts.rows[0] as { total: number; active: number; inactive: number };
		return Response.json({ items: rows.rows, summary }, { headers: noStore });
	}
	const heroPreview = path.match(/^hero-images\/([0-9a-f-]{36})\/preview$/i);
	if (heroPreview) {
		if (!uuid(heroPreview[1])) return fail('Invalid image id.');
		const result = await pool.query<{ storage_key: string }>('SELECT storage_key FROM hero_images WHERE id=$1', [heroPreview[1]]);
		if (!result.rowCount) return fail('Image not found.', 404);
		try {
			const file = await loadHeroFile(result.rows[0].storage_key);
			return new Response(file, { headers: { ...noStore, 'Content-Type': heroFileMimeType(result.rows[0].storage_key) || 'application/octet-stream', 'Content-Length': String(file.byteLength), 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' } });
		} catch { return fail('Image file is unavailable.', 404); }
	}
	const documentList = path.match(/^employees\/([0-9a-f-]{36})\/documents$/i);
	if (documentList) {
		if (!uuid(documentList[1])) return fail('Invalid employee id.');
		return json((await pool.query('SELECT id,category,original_name,mime_type,byte_size,created_at FROM employee_documents WHERE employee_id=$1 ORDER BY created_at DESC', [documentList[1]])).rows);
	}
	const documentDownload = path.match(/^employees\/([0-9a-f-]{36})\/documents\/([0-9a-f-]{36})\/download$/i);
	if (documentDownload) {
		const [, employeeId, documentId] = documentDownload;
		if (!uuid(employeeId) || !uuid(documentId)) return fail('Invalid employee document.');
		const result = await pool.query('SELECT storage_name,mime_type,original_name FROM employee_documents WHERE id=$1 AND employee_id=$2', [documentId, employeeId]);
		if (!result.rowCount) return fail('Document not found.', 404);
		try {
			const file = await loadEmployeeFile(result.rows[0].storage_name);
			const disposition = result.rows[0].mime_type.startsWith('image/') ? 'inline' : 'attachment';
			return new Response(file, { headers: { ...noStore, 'Content-Type': result.rows[0].mime_type, 'Content-Length': String(file.byteLength), 'Content-Disposition': `${disposition}; filename="employee-file"`, 'X-Content-Type-Options': 'nosniff' } });
		} catch { return fail('Document file is unavailable.', 404); }
	}
	if (path.startsWith('employees/') && path.endsWith('/reveal')) {
		const id = path.slice('employees/'.length, -'/reveal'.length);
		if (!uuid(id)) return fail('Invalid employee id.', 400);
		const client = await pool.connect();
		try {
			const result = await client.query('SELECT aadhaar_ciphertext,pan_ciphertext FROM employees WHERE id=$1', [id]);
			if (!result.rowCount) return fail('Employee not found.', 404);
			await client.query('INSERT INTO employee_audit_log(employee_id,actor_id,action,changed_fields) VALUES($1,$2,$3,$4)', [id,user.id,'reveal_sensitive_ids',JSON.stringify(['aadhaar_number','pan_card_number'])]);
			return Response.json({ aadhaar_number: decryptEmployeeValue(result.rows[0].aadhaar_ciphertext), pan_card_number: decryptEmployeeValue(result.rows[0].pan_ciphertext) }, { headers: noStore });
		} finally { client.release(); }
	}
	if (path.startsWith('employees/') && path.endsWith('/audit')) {
		const id = path.slice('employees/'.length, -'/audit'.length);
		if (!uuid(id)) return fail('Invalid employee id.', 400);
		return json((await pool.query(`SELECT action,changed_fields,created_at,actor_id FROM employee_audit_log WHERE employee_id=$1 ORDER BY created_at DESC LIMIT 100`, [id])).rows);
	}
	if (path.startsWith('employees/')) {
		const id = path.slice('employees/'.length);
		if (!uuid(id)) return fail('Invalid employee id.', 400);
		const result = await pool.query('SELECT id,employee_code,full_name,email,phone,job_title,department,hire_date,employment_status,notes,requires_government_ids,address_ciphertext FROM employees WHERE id=$1', [id]);
		if (!result.rowCount) return fail('Employee not found.', 404);
		const row = result.rows[0];
		return Response.json({ item: { ...row, address: decryptEmployeeValue(row.address_ciphertext) } }, { headers: noStore });
	}
	return fail('Not found', 404);
}

export async function action({ request }: ActionFunctionArgs) {
	const user = await checkAdmin(request);
	if (!user || user.role !== 'admin') return fail('Unauthorized', 403);
	const path = new URL(request.url).pathname.replace('/api/admin/', '');

	if (path === 'orders/update') {
		const body = await request.json().catch(() => ({}));
		const { id, status, payment_status } = body;
		if (!uuid(id)) return fail('Invalid order id');
		await pool.query('UPDATE service_orders SET status = COALESCE($1, status), payment_status = COALESCE($2, payment_status), updated_at = NOW() WHERE id = $3', [status, payment_status, id]);
		return Response.json({ success: true }, { headers: noStore });
	}

	if (path === 'services/upsert') {
		const body = await request.json().catch(() => ({}));
		const { id, name, description, category, category_summary, icon, ordering, is_active, price_amount, price_type } = body;
		if (!nonempty(name, 120)) return fail('Enter a valid service name.');
		if (!nonempty(description, 1000)) return fail('Enter a valid description.');

		if (id && uuid(id)) {
			await pool.query(
				`UPDATE services
				 SET name = $1, description = $2, category = $3, category_summary = $4, icon = $5, ordering = $6, is_active = $7, price_amount = $8, price_type = $9
				 WHERE id = $10`,
				[name, description, category || 'Other', category_summary || null, icon || 'camera', ordering || 0, is_active ?? true, price_amount || null, price_type || 'unlisted', id]
			);
			return Response.json({ success: true }, { headers: noStore });
		} else {
			const res = await pool.query(
				`INSERT INTO services (name, description, category, category_summary, icon, ordering, is_active, price_amount, price_type)
				 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
				[name, description, category || 'Other', category_summary || null, icon || 'camera', ordering || 0, is_active ?? true, price_amount || null, price_type || 'unlisted']
			);
			return Response.json({ success: true, id: res.rows[0].id }, { headers: noStore });
		}
	}

	if (path === 'employees/upsert') {
		const body = await request.json().catch(() => ({}));
		const { id, employee_code, full_name, email, phone, job_title, department, hire_date, employment_status, notes, requires_government_ids } = body;
		if (!nonempty(full_name, 120)) return fail('Enter a valid full name.');
		if (!nonempty(job_title, 120)) return fail('Enter a valid job title.');

		if (id && uuid(id)) {
			await pool.query(
				`UPDATE employees
				 SET employee_code = $1, full_name = $2, email = $3, phone = $4, job_title = $5, department = $6, hire_date = $7, employment_status = $8, notes = $9, updated_at = NOW()
				 WHERE id = $10`,
				[employee_code || null, full_name, email || null, phone || null, job_title, department || null, hire_date || null, employment_status || 'active', notes || null, id]
			);
			return Response.json({ success: true }, { headers: noStore });
		} else {
			const res = await pool.query(
				`INSERT INTO employees (employee_code, full_name, email, phone, job_title, department, hire_date, employment_status, notes, requires_government_ids)
				 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
				[employee_code || null, full_name, email || null, phone || null, job_title, department || null, hire_date || null, employment_status || 'active', notes || null, requires_government_ids || false]
			);
			return Response.json({ success: true, id: res.rows[0].id }, { headers: noStore });
		}
	}

	if (path === 'employees/status') {
		const body = await request.json().catch(() => ({}));
		const { id, employment_status } = body;
		if (!uuid(id)) return fail('Invalid employee id.');
		if (!['active', 'inactive'].includes(employment_status)) return fail('Invalid status.');
		await pool.query('UPDATE employees SET employment_status = $1, updated_at = NOW() WHERE id = $2', [employment_status, id]);
		return Response.json({ success: true }, { headers: noStore });
	}

	if (path === 'settings/save') {
		const body = await request.json().catch(() => ({}));
		const { key, value } = body;
		if (!nonempty(key, 100)) return fail('Invalid setting key.');
		await pool.query(
			`INSERT INTO site_settings (key, value) VALUES ($1, $2)
			 ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
			[key, typeof value === 'string' ? value : '']
		);
		return Response.json({ success: true }, { headers: noStore });
	}

	if (path === 'enquiries/delete') {
		const body = await request.json().catch(() => ({}));
		const { id } = body;
		if (!uuid(id)) return fail('Invalid enquiry id.');
		await pool.query('DELETE FROM enquiries WHERE id = $1', [id]);
		return Response.json({ success: true }, { headers: noStore });
	}

	if (path === 'enquiries/update') {
		const body = await request.json().catch(() => ({}));
		const { id, status, assigned_to, follow_up_at } = body;
		if (!uuid(id)) return fail('Invalid enquiry id.');
		await pool.query('UPDATE enquiries SET status=$1, assigned_to=$2, follow_up_at=$3 WHERE id=$4', [status, assigned_to || null, follow_up_at || null, id]);
		return Response.json({ success: true }, { headers: noStore });
	}

	if (path === 'services/delete') {
		const body = await request.json().catch(() => ({}));
		const { id } = body;
		if (!uuid(id)) return fail('Invalid service id');
		await pool.query('DELETE FROM services WHERE id = $1', [id]);
		return Response.json({ success: true }, { headers: noStore });
	}

	if (path === 'admins/upsert') {
		const body = await request.json().catch(() => ({}));
		const { id, email, role, password } = body;
		if (!nonempty(email, 120) || !nonempty(role, 50)) return fail('Invalid email or role.');
		if (!['admin', 'super-admin'].includes(role)) return fail('Invalid role.');
		if (!id && (!password || !nonempty(password, 128))) return fail('Password is required for new admin users.');

		if (id && uuid(id)) {
			const updates = [`email = $1`, `role = $2`, `updated_at = NOW()`];
			const values = [email, role, id];
			if (password) {
				const hash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
				updates.push(`password_hash = $${values.length + 1}`);
				values.push(hash);
			}
			values.push(id);
			await pool.query(
				`UPDATE admin_users SET ${updates.join(', ')} WHERE id = $${values.length}`,
				values
			);
			return Response.json({ success: true }, { headers: noStore });
		} else {
			const hash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
			const res = await pool.query(
				`INSERT INTO admin_users (id, email, role, password_hash) VALUES ($1, $2, $3, $4) RETURNING id`,
				[randomUUID(), email, role, hash]
			);
			return Response.json({ success: true, id: res.rows[0].id }, { headers: noStore });
		}
	}

	if (path === 'hero-images/upload') {
		const formData = await readFormData(request);
		const file = formData.get('file');
		if (!(file instanceof File)) return fail('Choose an image file to upload.');
		const title = nonempty(formData.get('title'), 120) ? String(formData.get('title')).trim() : '';
		const altText = text(formData.get('alt_text'), 200) ? String(formData.get('alt_text')).trim() : '';
		if (file.size === 0 || file.size > heroImageMaxBytes()) return fail('Image must be between 1 byte and 5 MB.');
		if (!allowedHeroImageType(file.type)) return fail('Upload a JPG, PNG or WEBP image.');

		const storageKey = heroImageStorageName(file.type);
		try {
			await saveHeroFile(storageKey, new Uint8Array(await file.arrayBuffer()));
		} catch {
			return fail('Could not store the image. Try again.');
		}

		try {
			const maxOrder = await pool.query('SELECT COALESCE(MAX(display_order),0)::int AS m FROM hero_images');
			const nextOrder = (maxOrder.rows[0] as { m: number }).m;
			const id = randomUUID();
			const insert = await pool.query(
				`INSERT INTO hero_images (id, title, alt_text, storage_key, image_url, mime_type, byte_size, is_active, display_order, created_by)
				VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8,$9)`,
				[id, title || 'Technician', altText, storageKey, `/api/hero-images/${id}`, file.type, file.size, nextOrder, user.id],
			);
			return json({ success: true, id });
		} catch {
			await deleteHeroFile(storageKey).catch(() => undefined);
			return fail('Could not save the image. It was not added.');
		}
	}

	if (path === 'hero-images/update') {
		const body = await request.json().catch(() => ({}));
		const { id, title, alt_text, is_active } = body;
		if (!uuid(id)) return fail('Invalid image id.');
		const setClauses: string[] = [];
		const values: unknown[] = [];
		if (nonempty(title, 120)) { setClauses.push(`title=$${values.length + 1}`); values.push(String(title).trim()); }
		if (text(alt_text, 200)) { setClauses.push(`alt_text=$${values.length + 1}`); values.push(String(alt_text).trim()); }
		if (typeof is_active === 'boolean') { setClauses.push(`is_active=$${values.length + 1}`); values.push(is_active); }
		if (!setClauses.length) return fail('Nothing to update.');
		values.push(id);
		await pool.query(
			`UPDATE hero_images SET ${setClauses.join(', ')}, updated_at = NOW() WHERE id = $${values.length}`,
			values,
		);
		return json({ success: true });
	}

	if (path === 'hero-images/order') {
		const body = await request.json().catch(() => ({}));
		const ids = Array.isArray(body.ids) ? body.ids : [];
		if (!ids.length || ids.length > 100) return fail('Invalid ordering.');
		if (!ids.every(uuid)) return fail('Invalid image ids.');
		const client = await pool.connect();
		try {
			await client.query('BEGIN');
			for (const [position, imageId] of ids.entries()) {
				await client.query('UPDATE hero_images SET display_order = $1, updated_at = NOW() WHERE id = $2', [position, imageId]);
			}
			await client.query('COMMIT');
			return json({ success: true });
		} catch (error) {
			await client.query('ROLLBACK');
			throw error;
		} finally {
			client.release();
		}
	}

	if (path === 'hero-images/replace') {
		const formData = await readFormData(request);
		const id = formData.get('id');
		const file = formData.get('file');
		if (!uuid(id)) return fail('Invalid image id.');
		if (!(file instanceof File)) return fail('Choose an image file to upload.');
		if (file.size === 0 || file.size > heroImageMaxBytes()) return fail('Image must be between 1 byte and 5 MB.');
		if (!allowedHeroImageType(file.type)) return fail('Replace with a JPG, PNG or WEBP image.');

		// Upload the new file first; only touch the old one after this succeeds,
		// so a failed replacement never leaves the image without a file.
		const current = await pool.query<{ storage_key: string }>('SELECT storage_key FROM hero_images WHERE id=$1', [id]);
		if (!current.rowCount) return fail('Image not found.', 404);

		const newKey = heroImageStorageName(file.type);
		try {
			await saveHeroFile(newKey, new Uint8Array(await file.arrayBuffer()));
		} catch {
			return fail('Could not store the replacement image. The original is unchanged.');
		}
		try {
			await pool.query(
				'UPDATE hero_images SET storage_key=$1, mime_type=$2, byte_size=$3, image_url=$4, updated_at=NOW() WHERE id=$5',
				[newKey, file.type, file.size, `/api/hero-images/${id}`, id],
			);
			await deleteHeroFile(current.rows[0].storage_key);
			return json({ success: true });
		} catch {
			await deleteHeroFile(newKey).catch(() => undefined);
			return fail('Could not replace the image. The original is unchanged.');
		}
	}

	if (path === 'hero-images/delete') {
		const body = await request.json().catch(() => ({}));
		const { id } = body;
		if (!uuid(id)) return fail('Invalid image id.');
		const result = await pool.query<{ storage_key: string }>('SELECT storage_key FROM hero_images WHERE id=$1', [id]);
		if (!result.rowCount) return fail('Image not found.', 404);
		// Remove the file first (best effort) so a delete never leaves the DB
		// pointing at a record whose bytes are gone; then remove the record.
		await deleteHeroFile(result.rows[0].storage_key).catch(() => undefined);
		await pool.query('DELETE FROM hero_images WHERE id=$1', [id]);
		return json({ success: true });
	}

	/* INVENTORY MANAGEMENT — the inventory endpoints below are commented out while inventory
		is disabled. To restore, remove this opening marker and the matching closing marker
		located after the last inventory route. */
	/*
	// INVENTORY ITEMS UPSERT
	if (path === 'inventory/upsert') {
		const body = await request.json().catch(() => ({}));
		const { id, sku, name, description, quantity, reorder_level, unit_cost, unit_price, supplier_id, quantity_reason } = body;

		if (!nonempty(sku, 50)) return fail('Enter a valid SKU.');
		if (!nonempty(name, 120)) return fail('Enter a valid item name.');
		if (!integer(quantity, 0)) return fail('Quantity must be a non-negative integer.');
		if (!integer(reorder_level, 0)) return fail('Reorder level must be a non-negative integer.');
		if (!money(unit_cost)) return fail('Unit cost must be a valid number.');
		if (!money(unit_price)) return fail('Unit price must be a valid number.');

		const quantityVal = Number(quantity);
		const reorderVal = Number(reorder_level);
		const unitCostVal = Number(unit_cost);
		const unitPriceVal = Number(unit_price);

		if (id && uuid(id)) {
			const existing = await pool.query('SELECT quantity FROM inventory_items WHERE id = $1', [id]);
			if (!existing.rowCount) return fail('Item not found.', 404);

			// Check if quantity changed and reason is required
			if (existing.rows[0].quantity !== quantityVal && !quantity_reason.trim()) {
				return fail('Enter a reason for changing stock quantity.');
			}

			await pool.query(
				`UPDATE inventory_items
				 SET sku = $1, name = $2, description = $3, quantity = $4, reorder_level = $5,
					 unit_cost = $6, unit_price = $7, supplier_id = $8, updated_at = NOW()
				 WHERE id = $9`,
				[sku, name, description, quantityVal, reorderVal, unitCostVal, unitPriceVal, supplier_id || null, id]
			);

			// Record stock movement if quantity changed
			if (existing.rows[0].quantity !== quantityVal) {
				const change = quantityVal - existing.rows[0].quantity;
				await pool.query(
					`INSERT INTO stock_movements (item_id, movement_type, quantity_change, quantity_before, quantity_after, reason, actor_id)
					 VALUES ($1, 'adjustment', $2, $3, $4, $5, $6)`,
					[id, change, existing.rows[0].quantity, quantityVal, quantity_reason.trim(), user.id]
				);
			}

			return Response.json({ success: true }, { headers: noStore });
		} else {
			const res = await pool.query(
				`INSERT INTO inventory_items (sku, name, description, quantity, reorder_level, unit_cost, unit_price, supplier_id)
				 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
				[sku, name, description, quantityVal, reorderVal, unitCostVal, unitPriceVal, supplier_id || null]
			);

			// Record opening balance
			await pool.query(
				`INSERT INTO stock_movements (item_id, movement_type, quantity_change, quantity_before, quantity_after, reason, actor_id)
				 VALUES ($1, 'opening', $2, 0, $2, 'Initial stock', $3)`,
				[res.rows[0].id, quantityVal, user.id]
			);

			return Response.json({ success: true, id: res.rows[0].id }, { headers: noStore });
		}
	}

	// INVENTORY ADJUST STOCK
	if (path === 'inventory/adjust') {
		const body = await request.json().catch(() => ({}));
		const { id, delta, reason } = body;

		if (!uuid(id)) return fail('Invalid item id.');
		if (!Number.isSafeInteger(delta) || delta === 0) return fail('Enter a nonzero whole number.');
		if (!nonempty(reason, 500)) return fail('Add a reason for this stock adjustment.');

		const result = await pool.query('SELECT quantity FROM inventory_items WHERE id = $1', [id]);
		if (!result.rowCount) return fail('Item not found.', 404);

		const newQuantity = result.rows[0].quantity + delta;
		if (newQuantity < 0) return fail('Stock cannot go negative.');

		await pool.query(
			`UPDATE inventory_items SET quantity = $1, updated_at = NOW() WHERE id = $2`,
			[newQuantity, id]
		);

		await pool.query(
			`INSERT INTO stock_movements (item_id, movement_type, quantity_change, quantity_before, quantity_after, reason, actor_id)
			 VALUES ($1, 'adjustment', $2, $3, $4, $5, $6)`,
			[id, delta, result.rows[0].quantity, newQuantity, reason.trim(), user.id]
		);

		return Response.json({ success: true }, { headers: noStore });
	}

	// SUPPLIER UPSERT
	if (path === 'inventory/supplier/upsert') {
		const body = await request.json().catch(() => ({}));
		const { id, name, contact_name, email, phone, notes } = body;

		if (!nonempty(name, 120)) return fail('Enter a valid supplier name.');

		if (id && uuid(id)) {
			await pool.query(
				`UPDATE suppliers
				 SET name = $1, contact_name = $2, email = $3, phone = $4, notes = $5, updated_at = NOW()
				 WHERE id = $6`,
				[name, contact_name, email, phone, notes, id]
			);
			return Response.json({ success: true }, { headers: noStore });
		} else {
			const res = await pool.query(
				`INSERT INTO suppliers (name, contact_name, email, phone, notes)
				 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
				[name, contact_name, email, phone, notes]
			);
			return Response.json({ success: true, id: res.rows[0].id }, { headers: noStore });
		}
	}

	// PURCHASE ORDER CREATE
	if (path === 'inventory/order') {
		const body = await request.json().catch(() => ({}));
		const { supplier_id, order_number, notes, items } = body;

		if (!uuid(supplier_id)) return fail('Select a supplier.');
		if (!nonempty(order_number, 50)) return fail('Enter a valid order number.');

		// Validate items
		if (!Array.isArray(items) || items.length === 0) return fail('Add at least one item.');

		const itemMap = new Map();
		const validatedItems = items.map((item, index) => {
			if (!uuid(item.item_id)) throw new Error(`Item ${index + 1}: Invalid item`);
			if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) throw new Error(`Item ${index + 1}: Invalid quantity`);
			if (!money(item.unit_cost)) throw new Error(`Item ${index + 1}: Invalid unit cost`);

			if (itemMap.has(item.item_id)) throw new Error(`Duplicate item in order`);
			itemMap.set(item.item_id, true);

			return item;
		});

		const client = await pool.connect();
		try {
			await client.query('BEGIN');

			const res = await client.query(
				`INSERT INTO purchase_orders (supplier_id, order_number, notes, created_by)
				 VALUES ($1, $2, $3, $4) RETURNING id`,
				[supplier_id, order_number, notes, user.id]
			);

			const orderId = res.rows[0].id;

			for (const item of validatedItems) {
				await client.query(
					`INSERT INTO purchase_order_items (purchase_order_id, item_id, quantity, unit_cost)
					 VALUES ($1, $2, $3, $4)`,
					[orderId, item.item_id, item.quantity, item.unit_cost]
				);
			}

			await client.query('COMMIT');
			return Response.json({ success: true, id: orderId }, { headers: noStore });
		} catch (error) {
			await client.query('ROLLBACK');
			throw error;
		} finally {
			client.release();
		}
	}

	// PURCHASE ORDER RECEIVE
	if (path === 'inventory/order/receive') {
		const body = await request.json().catch(() => ({}));
		const { id } = body;

		if (!uuid(id)) return fail('Invalid order id.');

		const client = await pool.connect();
		try {
			await client.query('BEGIN');

			// Get order with items
			const orderResult = await client.query(
				`SELECT p.*, s.name AS supplier_name, json_agg(json_build_object('id', i.id, 'sku', i.sku, 'name', i.name, 'quantity', pi.quantity, 'unit_cost', pi.unit_cost)) AS items
				 FROM purchase_orders p
				 JOIN suppliers s ON s.id = p.supplier_id
				 LEFT JOIN purchase_order_items pi ON pi.purchase_order_id = p.id
				 LEFT JOIN inventory_items i ON i.id = pi.item_id
				 WHERE p.id = $1
				 GROUP BY p.id, s.name`,
				[id]
			);

			if (!orderResult.rowCount) return fail('Order not found.', 404);
			const order = orderResult.rows[0];
			if (order.status === 'received') return fail('Order already received.');

			// Update order status and received_at
			await client.query(
				`UPDATE purchase_orders SET status = 'received', received_at = NOW() WHERE id = $1`,
				[id]
			);

			// Update inventory and record movements
			for (const item of order.items) {
				if (!item.id) continue;

				const current = await client.query('SELECT quantity FROM inventory_items WHERE id = $1', [item.id]);
				if (!current.rowCount) continue;

				const newQuantity = current.rows[0].quantity + Number(item.quantity);

				await client.query(
					`UPDATE inventory_items SET quantity = $1, updated_at = NOW() WHERE id = $2`,
					[newQuantity, item.id]
				);

				await client.query(
					`INSERT INTO stock_movements (item_id, movement_type, quantity_change, quantity_before, quantity_after, reason, purchase_order_id, actor_id)
					 VALUES ($1, 'purchase_receipt', $2, $3, $4, 'Purchase order received', $5, $6)`,
					[item.id, Number(item.quantity), current.rows[0].quantity, newQuantity, id, user.id]
				);
			}

			await client.query('COMMIT');
			return Response.json({ success: true }, { headers: noStore });
		} catch (error) {
			await client.query('ROLLBACK');
			throw error;
		} finally {
			client.release();
		}
	}
	*/

	return fail('Not found', 404);
}