import { useEffect, useMemo, useState } from 'react';
import { MapPin, ArrowUpRight, Building2, BriefcaseBusiness } from 'lucide-react';
import { getServiceImage, type Service } from '@/lib/service-icons';
import type { SiteSettings } from '@/lib/site-settings';
import type { HeroImage } from '@/lib/hero-technicians';
import { addServiceToCart, readServiceCart } from '@/lib/service-cart';
import { HeroOpsPanel } from '@/components/home/hero-ops-panel';
import DepotOrderButton from '@/components/ui/depot-order-button';

const serviceSlug = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function ServiceCatalog({ services, limit }: { services: Service[]; limit?: number }) {
	const [query, setQuery] = useState('');
	const [category, setCategory] = useState('All services');
	const [cartNames, setCartNames] = useState<string[]>([]);
	const categories = useMemo(() => ['All services', ...new Set(services.map((service) => service.category || 'Other'))], [services]);
	const filtered = useMemo(() => services.filter((service) =>
		(category === 'All services' || (service.category || 'Other') === category)
		&& `${service.name} ${service.description} ${service.category}`.toLowerCase().includes(query.trim().toLowerCase())), [services, category, query]);
	const visible = limit && category === 'All services' && !query ? filtered.slice(0, limit) : filtered;
	useEffect(() => {
		const sync = () => setCartNames(readServiceCart().map((item) => item.name));
		sync(); window.addEventListener('techfixkaro-cart-change', sync);
		return () => window.removeEventListener('techfixkaro-cart-change', sync);
	}, []);
	useEffect(() => {
		const requestedCategory = new URLSearchParams(window.location.search).get('category');
		if (requestedCategory && categories.includes(requestedCategory)) setCategory(requestedCategory);
	}, [categories]);
	return <>
		<div className="tk-catalog-tools">
			<div className="tk-category-list" aria-label="Filter services by category">{categories.map((item) => <button type="button" key={item} aria-pressed={category === item} className={category === item ? 'is-active' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
			<label className="tk-search"><span className="sr-only">Search services</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search services"/></label>
		</div>
		{visible.length ? <div className="tk-service-grid">{visible.map((service, index) => {
			const inCart = cartNames.includes(service.name);
			const purchasable = service.price_type === 'starting' && Number(service.price_amount) > 0;
			return <article className="tk-service-card" key={service.id}>
				<img className="tk-service-card-image" src={getServiceImage(service)} alt={`${service.name} technician at work`} width="1400" height="933" loading="lazy" decoding="async"/>
				<div className="tk-service-card-top"><span className="tk-service-index">{String(index + 1).padStart(2, '0')}</span><span className="tk-service-category">{service.category || 'Technology services'}</span></div>
				<h3>{service.name}</h3><p className="tk-service-description">{service.description}</p>
				<div className="tk-service-price"><strong>{purchasable ? `Starting at ₹${Number(service.price_amount).toLocaleString('en-IN')}` : service.price_type === 'on_request' ? 'Contact for pricing' : 'Pricing not listed'}</strong><small>{purchasable ? 'Pay cash after the service is completed.' : 'Contact our team to discuss availability and pricing.'}</small></div>
				<div className="tk-service-actions"><a href={`/services/${serviceSlug(service.name)}`}>View service details</a>{purchasable ? <DepotOrderButton className="tk-order-button" label={inCart ? 'Added' : 'Add to cart'} doneLabel="Added to cart" doneMessage={`${service.name} has been added to your cart.`} onOrder={() => { addServiceToCart(service); setCartNames(readServiceCart().map((item) => item.name)); }} /> : <a className="tk-order-button tk-price-contact" href={`/contact?service=${encodeURIComponent(service.name)}`}>Contact us</a>}</div>
			</article>;
		})}</div> : <div className="tk-empty"><h3>No matching services</h3><p>Try another search or clear the category filter to see what we offer.</p><button type="button" onClick={() => { setQuery(''); setCategory('All services'); }}>Show all services</button></div>}
		{limit && filtered.length > limit && category === 'All services' && !query && <div className="tk-catalog-more"><span>Showing {limit} of {services.length} services</span><a className="tk-button tk-button-quiet" href="/services">View all services</a></div>}
	</>;
}

export function ServiceDiscovery({ services, settings, heroImages = [] }: { services: Service[]; settings: SiteSettings; heroImages?: HeroImage[] }) {
	const [city, setCity] = useState(settings.locationCity);
	useEffect(() => { const saved = window.localStorage.getItem('techfixkaro-location'); if (saved && saved !== 'Near me') setCity(saved); }, [settings.locationCity]);
	const serviceCategories = [...new Set(services.map((service) => service.category?.trim()).filter((category): category is string => Boolean(category)))].slice(0, 8);
	return <div className="tk-home">
		<section className="tk-hero" id="home" aria-labelledby="tk-hero-title">
			<div className="tk-hero-copy">
				<h1 id="tk-hero-title" aria-label="IT and security services for home and business.">
					<span aria-hidden="true">
						<span className="tk-hero-w">IT</span>{' '}
						<span className="tk-hero-w" style={{ animationDelay: '60ms' }}>and</span>{' '}
						<span className="tk-hero-w tk-hero-w--lime" style={{ animationDelay: '120ms' }}>security</span>{' '}
						<span className="tk-hero-w" style={{ animationDelay: '180ms' }}>services</span>
						<br />
						<span className="tk-hero-w" style={{ animationDelay: '240ms' }}>for</span>{' '}
						<span className="tk-hero-w" style={{ animationDelay: '300ms' }}>home</span>{' '}
						<span className="tk-hero-w" style={{ animationDelay: '360ms' }}>and</span>{' '}
						<span className="tk-hero-w" style={{ animationDelay: '420ms' }}>business.</span>
					</span>
				</h1>
				<p className="tk-hero-lead">From CCTV installation to laptop repair, choose the service you need and send one request to our team.</p>
				<div className="tk-hero-actions"><a className="tk-button tk-button-lime" href="#services">Browse services</a><a className="tk-button tk-button-ghost" href="/lead">Request a callback</a></div>
				<div className="tk-hero-meta"><span>{city} and nearby areas</span><span>Service team: {settings.registeredName}</span></div>
			</div>
			<HeroOpsPanel services={services} city={city} heroImages={heroImages} />
		</section>
		{serviceCategories.length > 0 && <section className="tk-category-feature" aria-labelledby="tk-category-feature-title">
			<div className="tk-category-feature-main">
				<header><h2 id="tk-category-feature-title">Choose a service to get started</h2><p>Browse our technology services and find the right support for your home or business.</p></header>
				<div className="tk-category-feature-grid">{serviceCategories.map((category) => {
					const categoryService = services.find((service) => service.category?.trim() === category);
					return <a className="tk-category-feature-card" href={`/services?category=${encodeURIComponent(category)}`} key={category}>
					<div className="tk-category-feature-art">{categoryService && <img src={getServiceImage(categoryService)} alt={`${category} service`} width="1400" height="933" loading="lazy" decoding="async"/>}</div>
					<h3>{category}</h3>
					</a>;
				})}</div>
				<a className="tk-category-feature-all" href="/services">View all services <span aria-hidden="true">→</span></a>
			</div>
			<aside className="tk-category-feature-aside">
				<img src="/images/service-it-support.jpg" alt="Technician helping a customer with a desktop computer" width="1400" height="933" loading="lazy" decoding="async"/>
				<div className="tk-category-feature-note"><h3>Service support, with clear next steps.</h3><ul><li>Choose the work you need</li><li>See starting prices before checkout</li><li>Pay cash after service is completed</li></ul></div>
			</aside>
		</section>}
		<section className="tk-services" id="services" aria-labelledby="tk-services-title"><div className="tk-section-heading"><div><h2 id="tk-services-title">Browse available services</h2><p>Select the services you need and send one request to our team.</p></div><a href="/services" className="tk-text-link">View all services</a></div><ServiceCatalog services={services} limit={6}/></section>
		<section className="tk-coverage" aria-labelledby="tk-coverage-title">
			<div className="tk-coverage-heading"><span className="tk-eyebrow"><MapPin size={14}/> SERVICE COVERAGE</span><h2 id="tk-coverage-title">Local support, with project reach across India.</h2><p>Doorstep technology and security services in the Mumbai region, with support for larger projects across India.</p></div>
			<div className="tk-coverage-areas"><div className="tk-coverage-area"><span><MapPin size={18}/></span><div><strong>Mumbai region</strong><p>Mumbai · Navi Mumbai · Thane</p></div></div><div className="tk-coverage-area"><span><Building2 size={18}/></span><div><strong>Homes &amp; businesses</strong><p>Residential, office, and commercial sites</p></div></div><div className="tk-coverage-area"><span><BriefcaseBusiness size={18}/></span><div><strong>Pan-India projects</strong><p>Planned technology and security deployments</p></div></div><a className="tk-coverage-link" href="/contact">Ask about your location <ArrowUpRight size={16}/></a></div>
		</section>
		<section className="tk-process" aria-labelledby="tk-process-title"><div className="tk-process-intro"><h2 id="tk-process-title">Order a service in three steps</h2><p>Choose a service, select a visit preference, and pay cash after the work is complete.</p><a className="tk-text-link" href="/lead">Request a callback</a></div><ol>{[['01','Choose a service','Browse priced services and add the ones you need.'],['02','Place your order','Sign in and share the service address and visit preference.'],['03','Pay after service','Pay the displayed starting amount in cash when work is complete.']].map(([number,title,copy])=><li key={number}><span>{number}</span><div><h3>{title}</h3><p>{copy}</p></div></li>)}</ol></section>
		<section className="tk-dark-cta"><div><h2>Need help choosing?</h2><p>Send your contact details and our team can help identify the right service.</p></div><a className="tk-button tk-button-lime" href="/lead">Request a callback</a></section>
	</div>;
}
