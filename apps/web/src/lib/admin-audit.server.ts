import type { Pool } from 'pg';
import { pool } from './db.js';

/**
 * A connection or pool that can run parameterised queries — enough surface to
 * append an audit row inside a caller's transaction.
 */
export type Queryable = {
	query(text: string, values?: unknown[]): Promise<{ rows: unknown[]; rowCount: number | null }>;
};

/**
 * Append-only audit trail for sensitive administrator actions (activation,
 * deactivation, forced password reset, global session revocation).
 *
 * Never record passwords, hashes, session cookies, MFA secrets or reset tokens
 * in `details` — only identifiers, the action, and a short outcome note.
 *
 * Rows are insert-only: no admin API exposes an update or delete for this
 * table, so ordinary admin UI actions cannot tamper with the trail.
 */
export async function logAdminAction(
	client: Queryable,
	{
		actorId,
		targetAdminId,
		action,
		details,
	}: {
		actorId: string;
		targetAdminId?: string | null;
		action: string;
		details?: Record<string, unknown>;
	},
) {
	await client.query(
		'INSERT INTO admin_audit_log(actor_id, target_admin_id, action, details) VALUES ($1, $2, $3, $4)',
		[actorId, targetAdminId ?? null, action, JSON.stringify(details ?? {})],
	);
}

export async function listAdminAudit(client: Pool = pool, limit = 50) {
	const result = await client.query(
		`SELECT a.action, a.details, a.created_at,
			ua.email AS actor_email, ta.email AS target_email
		 FROM admin_audit_log a
		 LEFT JOIN admin_users ua ON ua.id = a.actor_id
		 LEFT JOIN admin_users ta ON ta.id = a.target_admin_id
		 ORDER BY a.created_at DESC LIMIT $1`,
		[limit],
	);
	return result.rows;
}
