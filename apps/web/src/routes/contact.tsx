import type { Route } from './+types/contact';
import { pool } from '@/lib/db.js';
import { seo } from '@/lib/seo';
import { Contact } from '@/components/home/contact';
import { mergeSettings, type SiteSettings } from '@/lib/site-settings';
import type { Service } from '@/lib/service-icons';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, { title: 'Contact TechFixKaro | Request a Service', description: 'Contact TechFixKaro about computer repair, CCTV, networking and technology support in Mumbai and nearby areas.' });
}

export async function loader() {
	const [servicesResult, settingsResult] = await Promise.allSettled([
		pool.query<Service>('SELECT * FROM services WHERE is_active = true ORDER BY ordering ASC, name ASC'),
		pool.query<{ key: string; value: string }>('SELECT key, value FROM site_settings'),
	]);
	let settings = mergeSettings(null);
	if (settingsResult.status === 'fulfilled') settings = mergeSettings(Object.fromEntries(settingsResult.value.rows.map(({ key, value }) => [key, value])) as Partial<SiteSettings>);
	return { services: servicesResult.status === 'fulfilled' ? servicesResult.value.rows : [], settings };
}

export default function ContactPage({ loaderData }: Route.ComponentProps) {
	return <main className="tk-contact-page"><header className="tk-contact-heading"><h1>Contact Us</h1><p>Have a question about a service? Send us a message and our support team will get back to you.</p></header><Contact variant="contact-page" services={loaderData.services} settings={loaderData.settings}/></main>;
}
