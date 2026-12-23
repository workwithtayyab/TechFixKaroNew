import { del, get, put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Storage for per-service images uploaded from the admin panel. Mirrors
 * `hero-files.js`: Vercel Blob (private) when a blob store is configured,
 * otherwise a local directory so development works without the platform.
 * The DB stores only the storage key; bytes are streamed to the client by the
 * server, never via a signed or direct URL, so no storage credential ever
 * reaches the browser.
 */
// Resolve the service files directory for local development fallback.
// Use SERVICE_FILES_DIR env var if set, otherwise default to apps/web/.service-images.
const serviceFilesEnvDir = process.env.SERVICE_FILES_DIR;
let serviceFilesDirectory;

if (serviceFilesEnvDir) {
	serviceFilesDirectory = path.resolve(serviceFilesEnvDir);
} else {
	const cwd = process.cwd();
	const defaultDir = cwd.endsWith('apps/web')
		? path.join(cwd, '.service-images')
		: path.join(cwd, 'apps/web/.service-images');
	serviceFilesDirectory = defaultDir;
}
export const serviceFilesDirectoryResolved = path.resolve(serviceFilesDirectory);

const SERVICE_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const mimeTypes = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
// A generated storage key: a uuid plus an allowed image extension. The uuid is
// created here and returned to the caller to persist, so the key is stable and
// safe to validate on later reads/deletes.
const storageNamePattern = /^[0-9a-f-]{36}\.(jpg|png|webp)$/i;

/**
 * Check whether to use Vercel Blob storage.
 *
 * On Vercel (`VERCEL` env var) the @vercel/blob SDK auto-authenticates to the
 * project's Blob store, so any deployment on Vercel uses Blob. Local
 * development (no VERCEL var) falls back to the .service-images directory
 * unless explicit BLOB_STORE_ID / BLOB_READ_WRITE_TOKEN credentials are provided.
 */
const isVercelBlobEnabled = () => Boolean(
	process.env.VERCEL
	|| process.env.BLOB_STORE_ID
	|| process.env.BLOB_READ_WRITE_TOKEN
	|| process.env.TECHFIXKARO_BLOB_READ_WRITE_TOKEN01_STORE_ID
	|| process.env.TECHFIXKARO_BLOB_READ_WRITE_TOKEN01_READ_WRITE_TOKEN,
);

/**
 * Explicit credentials for the @vercel/blob SDK, in priority order.
 *
 * Vercel auto-provisions a Blob store on first import and exports it under the
 * project-prefixed names. Those are present on both Preview and Production and
 * track the live store, so they take priority. Passing these explicitly avoids
 * silently resolving to a mismatched store via OIDC pairing.
 */
const blobCredSets = () => {
	const sets = [
		{
			storeId: process.env.TECHFIXKARO_BLOB_READ_WRITE_TOKEN01_STORE_ID,
			token: process.env.TECHFIXKARO_BLOB_READ_WRITE_TOKEN01_READ_WRITE_TOKEN,
		},
		{
			storeId: process.env.BLOB_STORE_ID,
			token: process.env.BLOB_READ_WRITE_TOKEN,
		},
	];
	const seen = new Set();
	return sets.filter((set) => {
		if (!set.storeId && !set.token) return false;
		const key = `${set.storeId ?? ''}|${set.token ?? ''}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
};
// Writes and deletes target the primary (auto-provisioned) store only.
const primaryCreds = () => blobCredSets()[0] ?? {};
const blobOpts = (extra = {}, creds) => {
	const { storeId, token } = creds ?? primaryCreds();
	const options = { ...extra };
	if (token) options.token = token;
	if (storeId) options.storeId = storeId;
	return options;
};
const blobPath = (storageName) => `service-images/${storageName}`;

function assertStorageName(storageName) {
	if (typeof storageName !== 'string' || !storageNamePattern.test(storageName)) {
		throw new Error('Invalid storage name.');
	}
}

export function allowedServiceImageType(mimeType) {
	return Object.hasOwn(extensions, mimeType);
}

export function serviceImageExtension(mimeType) {
	const extension = extensions[mimeType];
	if (!extension) throw new Error('Unsupported service image type.');
	return extension;
}

export function serviceImageStorageName(mimeType) {
	return `${randomUUID()}.${serviceImageExtension(mimeType)}`;
}

export function serviceImageMaxBytes() {
	return SERVICE_MAX_BYTES;
}

export async function saveServiceFile(storageName, bytes) {
	assertStorageName(storageName);
	if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) throw new Error('Invalid image bytes.');
	if (bytes.byteLength === 0 || bytes.byteLength > SERVICE_MAX_BYTES) throw new Error('Image file is empty or exceeds the 10 MB limit.');

	if (isVercelBlobEnabled()) {
		const extension = storageName.slice(storageName.lastIndexOf('.') + 1).toLowerCase();
		try {
			await put(blobPath(storageName), Buffer.from(bytes), blobOpts({
				access: 'private',
				allowOverwrite: false,
				contentType: mimeTypes[extension],
			}));
			return;
		} catch (error) {
			console.error('[service-images] blob put failed', {
				storageName,
				storeId: Boolean(primaryCreds().storeId),
				tokenSet: Boolean(primaryCreds().token),
				message: error instanceof Error ? error.message : String(error),
				status: error.status || error.statusCode || null,
			});
			throw error;
		}
	}

	await mkdir(serviceFilesDirectory, { recursive: true, mode: 0o700 });
	await writeFile(path.join(serviceFilesDirectory, storageName), Buffer.from(bytes), { flag: 'wx', mode: 0o600 });
}

export async function loadServiceFile(storageName) {
	assertStorageName(storageName);

	if (isVercelBlobEnabled()) {
		// Try each configured store: newer images live in the primary
		// (auto-provisioned) store, but records created by older deployments
		// may hold bytes in the manually-configured store.
		let lastError;
		for (const creds of blobCredSets()) {
			try {
				const result = await get(blobPath(storageName), blobOpts({ access: 'private' }, creds));
				if (!result || result.statusCode !== 200 || !result.stream) {
					lastError = new Error(`Service image not found in storage (statusCode ${result?.statusCode}).`);
					continue;
				}
				return Buffer.from(await new Response(result.stream).arrayBuffer());
			} catch (error) {
				lastError = error;
			}
		}
		console.error('[service-images] blob get failed in all configured stores', {
			storageName,
			stores: blobCredSets().length,
			message: lastError instanceof Error ? lastError.message : String(lastError),
		});
		throw lastError;
	}

	return readFile(path.join(serviceFilesDirectoryResolved, storageName));
}

export async function deleteServiceFile(storageName) {
	assertStorageName(storageName);

	if (isVercelBlobEnabled()) {
		// Best effort across every store an image could have been written to.
		const errors = [];
		for (const creds of blobCredSets()) {
			try {
				await del(blobPath(storageName), blobOpts({}, creds));
			} catch (error) {
				errors.push(error instanceof Error ? error.message : String(error));
			}
		}
		if (errors.length === blobCredSets().length) {
			console.error('[service-images] blob delete failed in all configured stores', {
				storageName,
				message: errors.join('; '),
			});
		}
		return;
	}

	await unlink(path.join(serviceFilesDirectoryResolved, storageName));
}

export function serviceFileMimeType(storageName) {
	assertStorageName(storageName);
	return mimeTypes[storageName.slice(storageName.lastIndexOf('.') + 1).toLowerCase()];
}
