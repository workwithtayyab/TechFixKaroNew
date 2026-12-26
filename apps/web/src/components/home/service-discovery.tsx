import { useEffect, useMemo, useState } from 'react';
import { MapPin, ArrowUpRight, Building2, BriefcaseBusiness, Search, ChevronRight, ShieldCheck } from 'lucide-react';
import { getServiceIcon, getServiceImage, type Service } from '@/lib/service-icons';
import type { SiteSettings } from '@/lib/site-settings';
import type { HeroImage } from '@/lib/hero-technicians';
import { addServiceToCart, readServiceCart } from '@/lib/service-cart';
import { HeroPhoto } from '@/components/home/hero-ops-panel';
import { FALLBACK_HERO_IMAGES } from '@/lib/hero-technicians';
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
	useEffect(() => { setQuery(new URLSearchParams(window.location.search).get('q') ?? ''); }, []);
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
				<div className="tk-service-price"><strong>{purchasable ? `Starting at ₹${Number(service.price_amount).toLocaleString('en-IN')}` : service.price_type === 'on_request' ? 'Contact for pricing' : 'Pricing not listed'}</strong><small>{purchasable ? 'Fixed 10% discount with advance payment arranged through our team; cash after service has no discount.' : 'Contact our team to discuss availability and pricing.'}</small></div>
				<div className="tk-service-actions"><a href={`/services/${serviceSlug(service.name)}`}>View service details</a>{purchasable ? <DepotOrderButton className="tk-order-button" label={inCart ? 'Added' : 'Add to cart'} doneLabel="Added to cart" doneMessage={`${service.name} has been added to your cart.`} onOrder={() => { addServiceToCart(service); setCartNames(readServiceCart().map((item) => item.name)); }} /> : <a className="tk-order-button tk-price-contact" href={`/contact?service=${encodeURIComponent(service.name)}`}>Contact us</a>}</div>
			</article>;
		})}</div> : <div className="tk-empty"><h3>No matching services</h3><p>Try another search or clear the category filter to see what we offer.</p><button type="button" onClick={() => { setQuery(''); setCategory('All services'); }}>Show all services</button></div>}
		{limit && filtered.length > limit && category === 'All services' && !query && <div className="tk-catalog-more"><span>Showing {limit} of {services.length} services</span><a className="tk-button tk-button-quiet" href="/services">View all services</a></div>}
	</>;
}

