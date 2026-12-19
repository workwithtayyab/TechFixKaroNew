import { del, get, put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Storage for the homepage hero technician images. Mirrors `employee-files.js`:
 * Vercel Blob (private) when a blob store is configured, otherwise a local
 * directory so development works without the platform. The DB stores only the
 * storage key; bytes are streamed to the client by the server, never via a
 * signed or direct URL, so no storage credential ever reaches the browser.
 */
const appDirectory = path.dirname(fileURLToPath(import.meta.url));
export const heroFilesDirectory = path.resolve(
	process.env.HERO_FILES_DIR || path.join(appDirectory, '.hero-files'),
);

const HERO_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const HERO_ALLOWED_TYPES = {
	'jpg': 'image/jpeg',
	'jpeg': 'image/jpeg',
	'png': 'image/png',
	'webp': 'image/webp',
};
const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const mimeTypes = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
// A generated storage key: a uuid plus an allowed image extension. The uuid is
// created here and returned to the caller to persist, so the key is stable and
// safe to validate on later reads/deletes.
const storageNamePattern = /^[0-9a-f-]{36}\.(jpg|png|webp)$/i;
const isVercelBlobEnabled = () => Boolean(
	process.env.VERCEL || process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN,
);
const blobPath = (storageName) => `hero-images/${storageName}`;

function assertStorageName(storageName) {
	if (typeof storageName !== 'string' || !storageNamePattern.test(storageName)) {
		throw new Error('Invalid storage name.');
	}
}

export function allowedHeroImageType(mimeType) {
	return Object.hasOwn(extensions, mimeType);
}

export function heroImageExtension(mimeType) {
	const extension = extensions[mimeType];
	if (!extension) throw new Error('Unsupported hero image type.');
	return extension;
}

export function heroImageStorageName(mimeType) {
	return `${randomUUID()}.${heroImageExtension(mimeType)}`;
}

export function heroImageMaxBytes() {
	return HERO_MAX_BYTES;
}

export async function saveHeroFile(storageName, bytes) {
	assertStorageName(storageName);
	if (!Buffer.isBuffer(bytes) && !bytes instanceof Uint8Array) throw new Error('Invalid image bytes.');
	if (bytes.byteLength === 0 || bytes.byteLength > HERO_MAX_BYTES) throw new Error('Image file is empty or exceeds the 5 MB limit.');

	if (isVercelBlobEnabled()) {
		const extension = storageName.slice(storageName.lastIndexOf('.') + 1).toLowerCase();
		await put(blobPath(storageName), Buffer.from(bytes), {
			access: 'private',
			allowOverwrite: false,
			contentType: mimeTypes[extension],
		});
		return;
	}

	await mkdir(heroFilesDirectory, { recursive: true, mode: 0o700 });
	await writeFile(path.join(heroFilesDirectory, storageName), Buffer.from(bytes), { flag: 'wx', mode: 0o600 });
}

export async function loadHeroFile(storageName) {
	assertStorageName(storageName);

	if (isVercelBlobEnabled()) {
		const result = await get(blobPath(storageName), { access: 'private' });
		if (!result || result.statusCode !== 200 || !result.stream) {
			throw new Error('Hero image not found in storage.');
		}
		return Buffer.from(await new Response(result.stream).arrayBuffer());
	}

	return readFile(path.join(heroFilesDirectory, storageName));
}

export async function deleteHeroFile(storageName) {
	assertStorageName(storageName);

	if (isVercelBlobEnabled()) {
		await del(blobPath(storageName));
		return;
	}

	await unlink(path.join(heroFilesDirectory, storageName));
}

export function heroFileMimeType(storageName) {
	assertStorageName(storageName);
	return mimeTypes[storageName.slice(storageName.lastIndexOf('.') + 1).toLowerCase()];
}
