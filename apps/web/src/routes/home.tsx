import type { Route } from './+types/home';
import { seo } from '@/lib/seo';
import { pool } from '@/lib/db.js';
import { ServiceDiscovery } from '@/components/home/service-discovery';
import { Contact } from '@/components/home/contact';
import { DEFAULT_SETTINGS, type SiteSettings, mergeSettings } from '@/lib/site-settings';
import type { Service } from '@/lib/service-icons';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, { title: 'TechFixKaro | Technology Services', description: 'Find CCTV installation and computer and laptop servicing with TechFixKaro, part of Tecelix Solutions.' });
}

export async function loader({ request }: Route.LoaderArgs) {
	const [servicesResult, settingsResult, heroResult] = await Promise.allSettled([
		pool.query('SELECT * FROM services WHERE is_active = true ORDER BY ordering ASC, name ASC'),
		pool.query('SELECT * FROM site_settings'),
		pool.query('SELECT id, title, alt_text, image_url FROM hero_images WHERE is_active ORDER BY display_order ASC, created_at ASC'),
	]);

	const services: Service[] = servicesResult.status === 'fulfilled' ? servicesResult.value.rows : [];
	let settings = mergeSettings(null);
	if (settingsResult.status === 'fulfilled') {
		const settingsRecord: Record<string, string> = {};
		settingsResult.value.rows.forEach(r => settingsRecord[r.key] = r.value);
		settings = mergeSettings(settingsRecord);
	}

	// The homepage hero rotation. Missing/failed table (e.g. migration not yet
	// applied) leaves this empty and the page falls back to the local images.
	const heroImages: { id: string; title: string; altText: string; src: string }[] =
		heroResult.status === 'fulfilled'
			? heroResult.value.rows.map((row: { id: string; title: string; alt_text: string; image_url: string }) => ({
				id: row.id,
				title: row.title,
				altText: row.alt_text,
				src: row.image_url || `/api/hero-images/${row.id}`,
			}))
			: [];

	return { services, settings, heroImages };
}

export default function HomePage({ loaderData }: Route.ComponentProps) {
	return <main><ServiceDiscovery services={loaderData.services} settings={loaderData.settings} heroImages={loaderData.heroImages} /><Contact services={loaderData.services} settings={loaderData.settings} /></main>;
}
