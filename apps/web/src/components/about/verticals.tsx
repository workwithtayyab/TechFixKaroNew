import { verticals } from '@/data/about';

export function Verticals() {
	return (
		<section className="about-section section-rail" aria-labelledby="verticals-title">
			<div className="section-label"><span>03 / CORE BUSINESS VERTICALS</span><span>WHAT WE DO</span></div>
			<h2 id="verticals-title">Our core business verticals</h2>
			<div className="verticals-grid">
				{verticals.map((vertical) => (
					<article className="vertical-card" key={vertical.number}>
						<span className="vertical-number">{vertical.number}</span>
						<h3>{vertical.title}</h3>
						<ul>
							{vertical.points.map((point) => (
								<li key={point}>{point}</li>
							))}
						</ul>
					</article>
				))}
			</div>
		</section>
	);
}
