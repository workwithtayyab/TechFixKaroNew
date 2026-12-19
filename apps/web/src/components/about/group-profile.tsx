import { ArrowUpRight } from 'lucide-react';
import { groupCompanies } from '@/data/about';

export function GroupProfile() {
	return (
		<section className="about-section about-group" aria-labelledby="group-title">
			<div className="section-label"><span>06 / CORPORATE GROUP PROFILE</span><span>ONE GROUP, END-TO-END</span></div>
			<div className="group-intro">
				<h2 id="group-title">Tecelix Solutions Pvt. Ltd.</h2>
				<p className="group-subtitle">Parent company of VtechBazaar.com &amp; TechFixKaro</p>
				<p>
					Tecelix Solutions Pvt. Ltd. is based in Mumbai and operates VtechBazaar.com and TechFixKaro.
					VtechBazaar sells electronics and technology products. TechFixKaro provides installation,
					maintenance, and IT support in Mumbai and for projects across India.
				</p>
			</div>
			<div className="group-companies">
				{groupCompanies.map((company) => (
					<article className="group-company" key={company.name}>
						<span className="group-role">{company.role}</span>
						<h3>{company.name}</h3>
						<p className="group-tagline">{company.tagline}</p>
						<p>{company.description}</p>
						<strong className="group-offerings-label">Key offerings:</strong>
						<ul>
							{company.offerings.map((offering) => (
								<li key={offering}>{offering}</li>
							))}
						</ul>
						<a className="group-link" href={company.website} target="_blank" rel="noopener noreferrer">
							Visit {company.name} <ArrowUpRight size={16} />
						</a>
					</article>
				))}
			</div>
			<div className="group-advantage">
				<span className="service-kicker">GROUP ADVANTAGE</span>
				<h3>Products and on-site support</h3>
				<p>
					Customers can find products at VtechBazaar.com and contact TechFixKaro about installation
					and maintenance.
				</p>
			</div>
		</section>
	);
}
