import type { Route } from './+types/services';
import { ArrowRight } from 'lucide-react';
import { pool } from '@/lib/db.js';
import { seo } from '@/lib/seo';
import type { Service } from '@/lib/service-icons';
import { ServiceCatalog } from '@/components/home/service-discovery';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, { title: 'Browse CCTV, Computer & IT Services | TechFixKaro', description: 'Compare available CCTV, computer repair, laptop, networking, and security services in Mumbai, Navi Mumbai, and Thane.' });
}

export async function loader() {
	try {
		const result = await pool.query<Service>('SELECT * FROM services WHERE is_active = true ORDER BY ordering ASC, name ASC');
		return { services: result.rows };
	} catch { return { services: [] as Service[] }; }
}

export default function ServicesPage({ loaderData }: Route.ComponentProps) {
	return <main className="tk-page"><header className="tk-page-heading"><h1>Browse technology services</h1><p>Choose the services you need and add them to one request. Our team will review the details with you.</p><a className="tk-text-link" href="/#contact">Questions? Contact our team <ArrowRight size={17}/></a></header><section aria-label="Browse services"><ServiceCatalog services={loaderData.services}/></section></main>;
}
