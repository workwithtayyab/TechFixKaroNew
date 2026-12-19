#!/usr/bin/env node
import { Pool } from 'pg';
import argon2 from 'argon2';

async function createAdmin() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : false,
  });

  const email = 'workwithtayyab1@gmail.com';
  const password = 'Tiger';

  if (!email || !password) {
    console.error('Admin email and password are required.');
    process.exitCode = 1;
    await pool.end();
    return;
  }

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