import { redirect } from 'react-router';
import type { Route } from './+types/admin.services';
import { seo } from '@/lib/seo';
import { requireAuth } from '@/lib/require-auth';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, { title: 'Manage Services · Admin · TechFixKaro', description: 'Admin panel for managing TechFixKaro service listings.', noindex: true });
}

export function clientLoader() {
	requireAuth();
	throw redirect('/admin');
}
clientLoader.hydrate = true as const;

export function HydrateFallback() {
	return null;
}
