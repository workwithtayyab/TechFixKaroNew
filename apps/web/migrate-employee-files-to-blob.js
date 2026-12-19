#!/usr/bin/env node
import { put } from '@vercel/blob';
import { Pool } from 'pg';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { employeeFilesDirectory, employeeFileMimeType } from './employee-files.js';

if (!process.env.DATABASE_URL) {
	console.error('DATABASE_URL is not set');
	process.exit(1);
}

if (!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN) {
	console.error('Connect a Blob store and provide BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN.');
	process.exit(1);
}

const pool = new Pool({
	connectionString: process.env.DATABASE_URL,
	ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : false,
});

try {
	const { rows } = await pool.query('SELECT DISTINCT storage_name FROM employee_documents ORDER BY storage_name');
	let migrated = 0;
	for (const { storage_name: storageName } of rows) {
		if (!/^[0-9a-f-]{36}\.(jpg|png|pdf)$/i.test(storageName)) {
			throw new Error('An employee document has an invalid storage name; migration stopped.');
		}
		const bytes = await readFile(path.join(employeeFilesDirectory, storageName));
		await put(`employee-files/${storageName}`, bytes, {
			access: 'private',
			allowOverwrite: true,
			contentType: employeeFileMimeType(storageName),
		});
		migrated += 1;
	}
	console.log(`Uploaded ${migrated} employee document(s) to private Blob storage.`);
} catch (error) {
	console.error('Employee file migration failed:', error instanceof Error ? error.message : 'Unknown error');
	process.exitCode = 1;
} finally {
	await pool.end();
}
