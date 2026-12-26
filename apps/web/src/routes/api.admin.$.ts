import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import { pool } from '@/lib/db.js';
import { getSessionUser, isAdminRole, sessionStorage } from '@/lib/auth.server.js';
import { setupMfa, verifyMfaSetup, disableMfa } from '@/lib/mfa.server.js';
import { decryptEmployeeValue, employeeLookupHash, encryptEmployeeValue } from '../../employee-crypto.js';
import { allowedEmployeeFileType, deleteEmployeeFile, employeeFileStorageName, loadEmployeeFile, saveEmployeeFile } from '../../employee-files.js';
import { allowedHeroImageType, deleteHeroFile, heroFileMimeType, heroImageMaxBytes, heroImageStorageName, loadHeroFile, saveHeroFile } from '../../hero-files.js';
import { readFormData } from '@/lib/api.server';
import { notifyCustomerQuote } from '@/lib/enquiry-notifications.server';
import { logAdminAction } from '@/lib/admin-audit.server.js';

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
	if (!user || !isAdminRole(user.role)) return fail('Unauthorized', 403);
	const path = new URL(request.url).pathname.replace('/api/admin/', '');
	if (path === 'admins' && user.role !== 'super-admin') return fail('Only a super administrator can manage admin accounts.', 403);
	if (path === 'search') {
		const term = new URL(request.url).searchParams.get('q')?.trim().slice(0, 120) ?? '';
		if (term.length < 2) return Response.json({ items: [] }, { headers: noStore });
		const pattern = `%${term.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
		const result = await pool.query(`
			SELECT * FROM (
				SELECT 'services' section, id::text id, name title, COALESCE(category, 'Service') detail FROM services WHERE name ILIKE $1 OR COALESCE(description,'') ILIKE $1 OR COALESCE(category,'') ILIKE $1
				UNION ALL
				SELECT 'orders', id::text, 'Order ' || upper(left(id::text,8)) || ' · ' || customer_name, email || ' · ' || status FROM service_orders WHERE customer_name ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1 OR id::text ILIKE $1 OR status ILIKE $1
				UNION ALL
				SELECT 'employees', id::text, full_name, employee_code || ' · ' || job_title || CASE WHEN COALESCE(email,'')='' THEN '' ELSE ' · ' || email END FROM employees WHERE full_name ILIKE $1 OR employee_code ILIKE $1 OR COALESCE(email,'') ILIKE $1 OR phone ILIKE $1 OR job_title ILIKE $1 OR department ILIKE $1
				UNION ALL
				SELECT 'enquiries', id::text, name, email || ' · ' || COALESCE(service_name,'Enquiry') || ' · ' || COALESCE(status,'open') FROM enquiries WHERE name ILIKE $1 OR email ILIKE $1 OR message ILIKE $1 OR COALESCE(service_name,'') ILIKE $1 OR phone ILIKE $1 OR id::text ILIKE $1
				UNION ALL
				SELECT 'admins', id::text, email, role || CASE WHEN is_active THEN ' · Active' ELSE ' · Inactive' END FROM admin_users WHERE $2 AND (email ILIKE $1 OR role ILIKE $1)
				UNION ALL
				SELECT 'hero-images', id::text, title, alt_text FROM hero_images WHERE title ILIKE $1 OR alt_text ILIKE $1
				UNION ALL
				SELECT 'content', key, key, 'Site content setting' FROM site_settings WHERE key ILIKE $1
			) matches ORDER BY section, title LIMIT 60`, [pattern, user.role === 'super-admin']);
		return Response.json({ items: result.rows }, { headers: noStore });
	}
	if (path === 'admins') {
		const rows = (await pool.query('SELECT id, email, role, is_active, created_at, last_login_at FROM admin_users ORDER BY created_at DESC')).rows;
		return Response.json(rows, { headers: noStore });
	}
	if (path === 'technicians') return json((await pool.query("SELECT id,email FROM admin_users WHERE role='technician' AND is_active ORDER BY email")).rows);
	if (path === 'enquiries') {
		const [items, admins] = await Promise.all([
			pool.query(`SELECT e.*, a.email AS assigned_email, aw.starts_at AS visit_starts_at,aw.ends_at AS visit_ends_at,cw.starts_at AS change_visit_starts_at,cw.ends_at AS change_visit_ends_at, COALESCE((SELECT json_agg(json_build_object('action',ea.action,'details',ea.details,'created_at',ea.created_at,'actor_email',actor.email) ORDER BY ea.created_at DESC) FROM enquiry_activity ea LEFT JOIN admin_users actor ON actor.id=ea.actor_id WHERE ea.enquiry_id=e.id),'[]'::json) AS activity FROM enquiries e LEFT JOIN admin_users a ON a.id=e.assigned_to LEFT JOIN appointment_windows aw ON aw.id=e.appointment_window_id LEFT JOIN appointment_windows cw ON cw.id=e.appointment_change_window_id ORDER BY e.created_at DESC`),
			pool.query("SELECT id,email FROM admin_users WHERE role='admin' ORDER BY email"),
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
	if (path === 'inventory') return json((await pool.query(`SELECT i.*, s.name AS supplier_name FROM inventory_items i LEFT JOIN suppliers s ON s.id=i.supplier_id WHERE i.is_active ORDER BY i.name`)).rows);
	if (path === 'inventory/suppliers') return json((await pool.query('SELECT * FROM suppliers WHERE is_active ORDER BY name')).rows);
	if (path === 'inventory/history') return json((await pool.query(`SELECT m.*, i.sku, i.name AS item_name, u.email AS actor_email FROM stock_movements m JOIN inventory_items i ON i.id=m.item_id LEFT JOIN admin_users u ON u.id=m.actor_id ORDER BY m.created_at DESC LIMIT 300`)).rows);
	if (path === 'inventory/orders') return json((await pool.query(`SELECT p.*,s.name supplier_name, COALESCE(json_agg(json_build_object('item_id',i.id,'sku',i.sku,'name',i.name,'quantity',pi.quantity,'unit_cost',pi.unit_cost)) FILTER (WHERE i.id IS NOT NULL),'[]') items FROM purchase_orders p JOIN suppliers s ON s.id=p.supplier_id LEFT JOIN purchase_order_items pi ON pi.purchase_order_id=p.id LEFT JOIN inventory_items i ON i.id=pi.item_id GROUP BY p.id,s.name ORDER BY p.created_at DESC`)).rows);
	if (path === 'employees') return json((await pool.query(`SELECT e.id,e.employee_code,e.full_name,e.email,phone,e.job_title,e.department,e.hire_date,e.employment_status,e.notes,e.requires_government_ids,(e.aadhaar_ciphertext IS NOT NULL) has_aadhaar,(e.pan_ciphertext IS NOT NULL) has_pan,photo.id photo_document_id FROM employees e LEFT JOIN LATERAL (SELECT id FROM employee_documents WHERE employee_id=e.id AND category='photo' ORDER BY created_at DESC LIMIT 1) photo ON TRUE ORDER BY e.full_name`)).rows);
	if (path === 'appointment-windows') return json((await pool.query(`SELECT w.id,w.starts_at,w.ends_at,w.capacity,w.is_active,w.created_at,COUNT(DISTINCT e.id) FILTER (WHERE e.appointment_window_id=w.id AND e.appointment_status IN ('requested','confirmed') OR e.appointment_change_window_id=w.id AND e.appointment_change_kind='reschedule')::int AS reserved FROM appointment_windows w LEFT JOIN enquiries e ON (e.appointment_window_id=w.id AND e.appointment_status IN ('requested','confirmed')) OR (e.appointment_change_window_id=w.id AND e.appointment_change_kind='reschedule') WHERE w.starts_at>NOW() GROUP BY w.id ORDER BY w.starts_at ASC LIMIT 100`)).rows);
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
	const origin = request.headers.get('origin');
	if (!origin || origin !== new URL(request.url).origin) return fail('Request origin not allowed.', 403);
	const user = await checkAdmin(request);
	if (!user || !isAdminRole(user.role)) return fail('Unauthorized', 403);
	const path = new URL(request.url).pathname.replace('/api/admin/', '');
	if ((path === 'admins' || path.startsWith('admins/')) && user.role !== 'super-admin') return fail('Only a super administrator can manage admin accounts.', 403);
	if (path === 'mfa/setup') {
		const setup = await setupMfa(pool, user);
		return Response.json(setup, { headers: noStore });
	}
	if (path === 'mfa/verify') {
		const body = await request.json().catch(() => ({}));
		const code = typeof body.code === 'string' ? body.code.trim() : '';
		if (!/^\d{6}$/.test(code)) return fail('Enter the 6-digit code from your authenticator.');
		const result = await verifyMfaSetup(pool, user, code);
		if ('error' in result) return fail(result.error);
		return Response.json({ success: true }, { headers: noStore });
	}
	if (path === 'mfa/disable') {
		const body = await request.json().catch(() => ({}));
		const code = typeof body.code === 'string' ? body.code.trim() : '';
		if (!/^\d{6}$/.test(code)) return fail('Enter the 6-digit code from your authenticator.');
		const result = await disableMfa(pool, user, code);
		if ('error' in result) return fail(result.error);
		return Response.json({ success: true }, { headers: noStore });
	}
	if (path === 'mfa/disable-all') {
		if (user.role !== 'super-admin') return fail('Only a super administrator can turn off MFA for all admin accounts.', 403);
		const client = await pool.connect();
		try {
			await client.query('BEGIN');
			const result = await client.query(
				'UPDATE admin_users SET totp_enabled = FALSE, totp_secret = NULL WHERE totp_enabled = TRUE RETURNING id',
			);
			const disabled = result.rowCount ?? result.rows.length;
			await logAdminAction(client, {
				actorId: user.id,
				action: 'disable_all_admin_mfa',
				details: { disabledCount: disabled },
			});
			await client.query('COMMIT');
			return Response.json({ success: true, disabled }, { headers: noStore });
		} catch (error) {
			await client.query('ROLLBACK').catch(() => undefined);
			throw error;
		} finally {
			client.release();
		}
	}

	if (path === 'admins') {
		const body = await request.json().catch(() => ({}));
		const { email, role, password } = body;
		if (!nonempty(email, 255)) return fail('Enter a valid email address.');
		if (!['admin', 'super-admin', 'technician'].includes(role)) return fail('Invalid role.');
		if (!password || password.length < 8) return fail('Password must be at least 8 characters.');

		// Check if email already exists
		const existing = await pool.query('SELECT id FROM admin_users WHERE email = $1', [email.toLowerCase()]);
		if (existing.rowCount) return fail('An admin with this email already exists.');

		// Hash password
		const password_hash = await argon2.hash(password);

		// Insert new admin
		const res = await pool.query(
			`INSERT INTO admin_users (email, password_hash, role, is_active)
			 VALUES ($1, $2, $3, TRUE) RETURNING id, email, role, is_active, created_at, last_login_at`,
			[email.toLowerCase(), password_hash, role]
		);

		// Log admin action
		await logAdminAction(pool, {
			actorId: user.id,
			targetAdminId: res.rows[0].id,
			action: 'create_admin',
			details: { email: res.rows[0].email, role: res.rows[0].role },
		});

		return Response.json({ success: true, admin: res.rows[0] }, { headers: noStore });
	}

	if (path === 'admins/upsert') {
		const body = await request.json().catch(() => ({}));
		const { id, email, role, password } = body;

		if (id && uuid(id)) {
			// Update existing admin
			if (!nonempty(email, 255)) return fail('Enter a valid email address.');
			if (!['admin', 'super-admin', 'technician'].includes(role)) return fail('Invalid role.');
			if (id === user.id && role !== 'super-admin') return fail('You cannot remove your own super administrator access.', 403);

			// Only super-admin can change roles
			if (user.role !== 'super-admin' && role !== 'admin') {
				return fail('Only a super administrator can change roles.', 403);
			}

			const updates: string[] = [];
			const values: unknown[] = [];

			updates.push(`email = $${values.length + 1}`); values.push(email.toLowerCase());
			updates.push(`role = $${values.length + 1}`); values.push(role);
			// Handle password: "UNCHANGED" means keep current password, empty string for new admin creation is handled elsewhere
			if (password && password !== 'UNCHANGED' && password.length >= 8) {
				const password_hash = await argon2.hash(password);
				updates.push(`password_hash = $${values.length + 1}`); values.push(password_hash);
				// Also bump session_generation to invalidate existing sessions
				updates.push(`session_generation = session_generation + 1`);
			}

			values.push(id);
			await pool.query(
				`UPDATE admin_users SET ${updates.join(', ')} WHERE id = $${values.length}`,
				values
			);

			// Log admin action
			await logAdminAction(pool, {
				actorId: user.id,
				targetAdminId: id,
				action: 'update_admin',
				details: { email, role },
			});

			return Response.json({ success: true }, { headers: noStore });
		} else {
			// Create new admin
			if (!nonempty(email, 255)) return fail('Enter a valid email address.');
			if (!['admin', 'super-admin', 'technician'].includes(role)) return fail('Invalid role.');
			if (!password || password.length < 8) return fail('Password must be at least 8 characters.');

			// Only super-admin can create super-admin
			if (role === 'super-admin' && user.role !== 'super-admin') {
				return fail('Only a super administrator can create super-admin accounts.', 403);
			}

			const existing = await pool.query('SELECT id FROM admin_users WHERE email = $1', [email.toLowerCase()]);
			if (existing.rowCount) return fail('An admin with this email already exists.');

			const password_hash = await argon2.hash(password);
			const res = await pool.query(
				`INSERT INTO admin_users (email, password_hash, role, is_active)
				 VALUES ($1, $2, $3, TRUE) RETURNING id, email, role, is_active, created_at, last_login_at`,
				[email.toLowerCase(), password_hash, role]
			);

			// Log admin action
			await logAdminAction(pool, {
				actorId: user.id,
				targetAdminId: res.rows[0].id,
				action: 'create_admin',
				details: { email: res.rows[0].email, role: res.rows[0].role },
			});

			return Response.json({ success: true, admin: res.rows[0] }, { headers: noStore });
		}
	}

	if (path === 'admins/status') {
		const body = await request.json().catch(() => ({}));
		const { id, is_active } = body;
		if (!uuid(id)) return fail('Invalid admin id.');
		if (typeof is_active !== 'boolean') return fail('Invalid status.');

		// Prevent self-deactivation
		if (id === user.id && !is_active) {
			return fail('You cannot deactivate your own account.', 403);
		}

		// Get target admin info for logging
		const target = await pool.query('SELECT email, role FROM admin_users WHERE id = $1', [id]);
		if (!target.rowCount) return fail('Admin not found.', 404);

		await pool.query(
			`UPDATE admin_users
			 SET is_active = $1,
			     session_generation = session_generation + 1,
			     deactivated_at = CASE WHEN $1 THEN NULL ELSE NOW() END,
			     deactivated_by = CASE WHEN $1 THEN NULL::uuid ELSE $2::uuid END
			 WHERE id = $3`,
			[is_active, user.id, id],
		);

		// Log admin action
		await logAdminAction(pool, {
			actorId: user.id,
			targetAdminId: id,
			action: is_active ? 'activate_admin' : 'deactivate_admin',
			details: { email: target.rows[0].email, role: target.rows[0].role },
		});

		return Response.json({ success: true }, { headers: noStore });
	}

	if (path === 'admins/delete') {
		const body = await request.json().catch(() => ({}));
		const { id } = body;
		if (!uuid(id)) return fail('Invalid admin id.');

		// Prevent self-deletion
		if (id === user.id) {
			return fail('You cannot delete your own account.', 403);
		}

		// Get target admin info for logging
		const target = await pool.query('SELECT email, role FROM admin_users WHERE id = $1', [id]);
		if (!target.rowCount) return fail('Admin not found.', 404);

		// Only super-admin can delete super-admin
		if (target.rows[0].role === 'super-admin' && user.role !== 'super-admin') {
			return fail('Only a super administrator can delete super-admin accounts.', 403);
		}

		await pool.query('DELETE FROM admin_users WHERE id = $1', [id]);

		// Log admin action
		await logAdminAction(pool, {
			actorId: user.id,
			targetAdminId: id,
			action: 'delete_admin',
			details: { email: target.rows[0].email, role: target.rows[0].role },
		});

		return Response.json({ success: true }, { headers: noStore });
	}

	if (path === 'appointment-windows/create') {
		const body = await request.json().catch(() => ({}));
		const startsAt = typeof body.starts_at === 'string' ? new Date(body.starts_at) : new Date(Number.NaN);
		const endsAt = typeof body.ends_at === 'string' ? new Date(body.ends_at) : new Date(Number.NaN);
		const capacity = body.capacity;
		if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || endsAt <= startsAt || startsAt <= new Date() || !integer(capacity, 1, 50)) return fail('Choose a future visit window with a valid end time and capacity.');
		const result = await pool.query('INSERT INTO appointment_windows(starts_at,ends_at,capacity,created_by) VALUES($1,$2,$3,$4) RETURNING id', [startsAt.toISOString(), endsAt.toISOString(), capacity, user.id]);
		return Response.json({ success: true, id: result.rows[0].id }, { headers: noStore });
	}
	if (path === 'appointment-windows/deactivate') {
		const body = await request.json().catch(() => ({}));
		if (!uuid(body.id)) return fail('Invalid visit window.');
		const result = await pool.query(`UPDATE appointment_windows w SET is_active=FALSE WHERE w.id=$1 AND NOT EXISTS (SELECT 1 FROM enquiries e WHERE (e.appointment_window_id=w.id AND e.appointment_status IN ('requested','confirmed')) OR (e.appointment_change_window_id=w.id AND e.appointment_change_kind='reschedule')) RETURNING w.id`, [body.id]);
		if (!result.rowCount) return fail('This window has a pending or confirmed visit, or it no longer exists.', 409);
		return Response.json({ success: true }, { headers: noStore });
	}
	if (path === 'enquiries/appointment-response') {
		const body = await request.json().catch(() => ({}));
		const { id, decision } = body;
		if (!uuid(id) || !['approve', 'decline'].includes(decision)) return fail('Invalid appointment decision.');
		const client = await pool.connect();
		try {
			await client.query('BEGIN');
			const row = await client.query('SELECT appointment_window_id FROM enquiries WHERE id=$1 AND appointment_status=\'requested\' FOR UPDATE', [id]);
			if (!row.rowCount) { await client.query('ROLLBACK'); return fail('This visit request is no longer awaiting review.', 409); }
			if (decision === 'approve') {
				const slot = await client.query('SELECT capacity FROM appointment_windows WHERE id=$1 AND is_active AND starts_at>NOW() FOR UPDATE', [row.rows[0].appointment_window_id]);
				const reserved = slot.rowCount ? await client.query("SELECT COUNT(DISTINCT id)::int AS count FROM enquiries WHERE ((appointment_window_id=$1 AND appointment_status IN ('requested','confirmed')) OR (appointment_change_window_id=$1 AND appointment_change_kind='reschedule')) AND id<>$2", [row.rows[0].appointment_window_id, id]) : { rows: [{ count: 0 }] };
				if (!slot.rowCount || Number(reserved.rows[0].count) >= Number(slot.rows[0].capacity)) { await client.query('ROLLBACK'); return fail('That window is no longer available. Decline the request and ask the customer to choose another time.', 409); }
				await client.query("UPDATE enquiries SET appointment_status='confirmed',appointment_responded_at=NOW() WHERE id=$1", [id]);
			} else await client.query("UPDATE enquiries SET appointment_status='declined',appointment_responded_at=NOW() WHERE id=$1", [id]);
			await client.query('INSERT INTO enquiry_activity(enquiry_id,actor_id,action,details) VALUES($1,$2,$3,$4)', [id, user.id, decision === 'approve' ? 'appointment_confirmed' : 'appointment_declined', JSON.stringify({ decision })]);
			await client.query('COMMIT');
			return Response.json({ success: true }, { headers: noStore });
		} catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; } finally { client.release(); }
	}
	if (path === 'enquiries/appointment-change-response') {
		const body = await request.json().catch(() => ({}));
		const { id, decision } = body;
		if (!uuid(id) || !['approve', 'decline'].includes(decision)) return fail('Invalid appointment change decision.');
		const client = await pool.connect();
		try {
			await client.query('BEGIN');
			const row = await client.query('SELECT appointment_change_kind,appointment_change_window_id,appointment_window_id FROM enquiries WHERE id=$1 AND appointment_change_kind IS NOT NULL FOR UPDATE', [id]);
			if (!row.rowCount) { await client.query('ROLLBACK'); return fail('This change request is no longer awaiting review.', 409); }
			const change = row.rows[0] as { appointment_change_kind: string; appointment_change_window_id: string | null; appointment_window_id: string | null };
			if (decision === 'approve' && change.appointment_change_kind === 'reschedule') {
				const slot = await client.query('SELECT capacity FROM appointment_windows WHERE id=$1 AND is_active AND starts_at>NOW() FOR UPDATE', [change.appointment_change_window_id]);
				const reserved = slot.rowCount ? await client.query("SELECT COUNT(DISTINCT id)::int AS count FROM enquiries WHERE ((appointment_window_id=$1 AND appointment_status IN ('requested','confirmed')) OR (appointment_change_window_id=$1 AND appointment_change_kind='reschedule')) AND id<>$2", [change.appointment_change_window_id, id]) : { rows: [{ count: 0 }] };
				if (!slot.rowCount || Number(reserved.rows[0].count) >= Number(slot.rows[0].capacity)) { await client.query('ROLLBACK'); return fail('The requested replacement window is no longer available.', 409); }
				await client.query("UPDATE enquiries SET appointment_window_id=appointment_change_window_id,appointment_status='confirmed',appointment_responded_at=NOW(),appointment_change_kind=NULL,appointment_change_window_id=NULL,appointment_change_note=NULL,appointment_change_requested_at=NULL WHERE id=$1", [id]);
			} else if (decision === 'approve') {
				await client.query("UPDATE enquiries SET appointment_window_id=NULL,appointment_status='cancelled',appointment_responded_at=NOW(),appointment_change_kind=NULL,appointment_change_window_id=NULL,appointment_change_note=NULL,appointment_change_requested_at=NULL WHERE id=$1", [id]);
			} else await client.query('UPDATE enquiries SET appointment_change_kind=NULL,appointment_change_window_id=NULL,appointment_change_note=NULL,appointment_change_requested_at=NULL WHERE id=$1', [id]);
			await client.query('INSERT INTO enquiry_activity(enquiry_id,actor_id,action,details) VALUES($1,$2,$3,$4)', [id, user.id, decision === 'approve' ? 'appointment_change_approved' : 'appointment_change_declined', JSON.stringify({ decision, change_kind: change.appointment_change_kind })]);
			await client.query('COMMIT');
			return Response.json({ success: true }, { headers: noStore });
		} catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; } finally { client.release(); }
	}

	if (path === 'orders/update') {
		const body = await request.json().catch(() => ({}));
		const { id, status, payment_status, technician_id } = body;
		if (!uuid(id)) return fail('Invalid order id');
		if (status !== undefined && !['pending', 'confirmed', 'in_progress', 'completed', 'cancelled'].includes(status)) return fail('Invalid order status.');
		if (payment_status !== undefined && !['unpaid', 'paid'].includes(payment_status)) return fail('Invalid payment status.');
		if (technician_id !== undefined && technician_id !== null && !uuid(technician_id)) return fail('Invalid technician.');
		const client = await pool.connect();
		try {
			await client.query('BEGIN');
			const previous = await client.query('SELECT status,payment_status,technician_id FROM service_orders WHERE id=$1 FOR UPDATE', [id]);
			if (!previous.rowCount) { await client.query('ROLLBACK'); return fail('Order not found.', 404); }
			if (technician_id) {
				const tech = await client.query("SELECT id FROM admin_users WHERE id=$1 AND role='technician' AND is_active FOR SHARE", [technician_id]);
				if (!tech.rowCount) { await client.query('ROLLBACK'); return fail('Choose an active technician.', 409); }
			}
			const next = { status: status ?? previous.rows[0].status, payment_status: payment_status ?? previous.rows[0].payment_status, technician_id: technician_id === undefined ? previous.rows[0].technician_id : technician_id };
			await client.query('UPDATE service_orders SET status=$1,payment_status=$2,technician_id=$3,updated_at=NOW() WHERE id=$4', [next.status, next.payment_status, next.technician_id, id]);
			await logAdminAction(client, { actorId: user.id, action: 'update_order', details: { orderId: id, previous: previous.rows[0], next } });
			await client.query('COMMIT');
		} catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; } finally { client.release(); }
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

	return fail('Not found', 404);
}
