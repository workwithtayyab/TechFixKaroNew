import { pool } from './db.js';

export const db = {
  query: (text: string, params?: any[]) => pool.query(text, params),
};
