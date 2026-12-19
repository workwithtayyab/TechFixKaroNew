import type { LoaderFunctionArgs } from 'react-router';
import { pool } from '@/lib/db.js';
import { loadHeroFile, heroFileMimeType } from '../../hero-files.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Streams the stored hero image bytes for one active hero image, with the
 * correct content type. This is the only way an image reaches the browser —
 * the DB row's `storage_key` is used server-side, so the storage location and
 * any Blob credentials stay entirely on the server.
 *
 * Active-only: a deactivated or missing image is 404 so it can no longer be
 * requested (rotation is driven by the active list endpoint).
 */
export async function loader({ params }: LoaderFunctionArgs) {
	const id = params.id ?? '';
	if (!uuidPattern.test(id)) {
		return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
	}

	const result = await pool.query<{ storage_key: string; is_active: boolean; display_order: number }>(
		'SELECT storage_key, is_active FROM hero_images WHERE id = $1',
		[id],
	);
	const row = result.rows[0];
	if (!row || !row.is_active) {
		return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
	}

	try {
		const bytes = await loadHeroFile(row.storage_key);
		const contentType = heroFileMimeType(row.storage_key) || 'application/octet-stream';
		// Public and cacheable: the URL contains an opaque id and the bytes only
		// change when an admin replaces/deletes the image.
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
		// storage hiccup). 404 so the client's onError fallback engages.
		return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
	}
}
