import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.dirname(fileURLToPath(import.meta.url));
function encryptionKey() {
  const configured = process.env.EMPLOYEE_DATA_KEY;
  if (configured) {
    if (!/^[0-9a-f]{64}$/i.test(configured)) throw new Error('EMPLOYEE_DATA_KEY must be 64 hexadecimal characters.');
    return Buffer.from(configured, 'hex');
  }
  if (process.env.NODE_ENV === 'production') throw new Error('EMPLOYEE_DATA_KEY is required in production.');
  const keyPath = path.join(appDir, '.employee-key');
  if (!fs.existsSync(keyPath)) {
    try { fs.writeFileSync(keyPath, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' }); }
    catch (error) { if (error?.code !== 'EEXIST') throw error; }
  }
  const value = fs.readFileSync(keyPath, 'utf8').trim();
  if (!/^[0-9a-f]{64}$/i.test(value)) throw new Error('Invalid apps/web/.employee-key file.');
  return Buffer.from(value, 'hex');
}
const lookupKey = () => createHash('sha256').update(encryptionKey()).update('employee-lookup-v1').digest();

export function encryptEmployeeValue(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}.${cipher.getAuthTag().toString('hex')}.${encrypted.toString('hex')}`;
}
export function decryptEmployeeValue(value) {
  if (!value) return '';
  const [iv, tag, encrypted] = value.split('.');
  if (!iv || !tag || !encrypted) throw new Error('Invalid encrypted employee value.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'hex'));
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'hex')), decipher.final()]).toString('utf8');
}
export function employeeLookupHash(value) {
  return createHmac('sha256', lookupKey()).update(value).digest('hex');
}
