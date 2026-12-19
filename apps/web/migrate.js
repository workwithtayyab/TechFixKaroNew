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

		for (const file of files) {
			const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
			await client.query(sql);
			console.log(`Applied migration: ${file}`);
		}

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
