// One-shot: apply migration 026 (additive schema only) to the DB in apps/web/.env.
// Prints no secrets.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Pool } = require('pg');

const env = Object.fromEntries(
	readFileSync('apps/web/.env', 'utf8')
		.split('\n')
		.map((line) => line.match(/^([A-Z_0-9]+)=(.*)$/))
		.filter(Boolean)
		.map(([_, k, v]) => [k, v.replace(/^["']|["']$/g, '')]),
);
const sql = readFileSync('apps/web/db/migrations/026_admin_management.sql', 'utf8');
const pool = new Pool({ connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
try {
	await pool.query(sql);
	const check = await pool.query(
		`SELECT
			(SELECT COUNT(*) FROM information_schema.columns WHERE table_name='admin_users' AND column_name='session_generation') AS gen,
			(SELECT COUNT(*) FROM information_schema.columns WHERE table_name='sessions' AND column_name='generation') AS sess,
			(SELECT COUNT(*) FROM information_schema.tables WHERE table_name='admin_audit_log') AS audit`,
	);
	console.log('columns+table:', check.rows[0]);
} finally {
	await pool.end();
}
process.exit(0);
