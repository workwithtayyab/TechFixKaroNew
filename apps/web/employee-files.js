import { del, get, put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDirectory = path.dirname(fileURLToPath(import.meta.url));
export const employeeFilesDirectory = path.resolve(
	process.env.EMPLOYEE_FILES_DIR || path.join(appDirectory, '.employee-files'),
);

const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };
const mimeTypes = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' };
const storageNamePattern = /^[0-9a-f-]{36}\.(jpg|png|pdf)$/i;
const isVercelBlobEnabled = () => Boolean(
	process.env.VERCEL || process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN,
);
const blobPath = (storageName) => `employee-files/${storageName}`;

function assertStorageName(storageName) {
	if (typeof storageName !== 'string' || !storageNamePattern.test(storageName)) {
		throw new Error('Invalid storage name.');
	}
}

export function allowedEmployeeFileType(mimeType) {
	return Object.hasOwn(extensions, mimeType);
}

export function employeeFileStorageName(mimeType) {
	const extension = extensions[mimeType];
	if (!extension) throw new Error('Unsupported employee file type.');
	return `${randomUUID()}.${extension}`;
}

export async function saveEmployeeFile(storageName, bytes) {
	assertStorageName(storageName);
	const extension = storageName.slice(storageName.lastIndexOf('.') + 1).toLowerCase();

	if (isVercelBlobEnabled()) {
		await put(blobPath(storageName), bytes, {
			access: 'private',
			allowOverwrite: false,
			contentType: mimeTypes[extension],
		});
		return;
	}

	await mkdir(employeeFilesDirectory, { recursive: true, mode: 0o700 });
	await writeFile(path.join(employeeFilesDirectory, storageName), bytes, { flag: 'wx', mode: 0o600 });
}

export async function loadEmployeeFile(storageName) {
	assertStorageName(storageName);

	if (isVercelBlobEnabled()) {
		const result = await get(blobPath(storageName), { access: 'private' });
		if (!result || result.statusCode !== 200 || !result.stream) {
			throw new Error('Employee file not found in private storage.');
		}
		return Buffer.from(await new Response(result.stream).arrayBuffer());
	}

	return readFile(path.join(employeeFilesDirectory, storageName));
}

export async function deleteEmployeeFile(storageName) {
	assertStorageName(storageName);

	if (isVercelBlobEnabled()) {
		await del(blobPath(storageName));
		return;
	}

	await unlink(path.join(employeeFilesDirectory, storageName));
}

export function employeeFileMimeType(storageName) {
	assertStorageName(storageName);
	return mimeTypes[storageName.slice(storageName.lastIndexOf('.') + 1).toLowerCase()];
}
