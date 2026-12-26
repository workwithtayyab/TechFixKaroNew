#!/usr/bin/env node
import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { encryptEmployeeValue, employeeLookupHash } from './employee-crypto.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function migrate() {
	if (!process.env.DATABASE_URL) {
		console.error('DATABASE_URL is not set');
		process.exit(1);
	}

	const pool = new Pool({
		connectionString: process.env.DATABASE_URL,
		ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : false,
	});

	const client = await pool.connect();
	try {
		const migrationsDir = path.join(__dirname, 'db/migrations');
		const files = fs.readdirSync(migrationsDir)
			.filter(f => f.endsWith('.sql'))
			.sort();
		// Serialize migration runners and record each successful migration in its transaction.
		await client.query('SELECT pg_advisory_lock(735184028)');
		try {
			const ledger = await client.query("SELECT to_regclass('public.schema_migrations') AS name,to_regclass('public.admin_users') AS existing");
			const baselineArg = process.argv.find(arg => arg.startsWith('--baseline-through='))?.slice('--baseline-through='.length);
			if (!ledger.rows[0].name && ledger.rows[0].existing && !baselineArg) {
				throw new Error('Existing database has no migration ledger. Verify the applied migrations, then supply --baseline-through=<last-applied-filename>.');
			}
			if (baselineArg && (!files.includes(baselineArg) || ledger.rows[0].name || !ledger.rows[0].existing)) {
				throw new Error('Baseline requires an existing database without a migration ledger and a valid migration filename.');
			}
			await client.query('BEGIN');
			try {
				await client.query('CREATE TABLE IF NOT EXISTS schema_migrations(filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
				if (baselineArg) {
					for (const file of files.slice(0, files.indexOf(baselineArg) + 1)) await client.query('INSERT INTO schema_migrations(filename) VALUES($1)', [file]);
					console.log(`Recorded existing migrations through ${baselineArg}`);
				}
				await client.query('COMMIT');
			} catch (error) { await client.query('ROLLBACK'); throw error; }
			const applied = new Set((await client.query('SELECT filename FROM schema_migrations')).rows.map(row => row.filename));
			for (const file of files) {
				if (applied.has(file)) continue;
				await client.query('BEGIN');
				try {
					await client.query(fs.readFileSync(path.join(migrationsDir, file), 'utf-8'));
					await client.query('INSERT INTO schema_migrations(filename) VALUES($1)', [file]);
					await client.query('COMMIT');
					console.log(`Applied migration: ${file}`);
				} catch (error) { await client.query('ROLLBACK'); throw error; }
			}
		} finally { await client.query('SELECT pg_advisory_unlock(735184028)'); }

		// Move legacy employee PII into authenticated ciphertext before clearing plaintext.
		await client.query('BEGIN');
		try {
			const legacy = await client.query(`SELECT id, aadhaar_number, pan_card_number, address, aadhaar_ciphertext, pan_ciphertext, address_ciphertext, aadhaar_lookup_hash, pan_lookup_hash FROM employees
				WHERE (aadhaar_ciphertext IS NULL AND aadhaar_number IS NOT NULL)
				   OR (pan_ciphertext IS NULL AND pan_card_number IS NOT NULL)
				   OR (address_ciphertext IS NULL AND address IS NOT NULL)
				FOR UPDATE`);
			for (const row of legacy.rows) {
				const aadhaar = row.aadhaar_number || '';
				const pan = row.pan_card_number || '';
				const address = row.address || '';
				await client.query(`UPDATE employees SET aadhaar_ciphertext=COALESCE($1,aadhaar_ciphertext), pan_ciphertext=COALESCE($2,pan_ciphertext), address_ciphertext=COALESCE($3,address_ciphertext),
					aadhaar_lookup_hash=COALESCE($4,aadhaar_lookup_hash), pan_lookup_hash=COALESCE($5,pan_lookup_hash), aadhaar_number=NULL, pan_card_number=NULL, address=NULL WHERE id=$6`,
					[aadhaar ? encryptEmployeeValue(aadhaar) : null, pan ? encryptEmployeeValue(pan) : null,
						address ? encryptEmployeeValue(address) : null, aadhaar ? employeeLookupHash(aadhaar) : null,
						pan ? employeeLookupHash(pan) : null, row.id]);
			}
			await client.query('COMMIT');
		} catch (error) {
			await client.query('ROLLBACK');
			throw error;
		}

		console.log('All migrations applied successfully.');
	} catch (err) {
		console.error('Migration failed:', err);
		process.exit(1);
	} finally {
		client.release();
		await pool.end();
	}
}

migrate();
