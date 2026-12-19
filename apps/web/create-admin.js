#!/usr/bin/env node
import { Pool } from 'pg';
import argon2 from 'argon2';
import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';

async function askHidden(question) {
	if (!input.isTTY || typeof input.setRawMode !== 'function') {
		const rl = readline.createInterface({ input, output });
		try {
			return await rl.question(question);
		} finally {
			rl.close();
		}
	}

	output.write(question);
	return new Promise((resolve, reject) => {
		let value = '';
		const cleanup = () => {
			input.off('data', onData);
			input.setRawMode(false);
			output.write('\n');
		};
		const onData = (chunk) => {
			for (const character of chunk.toString('utf8')) {
				if (character === '\u0003') {
					cleanup();
					reject(new Error('Password prompt cancelled'));
					return;
				}
				if (character === '\r' || character === '\n') {
					cleanup();
					resolve(value);
					return;
				}
				if (character === '\u007f' || character === '\b') {
					value = Array.from(value).slice(0, -1).join('');
					continue;
				}
				if (character >= ' ') value += character;
			}
		};
		input.setRawMode(true);
		input.resume();
		input.on('data', onData);
	});
}

async function createAdmin() {
	if (!process.env.DATABASE_URL) {
		console.error('DATABASE_URL is not set');
		process.exit(1);
	}

	const pool = new Pool({
		connectionString: process.env.DATABASE_URL,
		ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : false,
	});

	const rl = readline.createInterface({ input, output });
	const email = (await rl.question('Admin email: ')).trim().toLowerCase();
	rl.close();
	const password = await askHidden('Admin password: ');
	if (!email || !password) {
		console.error('Admin email and password are required.');
		process.exitCode = 1;
		await pool.end();
		return;
	}

	// OWASP-recommended Argon2id floor: 19 MiB, 2 iterations, 1 lane.
	// (Existing hashes keep verifying — parameters are embedded in each stored
	// hash — so this only governs new admins.)
	const hash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });

	try {
		await pool.query(
			'INSERT INTO admin_users (email, password_hash, role) VALUES ($1, $2, $3)',
			[email, hash, 'admin']
		);
		console.log('Admin user created successfully.');
	} catch (err) {
		console.error('Failed to create admin:', err);
		process.exit(1);
	} finally {
		await pool.end();
	}
}

createAdmin();
