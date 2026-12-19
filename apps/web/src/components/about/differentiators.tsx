import { differentiators, clientele } from '@/data/about';

export function Differentiators() {
	return (
		<section className="about-section section-rail" aria-labelledby="diff-title">
			<div className="section-label"><span>05 / WHY TECELIX</span><span>WHAT SETS US APART</span></div>
			<div className="diff-layout">
				<div>
					<h2 id="diff-title">Key differentiators</h2>
					<div className="diff-grid">
						{differentiators.map((item) => (
							<article className="diff-card" key={item.title}>
								<h3>{item.title}</h3>
								<p>{item.description}</p>
							</article>
						))}
					</div>
				</div>
				<aside className="clientele-panel" aria-labelledby="clientele-title">
					<h3 id="clientele-title">Who we serve</h3>
					<ul className="clientele-list">
						{clientele.map((item) => (
							<li key={item}>{item}</li>
						))}
					</ul>
				</aside>
			</div>
		</section>
	);
}
