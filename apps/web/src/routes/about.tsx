import type { Route } from './+types/about';
import { seo } from '@/lib/seo';
import { pool } from '@/lib/db.js';
import { mergeSettings, type SiteSettings } from '@/lib/site-settings';
import { AboutHero } from '@/components/about/hero';
import { Overview } from '@/components/about/overview';
import { VisionMission } from '@/components/about/vision-mission';
import { Verticals } from '@/components/about/verticals';
import { Values } from '@/components/about/values';
import { Differentiators } from '@/components/about/differentiators';
import { GroupProfile } from '@/components/about/group-profile';
import { CorporateDetails } from '@/components/about/corporate-details';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, {
		title: 'About Us | Tecelix Solutions & TechFixKaro',
		description: 'Company profile of Tecelix Solutions Pvt. Ltd., parent company of VtechBazaar.com and TechFixKaro. Security systems, IT services, and project support from Mumbai.',
	});
}

export async function loader({ request }: Route.LoaderArgs) {
	let settings = mergeSettings(null);
	try {
		const result = await pool.query('SELECT * FROM site_settings');
		const settingsRecord: Record<string, string> = {};
		result.rows.forEach(r => settingsRecord[r.key] = r.value);
		settings = mergeSettings(settingsRecord);
	} catch {
		// keep defaults
	}
	// Public profile copy follows the current TechFixKaro website. Do not write
	// these presentation defaults into the shared database used by TechFixKaro1.
	settings = {
		...settings,
		aboutHeroHeadline: 'Security systems.\nIT support.\nOne local team.',
		aboutHeroIntro: 'Tecelix Solutions Pvt. Ltd. provides technology and security services. It is the parent company of VtechBazaar.com and TechFixKaro.',
		aboutOverview: 'Based in Mumbai, Tecelix Solutions Pvt. Ltd. provides technology and security services for residential, commercial, and industrial clients.\n\nThe company handles surveillance, IT infrastructure, security products, installation, and ongoing support in Mumbai and on projects across India.',
		visionText: 'Provide technology and security services from Mumbai and support projects across India.',
		missionText: 'Install and support surveillance, IT infrastructure, and security products. Explain the work and cost before a project begins.',
	};
	return { settings };
}

export default function AboutPage({ loaderData }: Route.ComponentProps) {
	const { settings } = loaderData;
	return (
		<main className="about-page">
			<AboutHero settings={settings} />
			<Overview settings={settings} />
			<VisionMission settings={settings} />
			<Verticals />
			<Values />
			<Differentiators />
			<GroupProfile />
			<CorporateDetails settings={settings} />
		</main>
	);
}
