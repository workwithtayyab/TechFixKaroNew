import type { SiteSettings } from '@/lib/site-settings';

export function Overview({ settings }: { settings: SiteSettings }) {
	const paragraphs = (settings.aboutOverview || '').split('\n\n').filter(Boolean);
	return (
		<section className="about-section section-rail" aria-labelledby="overview-title">
			<div className="section-label"><span>01 / COMPANY OVERVIEW</span><span>WHO WE ARE</span></div>
			<div className="about-overview">
			<h2 id="overview-title">Bridging advanced technology and everyday security needs.</h2>
				{paragraphs.map((p, i) => <p key={i}>{p}</p>)}
			</div>
		</section>
	);
}
