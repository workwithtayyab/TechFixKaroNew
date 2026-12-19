import technician01 from '@/assets/hero-technicians/technician-01.webp?url';
import technician02 from '@/assets/hero-technicians/technician-02.webp?url';
import technician03 from '@/assets/hero-technicians/technician-03.webp?url';
import technician04 from '@/assets/hero-technicians/technician-04.webp?url';
import technician05 from '@/assets/hero-technicians/technician-05.webp?url';
import technician06 from '@/assets/hero-technicians/technician-06.webp?url';
import technician07 from '@/assets/hero-technicians/technician-07.webp?url';
import technician08 from '@/assets/hero-technicians/technician-08.webp?url';
import technician09 from '@/assets/hero-technicians/technician-09.webp?url';
import technician10 from '@/assets/hero-technicians/technician-10.webp?url';

/**
 * A single hero image. The homepage's active images come from the database
 * (`image_url` is the public `/api/hero-images/:id` path). These local assets
 * are the fallback set, shown only when the backend has no active images or the
 * request fails — they are never removed from the build.
 */
export type HeroImage = {
	id: string;
	title?: string;
	altText: string;
	src: string;
	fallback?: boolean;
};

/** Fallback set used when the admin-managed rotation is empty or unavailable. */
export const FALLBACK_HERO_IMAGES: readonly HeroImage[] = [
	{ id: 'fallback-01', altText: 'Technician working on a computer', src: technician01, fallback: true },
	{ id: 'fallback-02', altText: 'Technician working on a computer', src: technician02, fallback: true },
	{ id: 'fallback-03', altText: 'Technician working on a computer', src: technician03, fallback: true },
	{ id: 'fallback-04', altText: 'Technician working on a computer', src: technician04, fallback: true },
	{ id: 'fallback-05', altText: 'Technician working on a computer', src: technician05, fallback: true },
	{ id: 'fallback-06', altText: 'Technician working on a computer', src: technician06, fallback: true },
	{ id: 'fallback-07', altText: 'Technician working on a computer', src: technician07, fallback: true },
	{ id: 'fallback-08', altText: 'Technician working on a computer', src: technician08, fallback: true },
	{ id: 'fallback-09', altText: 'Technician working on a computer', src: technician09, fallback: true },
	{ id: 'fallback-10', altText: 'Technician working on a computer', src: technician10, fallback: true },
];

const STORAGE_KEY = 'techfixkaro-hero-technician';

/**
 * Pick a hero image for this visit.
 *
 * - Random on every page load / new visit.
 * - Remembers the last shown image id in localStorage so the next visit avoids
 *   an immediate repeat. Falls back to a purely random choice when the
 *   previous id is unknown, no longer in the list, or localStorage is
 *   unavailable.
 */
export function pickHeroImage(images: readonly HeroImage[], prevId?: string | null): number {
	const count = images.length;
	if (count === 0) return 0;
	if (count === 1) return 0;

	const prevIndex =
		typeof prevId === 'string' && prevId
			? images.findIndex((image) => image.id === prevId)
			: -1;

	if (prevIndex === -1) {
		return Math.floor(Math.random() * count);
	}

	// Avoid the same image as the previous visit.
	if (count === 2) return (prevIndex + 1) % 2;

	const pool: number[] = [];
	for (let i = 0; i < count; i += 1) {
		if (i !== prevIndex) pool.push(i);
	}
	return pool[Math.floor(Math.random() * pool.length)];
}

/** Read the previously shown image id, tolerating a missing/corrupt value. */
export function readHeroImageId(): string | null {
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		return raw ? raw : null;
	} catch {
		return null;
	}
}

/** Persist the chosen image id for the next visit; safe when storage is unavailable. */
export function saveHeroImageId(id: string | null): void {
	try {
		if (id) window.localStorage.setItem(STORAGE_KEY, id);
	} catch {
		// localStorage may be blocked (private mode / storage disabled); the
		// rotation still works, it just can't remember across visits.
	}
}
