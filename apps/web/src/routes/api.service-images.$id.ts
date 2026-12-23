import type { LoaderFunctionArgs } from 'react-router';
import { pool } from '@/lib/db.js';
import { loadServiceFile, serviceFileMimeType } from '../../service-images.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Streams the stored image bytes for one active service's custom image, with
 * the correct content type. This is the only way an image reaches the browser
 * — the DB row's `image_storage_key` is used server-side, so the storage
 * location and any Blob credentials stay entirely on the server.
 *
 * A service with no custom image (or an inactive one) is 404, so the client
 * falls back to the default category photo.
 */
export async function loader({ params }: LoaderFunctionArgs) {
	const id = params.id ?? '';
	if (!uuidPattern.test(id)) {
		return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
	}

	const result = await pool.query<{ image_storage_key: string | null; is_active: boolean }>(
		'SELECT image_storage_key, is_active FROM services WHERE id = $1',
		[id],
	);
	const row = result.rows[0];
	if (!row || !row.is_active || !row.image_storage_key) {
		return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
	}

	try {
		const bytes = await loadServiceFile(row.image_storage_key);
		const contentType = serviceFileMimeType(row.image_storage_key) || 'application/octet-stream';
		// Public and cacheable: the URL contains an opaque id and the bytes only
		// change when an admin replaces/removes the image.
		return new Response(bytes, {
			headers: {
				'Content-Type': contentType,
				'Content-Length': String(bytes.byteLength),
				'Cache-Control': 'public, max-age=3600',
				'X-Content-Type-Options': 'nosniff',
				'Cross-Origin-Resource-Policy': 'same-origin',
			},
		});
	} catch {
		// The record exists but the file is gone (failed upload cleanup, or a
		// storage hiccup). 404 so the client's default photo engages.
		return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
	}
}
