import type { Route } from './+types/why-choose-us';
import { seo } from '@/lib/seo';

const reasons = [
	{
		title: 'Support across key technology needs',
		description: 'Get help with CCTV and security systems, computer repairs, networking, and maintenance.',
	},
	{
		title: 'Service in Mumbai and nearby areas',
		description: 'TechFixKaro serves Mumbai, Navi Mumbai, and Thane, with support for projects across India.',
	},
	{
		title: 'Help from planning through maintenance',
		description: 'Discuss your requirements, arrange installation, and ask about ongoing maintenance for your system.',
	},
	{
		title: 'Choose how we contact you',
		description: 'When you send a service request, tell us your preferred contact method and time.',
	},
];

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, {
		title: 'Why Choose TechFixKaro for IT and Security Services',
		description: 'Learn how TechFixKaro handles CCTV, computer repair, networking, and maintenance requests across Mumbai, Navi Mumbai, and Thane.',
	});
}

export default function WhyChooseUsPage() {
	return (
		<main className="why-page">
			<section className="why-intro" aria-labelledby="why-title">
				<p className="why-location">Mumbai, Maharashtra</p>
				<h1 id="why-title">Why choose TechFixKaro?</h1>
				<p className="why-lead">
					We help homes and businesses with security systems, computers, and network services. Here is what you can expect when you contact our team.
				</p>
				<a className="why-cta" href="/#contact">Tell us what you need <span aria-hidden="true">→</span></a>
			</section>

			<section className="why-reasons" aria-labelledby="why-reasons-title">
				<h2 id="why-reasons-title">Service that fits the work</h2>
				<div className="why-reasons-grid">
					{reasons.map((reason) => (
						<article className="why-reason" key={reason.title}>
							<h3>{reason.title}</h3>
							<p>{reason.description}</p>
						</article>
					))}
				</div>
			</section>

			<section className="why-process" aria-labelledby="why-process-title">
				<h2 id="why-process-title">How to get started</h2>
				<ol>
					<li><span>01</span><div><h3>Choose a service</h3><p>Browse the services and select the one that matches your request.</p></div></li>
					<li><span>02</span><div><h3>Share the details</h3><p>Tell us what needs attention and how you would like us to contact you.</p></div></li>
					<li><span>03</span><div><h3>Our team follows up</h3><p>We review your request and contact you using the details you provide.</p></div></li>
				</ol>
			</section>

			<section className="why-contact" aria-labelledby="why-contact-title">
				<div><h2 id="why-contact-title">Have a service in mind?</h2><p>Send us a request and include a few details about the work.</p></div>
				<a className="why-cta" href="/#contact">Request a service <span aria-hidden="true">→</span></a>
			</section>
		</main>
	);
}
