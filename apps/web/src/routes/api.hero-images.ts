import type { LoaderFunctionArgs } from 'react-router';
import { pool } from '@/lib/db.js';

type HeroImageRow = {
	id: string;
	title: string;
	alt_text: string;
	image_url: string;
	display_order: number;
};

/**
 * Public, cacheable list of the ACTIVE hero technician images, in the
 * admin-defined display order. The homepage reads this to drive the hero
 * rotation. Images are served by bytes through `/api/hero-images/:id`
 * (never as storage URLs), so no storage credential is exposed here.
 *
 * `api/hero-images` matches before the `api/*` catch-all, so this loader wins.
 */
export async function loader(_: LoaderFunctionArgs) {
	const result = await pool.query<HeroImageRow>(
		`SELECT id, title, alt_text, image_url, display_order
		 FROM hero_images
		 WHERE is_active
		 ORDER BY display_order ASC, created_at ASC`,
	);

	// The platform edge caches public GET /api/* by URL for all visitors, so we
	// advertise a short, explicit lifetime. The list changes only when an admin
	// edits hero images, which is rare; a bounded revalidation keeps that
	// bounded-stale while staying cache-friendly.
	const headers = {
		'Content-Type': 'application/json',
		'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
		'X-Content-Type-Options': 'nosniff',
	};

	return new Response(JSON.stringify({ images: result.rows }), { headers });
}
