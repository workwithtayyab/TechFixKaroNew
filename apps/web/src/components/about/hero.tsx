import type { SiteSettings } from '@/lib/site-settings';

export function AboutHero({ settings }: { settings: SiteSettings }) {
	const lines = (settings.aboutHeroHeadline || '').replace(/\\n/g, '\n').split(/\r?\n/);
	return (
		<section className="about-hero" id="about">
			<div className="about-hero-copy">
				<h1>{lines.map((line, i) => (
					<span key={i}>
						{i === 1 ? <span>{line}</span> : line}
						{i < lines.length - 1 ? <br /> : null}
					</span>
				))}</h1>
				<p>{settings.aboutHeroIntro}</p>
			</div>
		</section>
	);
}
