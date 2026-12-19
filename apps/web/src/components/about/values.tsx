import { coreValues } from '@/data/about';

export function Values() {
	return (
		<section className="about-section about-values" aria-labelledby="values-title">
			<div className="section-label"><span>04 / CORE VALUES</span><span>WHAT WE STAND FOR</span></div>
			<h2 id="values-title">Principles behind every engagement</h2>
			<div className="values-grid">
				{coreValues.map((value) => (
					<article className="value-card" key={value.title}>
						<h3>{value.title}</h3>
						<p>{value.description}</p>
					</article>
				))}
			</div>
		</section>
	);
}
