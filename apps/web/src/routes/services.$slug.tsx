import type { Route } from './+types/services.$slug';
import { ArrowLeft, ArrowUpRight, CheckCircle2, MapPin, Phone } from 'lucide-react';
import { data, isRouteErrorResponse } from 'react-router';
import { pool } from '@/lib/db.js';
import { seo } from '@/lib/seo';
import { mergeSettings, type SiteSettings } from '@/lib/site-settings';
import { getServiceImage, type Service } from '@/lib/service-icons';
import { telHref } from '@/lib/contact-links';
import { ServicePurchaseAction } from '@/components/service-purchase-action';

const slugify = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function loader({ params }: Route.LoaderArgs) {
	const [serviceResult, settingsResult] = await Promise.all([
		pool.query<Service>('SELECT * FROM services WHERE is_active = true ORDER BY ordering ASC, name ASC'),
		pool.query<{ key: string; value: string }>('SELECT key, value FROM site_settings'),
	]);
	const service = serviceResult.rows.find((item) => slugify(item.name) === params.slug);
	if (!service) throw data('Service not found', { status: 404 });
	const settingsRecord = Object.fromEntries(settingsResult.rows.map(({ key, value }) => [key, value])) as Partial<SiteSettings>;
	return { service, settings: mergeSettings(settingsRecord) };
}

export function meta({ matches, location }: Route.MetaArgs) {
	const slugName = location.pathname.split('/').filter(Boolean).at(-1)?.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ') || 'Service';
	const service = (matches.find((match) => match.id === 'routes/services.$slug')?.loaderData as { service?: Service } | undefined)?.service;
	const serviceDescription = service
		? `${service.name}: ${service.description?.trim() || 'Learn about the service, starting price, and booking steps.'} Available in Mumbai and nearby areas.`
		: '';
	const description = serviceDescription.length > 160
		? `${serviceDescription.slice(0, 157).replace(/\s+\S*$/, '')}…`
		: serviceDescription;
	return seo({ matches, location }, {
		title: `${service?.name ?? slugName} in Mumbai | TechFixKaro`,
		description: service
			? description
			: `Learn about ${slugName}, service scope, pricing, and how to request a visit from TechFixKaro in Mumbai and nearby areas.`,
		jsonLd: service ? {
			'@context': 'https://schema.org',
			'@type': 'Service',
			name: service.name,
			description: service.description,
			serviceType: service.category || 'Technology service',
			provider: { '@id': 'https://techfixkaro.com/#organization' },
			areaServed: ['Mumbai', 'Navi Mumbai', 'Thane'],
		} : undefined,
	});
}

export default function ServiceDetailsPage({ loaderData }: Route.ComponentProps) {
	const { service, settings } = loaderData;
	return <main className="service-detail-page">
		<div className="service-detail-breadcrumb"><a href="/#services"><ArrowLeft size={16} /> All services</a><span>{service.category || 'Technology services'}</span></div>
		<section className="service-detail-hero">
			<div className="service-detail-hero-copy"><h1>{service.name}</h1>
				<p>{service.description}</p>
				<p className="service-detail-attribution">Provided by {settings.registeredName}</p>
				{service.price_type === 'starting' && Number(service.price_amount) > 0 ? <><p className="service-detail-price">Starting at <strong>₹{Number(service.price_amount).toLocaleString('en-IN')}</strong> · Cash payment after service</p><ServicePurchaseAction service={service}/></> : <p className="service-detail-price">{service.price_type === 'on_request' ? 'Contact us for service pricing.' : 'Pricing is not currently listed for this service.'}</p>}
				{service.price_type !== 'starting' && <a className="button primary" href={`/contact?service=${encodeURIComponent(service.name)}`}>Contact us <ArrowUpRight size={19} /></a>}
			</div><img className="service-detail-hero-image" src={getServiceImage(service)} alt={`${service.name} technician at work`} width="1400" height="933" fetchPriority="high" decoding="async"/>
		</section>
		<div className="service-detail-grid">
			<section className="service-detail-card">
				<span className="service-kicker">WHAT'S INCLUDED</span>
				<h2>Scope starts with your requirements</h2>
				<p>{service.description}</p>
				<p>The exact work and deliverables are confirmed after the team understands your equipment, site, and requested outcome.</p>
			</section>
			<section className="service-detail-card">
				<span className="service-kicker">COMMON QUESTIONS</span>
				<h2>Not sure this is the right service?</h2>
				<p>Describe the issue or goal in your request. The team can discuss whether this service fits before any work is agreed.</p>
			</section>
			<section className="service-detail-card">
				<span className="service-kicker">PRICING</span>
				<h2>Price and payment</h2>
				<p>{service.price_type === 'starting' && Number(service.price_amount) > 0 ? `This service starts at ₹${Number(service.price_amount).toLocaleString('en-IN')}. Arrange advance payment through our team for a fixed 10% discount on the listed starting amount; cash payment after completion has no discount. This website does not collect advance payments. Any extra work or parts will be discussed with you and need your approval before proceeding.` : 'Contact our team to confirm availability and pricing before scheduling this service. Advance payment arranged through our team receives a fixed 10% discount on the confirmed service amount; cash after service has no discount.'}</p>
			</section>
			<section className="service-detail-card">
				<span className="service-kicker">HOW IT WORKS</span>
				<h2>From enquiry to agreed work</h2>
				<ol className="service-process-list">
					<li><strong>Send a request</strong><span>Share the service, a short description, and how you prefer to be contacted.</span></li>
					<li><strong>Discuss the requirements</strong><span>The team reviews your request and clarifies what is needed.</span></li>
					<li><strong>Confirm your visit</strong><span>The team will contact you to confirm availability and visit timing.</span></li>
					<li><strong>Choose a payment option</strong><span>Arrange advance payment with our team for a confirmed 10% discount, or pay cash after the agreed work is complete with no discount. Any additional work requires your approval first.</span></li>
				</ol>
			</section>
			<section className="service-detail-card service-detail-coverage">
				<span className="service-kicker"><MapPin size={14} /> SERVICE LOCATIONS</span>
				<h2>Coverage</h2>
				<p>{settings.serviceCoverage}</p>
				<p>Share your location in the request so the team can confirm availability for your specific work.</p>
			</section>
		</div>
		<section className="service-detail-cta">
			<div><span className="service-kicker">READY TO GET STARTED?</span><h2>Book this service.</h2><p>Choose your service address and visit preference at checkout.</p></div>
			<div className="service-detail-cta-actions">{service.price_type === 'starting' && Number(service.price_amount) > 0 ? <ServicePurchaseAction service={service}/> : <a className="button primary" href={`/contact?service=${encodeURIComponent(service.name)}`}>Contact us <ArrowUpRight size={19} /></a>}<a href={telHref(settings.contactPhone)}><Phone size={17} /> Call {settings.contactPhone}</a></div>
		</section>
		<div className="service-detail-trust"><CheckCircle2 size={18} /><span>Your service is handled by {settings.registeredName}. Any extra work or parts are discussed with you for approval before they are added.</span></div>
		<a className="mobile-request-cta" href="/cart">View cart <ArrowUpRight size={19} /></a>
	</main>;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
	const notFound = isRouteErrorResponse(error) && error.status === 404;
	return <main className="service-detail-page"><section className="service-detail-hero"><h1>{notFound ? 'Service not found' : 'We could not load this service'}</h1><p>{notFound ? 'This service may no longer be available. Browse the current service list to find another option.' : 'Please try again, or contact the team directly.'}</p><a className="button primary" href="/#services">Browse services <ArrowUpRight size={19} /></a></section></main>;
}