export function ServiceDiscovery({ services, settings, heroImages = [] }: { services: Service[]; settings: SiteSettings; heroImages?: HeroImage[] }) {
	const [city, setCity] = useState(settings.locationCity);
	useEffect(() => {
		const syncCity = (value?: string) => {
			const saved = value ?? window.localStorage.getItem('techfixkaro-location');
			if (saved && saved !== 'Near me') setCity(saved);
		};
		const onLocationChange = (event: Event) => syncCity((event as CustomEvent<{ location?: string }>).detail?.location);
		syncCity();
		window.addEventListener('techfixkaro-location-change', onLocationChange);
		return () => window.removeEventListener('techfixkaro-location-change', onLocationChange);
	}, [settings.locationCity]);
	const serviceCategories = [...new Set(services.map((service) => service.category?.trim()).filter((category): category is string => Boolean(category)))].slice(0, 8);
	const quickServices = useMemo(() => {
		const preferred = [/cctv|security|camera/, /laptop|notebook|macbook/, /computer|desktop|pc/, /network|wi.?fi|router/];
		const chosen = preferred.map((pattern) => services.find((service) => pattern.test(`${service.name} ${service.category} ${service.icon}`)));
		return [...new Set([...chosen.filter((service): service is Service => Boolean(service)), ...services])].slice(0, 4);
	}, [services]);
	const minPrice = services.filter((service) => service.price_type === 'starting' && Number(service.price_amount) > 0).reduce<number | null>((lowest, service) => {
		const amount = Number(service.price_amount);
		return lowest === null || amount < lowest ? amount : lowest;
	}, null);
	const images = heroImages.length ? heroImages : FALLBACK_HERO_IMAGES;
	return <div className="tk-home">
		<section className="tk-hero tk-redesign-hero" id="home" aria-labelledby="tk-hero-title">
			<div className="tk-redesign-hero-inner">
				<div className="tk-redesign-copy">
					<div className="tk-redesign-live"><i aria-hidden="true"/> <span className="tk-redesign-live-desktop">LIVE · {city.toUpperCase()} DOORSTEP &amp; PAN-INDIA PROJECTS</span><span className="tk-redesign-live-mobile">LIVE · {city.toUpperCase()} DOORSTEP</span></div>
					<h1 id="tk-hero-title">IT and <span>security</span> services for home and business.</h1>
					<p className="tk-redesign-lead tk-redesign-lead-desktop">From CCTV installation to laptop repair, pick the service you need and book a verified Tecelix technician to your doorstep.</p>
					<p className="tk-redesign-lead tk-redesign-lead-mobile">Book a verified Tecelix technician for CCTV, laptop, or network repair. Save a fixed 10% with advance payment arranged through our team; cash after service has no discount.</p>
					<form className="tk-redesign-search" action="/services" method="get">
						<label className="tk-redesign-search-input"><span className="sr-only">Find a service</span><Search size={19} aria-hidden="true"/><input type="search" name="q" placeholder="Search CCTV setup, laptop repair, Wi-Fi..."/></label>
						<div className="tk-redesign-search-actions"><button type="submit">Browse services</button><a href="/lead">Callback</a></div>
						<div className="tk-redesign-search-foot"><span>Need urgent help? <a href="/lead">Request 15-min callback</a></span><span>Matching {city} doorstep services</span></div>
					</form>
					<div className="tk-redesign-quick-head"><span><span className="tk-redesign-quick-desktop">POPULAR SERVICES · STARTING PRICES</span><span className="tk-redesign-quick-mobile">CORE SERVICES</span></span><a href="/services"><span className="tk-redesign-quick-desktop">View all {services.length} services</span><span className="tk-redesign-quick-mobile">All {services.length}</span> <ArrowUpRight size={14}/></a></div>
					<div className="tk-redesign-quick-grid">{quickServices.map((service) => {
						const Icon = getServiceIcon(service.icon);
						const price = service.price_type === 'starting' && Number(service.price_amount) > 0 ? `From ₹${Number(service.price_amount).toLocaleString('en-IN')}` : 'Contact for pricing';
						const context = `${service.name} ${service.category} ${service.icon}`.toLowerCase();
						const descriptor = /cctv|security|camera/.test(context) ? 'Home & Office' : /laptop|notebook|macbook/.test(context) ? 'Same-day fix' : /computer|desktop|pc/.test(context) ? 'Diagnostics' : /network|wi.?fi|router/.test(context) ? 'Office setup' : service.category ?? 'Technology support';
						return <a href={`/services/${serviceSlug(service.name)}`} className="tk-redesign-quick-card" key={service.id}><Icon size={21} aria-hidden="true"/><span><strong>{service.name}</strong><small>{price}<span className="tk-redesign-service-descriptor"> · {descriptor}</span></small></span><ChevronRight size={17} aria-hidden="true"/></a>;
					})}</div>
				</div>
				<div className="tk-redesign-proof">
					<div className="tk-redesign-photo"><HeroPhoto images={images}/><div className="tk-redesign-photo-caption"><span><small className="tk-redesign-photo-desktop">ON-SITE SERVICE · {city.toUpperCase()}</small><small className="tk-redesign-photo-mobile">VERIFIED ON-SITE</small><strong className="tk-redesign-photo-desktop">Verified Tecelix Solutions Engineers</strong><strong className="tk-redesign-photo-mobile">Tecelix Solutions Engineers</strong></span><b><ShieldCheck size={15}/> <span className="tk-redesign-photo-desktop">60–90 min</span><span className="tk-redesign-photo-mobile">60–90 min</span></b></div></div>
					<div className="tk-redesign-trust-grid"><article><small>STARTING AT</small><strong>{minPrice === null ? 'Ask us' : `₹${minPrice.toLocaleString('en-IN')}`}</strong><span>Doorstep visit</span></article><article className="tk-redesign-advance"><small>ADVANCE PAYMENT</small><strong>10% Off</strong><span>Cash after service: no discount</span></article><article className="tk-redesign-coverage"><small>COVERAGE</small><strong>{serviceCategories.length} Categories</strong><span>{services.length} active services</span></article></div>
					<div className="tk-redesign-warranty"><ShieldCheck size={17}/><span>30-day warranty on repairs &amp; setup</span><b>{settings.registeredName}</b></div>
				</div>
			</div>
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
				<div className="tk-category-feature-note"><h3>Service support, with clear next steps.</h3><ul><li>Choose the work you need</li><li>See starting prices before checkout</li><li>Arrange advance payment with the team for a fixed 10% discount, or pay cash after service with no discount</li></ul></div>
			</aside>
		</section>}
		<section className="tk-services" id="services" aria-labelledby="tk-services-title"><div className="tk-section-heading"><div><h2 id="tk-services-title">Browse available services</h2><p>Select the services you need and send one request to our team.</p></div><a href="/services" className="tk-text-link">View all services</a></div><ServiceCatalog services={services} limit={6}/></section>
		<section className="tk-coverage" aria-labelledby="tk-coverage-title">
			<div className="tk-coverage-heading"><span className="tk-eyebrow"><MapPin size={14}/> SERVICE COVERAGE</span><h2 id="tk-coverage-title">Local support, with project reach across India.</h2><p>Doorstep technology and security services in the Mumbai region, with support for larger projects across India.</p></div>
			<div className="tk-coverage-areas"><div className="tk-coverage-area"><span><MapPin size={18}/></span><div><strong>Mumbai region</strong><p>Mumbai · Navi Mumbai · Thane</p></div></div><div className="tk-coverage-area"><span><Building2 size={18}/></span><div><strong>Homes &amp; businesses</strong><p>Residential, office, and commercial sites</p></div></div><div className="tk-coverage-area"><span><BriefcaseBusiness size={18}/></span><div><strong>Pan-India projects</strong><p>Planned technology and security deployments</p></div></div><a className="tk-coverage-link" href="/contact">Ask about your location <ArrowUpRight size={16}/></a></div>
		</section>
		<section className="tk-process" aria-labelledby="tk-process-title"><div className="tk-process-intro"><h2 id="tk-process-title">Order a service in three steps</h2><p>Choose a service, request a visit, then choose the payment option with our team.</p><a className="tk-text-link" href="/lead">Request a callback</a></div><ol>{[['01','Choose a service','Browse services and compare their starting prices.'],['02','Place your order','Sign in and share the service address and visit preference.'],['03','Choose how to pay','Arrange advance payment with the team for a fixed 10% discount, or pay cash after service with no discount.']].map(([number,title,copy])=><li key={number}><span>{number}</span><div><h3>{title}</h3><p>{copy}</p></div></li>)}</ol></section>
		<section className="tk-dark-cta"><div><h2>Need help choosing?</h2><p>Send your contact details and our team can help identify the right service.</p></div><a className="tk-button tk-button-lime" href="/lead">Request a callback</a></section>
	</div>;
}
