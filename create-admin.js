#!/usr/bin/env node
import { pool } from './apps/web/src/lib/db.js';
import argon2 from 'argon2';
import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';

async function createAdmin() {
  const rl = readline.createInterface({ input, output });
  const email = await rl.question('Admin email: ');
  const password = await rl.question('Admin password: ');
  rl.close();

  const hash = await argon2.hash(password);

  try {
    await pool.query(
      'INSERT INTO admin_users (email, password_hash, role) VALUES ($1, $2, $3)',
      [email.toLowerCase(), hash, 'admin']
    );
    console.log('Admin user created successfully.');
  } catch (err) {
    console.error('Failed to create admin:', err);
  } finally {
    await pool.end();
  }
}

createAdmin();
