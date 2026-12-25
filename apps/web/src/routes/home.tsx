import type { Route } from './+types/home';
import { seo } from '@/lib/seo';
import { pool } from '@/lib/db.js';
import { ServiceDiscovery } from '@/components/home/service-discovery';
import { Contact } from '@/components/home/contact';
import { DEFAULT_SETTINGS, type SiteSettings, mergeSettings } from '@/lib/site-settings';
import type { Service } from '@/lib/service-icons';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, {
		title: 'CCTV, Computer & IT Services in Mumbai | TechFixKaro',
		description: 'Explore CCTV installation, computer repair, laptop servicing, and networking from TechFixKaro in Mumbai, Navi Mumbai, and Thane.',
		image: '/images/hero-technician.jpg',
		jsonLd: {
			'@context': 'https://schema.org',
			'@type': 'Organization',
			'@id': 'https://techfixkaro.com/#organization',
			name: 'TechFixKaro',
			alternateName: 'Tecelix Solutions Pvt. Ltd.',
			url: 'https://techfixkaro.com/',
			logo: 'https://techfixkaro.com/favicon.png',
			telephone: '+91 7208077595',
			email: 'info@techfixkaro.com',
			sameAs: ['https://vtechbazaar.com/'],
			address: {
				'@type': 'PostalAddress',
				streetAddress: 'Shop No. 793, Samrat Ashok Nagar, M.C. Chagla Marg, Chakala Road, Vile Parle East',
			addressLocality: 'Mumbai',
			addressRegion: 'Maharashtra',
			postalCode: '400099',
			addressCountry: 'IN',
			},
			areaServed: [
				{ '@type': 'City', name: 'Mumbai' },
				{ '@type': 'City', name: 'Navi Mumbai' },
				{ '@type': 'City', name: 'Thane' },
				{ '@type': 'Country', name: 'India', description: 'Project support' },
			],
		},
	});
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
