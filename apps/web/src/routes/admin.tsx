import { redirect } from 'react-router';
import type { Route } from './+types/admin';
import { seo } from '@/lib/seo';
import { requireAuth } from '@/lib/require-auth';
import { AdminPanel } from '@/components/admin/admin-panel';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, { title: 'Admin Panel · TechFixKaro', description: 'Manage TechFixKaro services, enquiries and site content.', noindex: true });
}

export async function clientLoader() {
	const user = await requireAuth();
	return { user };
}
clientLoader.hydrate = true as const;

export function HydrateFallback() {
	return <div className="admin-loading">Loading admin panel…</div>;
}

export default function AdminPage({ loaderData }: Route.ComponentProps) {
	return <AdminPanel user={loaderData.user} />;
}
