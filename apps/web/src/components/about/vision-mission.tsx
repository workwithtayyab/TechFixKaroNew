import type { SiteSettings } from '@/lib/site-settings';

export function VisionMission({ settings }: { settings: SiteSettings }) {
	return (
		<section className="about-section about-vm" aria-labelledby="vm-title">
			<div className="section-label"><span>02 / VISION &amp; MISSION</span><span>WHAT DRIVES US</span></div>
			<h2 id="vm-title" className="sr-only">Vision and Mission</h2>
			<div className="vm-grid">
				<article className="vm-card">
					<span className="vm-tag">Vision</span>
					<p>{settings.visionText}</p>
				</article>
				<article className="vm-card">
					<span className="vm-tag">Mission</span>
					<p>{settings.missionText}</p>
				</article>
			</div>
		</section>
	);
}
