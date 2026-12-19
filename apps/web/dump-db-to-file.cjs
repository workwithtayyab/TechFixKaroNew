#!/usr/bin/env node
// Full logical dump of the TechFixKaro production database for backup.
// Usage: node dump-db-to-file.cjs <outFile>
// Emits COPY text-format rows per table (tab-separated, \N for NULL),
// plus table schemas are recreated by migrations.

const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const outFile = process.argv[2];
if (!outFile) {
	console.error('Usage: node dump-db-to-file.cjs <outFile>');
	process.exit(1);
}

function loadEnv() {
	const env = {};
	for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
		const m = line.match(/^([A-Z_]+)=(.*)$/);
		if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
	}
	return env;
}

function ser(value, type) {
	if (value === null || value === undefined) return '\\N';
	switch (type) {
		case 'json':
		case 'jsonb':
			return JSON.stringify(value);
		case 'text[]':
		case '_text':
			return '{' + (Array.isArray(value) ? value.map((v) => JSON.stringify(v === null ? null : String(v))) : []).join(',') + '}';
		case 'timestamptz':
		case 'timestamp':
			return value instanceof Date ? value.toISOString() : String(value);
		case 'bool':
		case 'boolean':
			return value ? 'true' : 'false';
		default:
			break;
	}
	return String(value)
		.replace(/\\/g, '\\\\')
		.replace(/\t/g, '\\t')
		.replace(/\n/g, '\\n')
		.replace(/\r/g, '\\r');
}

(async () => {
	const env = loadEnv();
	if (!env.DATABASE_URL) {
		console.error('DATABASE_URL not found in .env');
		process.exit(1);
	}
	const pool = new Pool({ connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
	const f = fs.createWriteStream(outFile);
	const host = (env.DATABASE_URL.match(/@([^\/]+)/) || [])[1] || 'unknown';

	f.write(`-- TechFixKaro production database (Neon) full logical dump\n`);
	f.write(`-- Created: ${new Date().toISOString()} from host ${host}\n`);
	f.write(`-- COPY text format, tab-delimited, \\N = NULL.\n\n`);

	const tables = await pool.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`);
	const totalRows = [];
	for (const t of tables.rows) {
		const name = t.tablename;
		const cols = await pool.query(
			`SELECT column_name, udt_name FROM information_schema.columns
			 WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
			[
				name,
			],
		);
		const colNames = cols.rows.map((c) => c.column_name);
		const colTypes = cols.rows.map((c) => c.udt_name);
		const list = colNames.map((c) => `"${c}"`).join(', ');

		const data = await pool.query(`SELECT * FROM "${name}"`);
		f.write(`-- ===== table ${name} (${data.rowCount} rows) =====\n`);
		f.write(`COPY "${name}" (${list}) FROM STDIN;\n`);
		for (const row of data.rows) {
			const out = colNames.map((_, i) => ser(row[colNames[i]], colTypes[i]));
			f.write(out.join('\t') + '\n');
		}
		if (data.rowCount > 0) f.write('\\.\n\n');
		else f.write('\\.\n-- (empty)\n\n');
		totalRows.push({ name, n: data.rowCount });
	}

	f.end();
	await pool.end();
	const sum = totalRows.reduce((a, r) => a + r.n, 0);
	console.log('Tables:', totalRows.map((r) => `${r.name}=${r.n}`).join(', '));
	console.log('Total rows dumped:', sum);
	console.log('DB dump written to', path.resolve(outFile));
})().catch((e) => {
	console.error('DUMP FAILED:', e.stack);
	process.exit(1);
});
