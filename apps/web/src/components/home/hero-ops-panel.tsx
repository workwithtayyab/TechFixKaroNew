import { useEffect, useMemo, useRef, useState } from 'react';
import type { Service } from '@/lib/service-icons';
import { FALLBACK_HERO_IMAGES, pickHeroImage, readHeroImageId, saveHeroImageId, type HeroImage } from '@/lib/hero-technicians';

const inr = (value: number) => `₹${value.toLocaleString('en-IN')}`;

export function HeroOpsPanel({ services, city, heroImages = [] }: { services: Service[]; city: string; heroImages?: HeroImage[] }) {
	const priced = useMemo(() => services.filter((service) => service.price_type === 'starting' && Number(service.price_amount) > 0), [services]);
	const categories = useMemo(() => new Set(services.map((service) => service.category?.trim()).filter(Boolean)).size, [services]);
	const minPrice = priced.length ? Math.min(...priced.map((service) => Number(service.price_amount))) : null;
	const priceFor = (service: Service) => service.price_type === 'starting' && Number(service.price_amount) > 0 ? inr(Number(service.price_amount)) : null;
	const ticker = services.length ? <TickerGroup services={services} priceFor={priceFor} /> : null;

	// Admin-managed images win; when none are active (or the fetch failed) the
	// local fallback set keeps the hero fully functional.
	const images = useMemo<readonly HeroImage[]>(
		() => (heroImages.length ? heroImages : FALLBACK_HERO_IMAGES),
		[heroImages],
	);

	return <div className="tk-ops-panel" aria-label="Service operations overview">
		<div className="tk-ops-tile tk-ops-map">
			<span className="tk-ops-kicker">Coverage grid</span>
			<span className="tk-ops-live" aria-hidden="true"><i /> Live</span>
			<div className="tk-ops-radar" aria-hidden="true">
				<span className="tk-ops-sweep" />
				<span className="tk-ops-cross-h" />
				<span className="tk-ops-cross-v" />
				<span className="tk-ops-ring" />
				<span className="tk-ops-ring" />
				<span className="tk-ops-ring" />
				<span className="tk-ops-dot" />
			</div>
			<div className="tk-ops-map-city">{city}<small>Doorstep visits · Pan-India projects</small></div>
			<div className="tk-ops-scan" aria-hidden="true" />
		</div>
		<div className="tk-ops-tile tk-ops-photo">
			<span className="tk-ops-kicker">On-site</span>
			<HeroPhoto images={images} />
			<span className="tk-ops-photo-cap">Technician at work</span>
		</div>
		<div className="tk-ops-tile tk-ops-stats">
			<div className="tk-ops-stat"><span>Active services</span><strong>{services.length}</strong></div>
			<div className="tk-ops-stat"><span>Starting at</span><strong>{minPrice ? inr(minPrice) : '—'}</strong></div>
			<div className="tk-ops-stat"><span>Categories</span><strong>{categories}</strong></div>
			<div className="tk-ops-stat"><span>Payment</span><strong>Cash</strong><small>after service</small></div>
		</div>
		{ticker && <div className="tk-ops-tile tk-ops-ticker" aria-label="Available services and starting prices"><div className="tk-ops-ticker-label">Live services</div><div className="tk-ops-ticker-track"><TickerGroup services={services} priceFor={priceFor} /><TickerGroup services={services} priceFor={priceFor} hidden /></div></div>}
	</div>;
}

/**
 * The hero's on-site technician photo. It starts on the first image (which
 * matches the server-rendered markup, so there is no hydration mismatch) and,
 * after mount, cross-fades to a random pick that avoids the previous visit's
 * image (remembered in localStorage by image id). If the chosen image fails
 * to load the first image stays visible. The tile keeps its own fixed
 * dimensions, so the swap never causes layout shift.
 */
export function HeroPhoto({ images }: { images: readonly HeroImage[] }) {
	const [index, setIndex] = useState(0);
	const [prevIndex, setPrevIndex] = useState<number | null>(null);
	const [loaded, setLoaded] = useState(false);
	const [failed, setFailed] = useState(false);
	const picked = useRef(false);

	// Pick once, when the image list is known. The list is stable for the life
	// of the page (it comes from loader data), so this runs a single time.
	useEffect(() => {
		if (picked.current || images.length === 0) return;
		picked.current = true;
		const pick = pickHeroImage(images, readHeroImageId());
		saveHeroImageId(images[pick]?.id ?? null);
		if (pick !== 0) {
			// Keep the first image painted under the incoming one, then fade.
			setPrevIndex(0);
			setLoaded(false);
			setIndex(pick);
		}
	}, [images]);

	const current = images[index] ?? images[0];

	return <>
		{prevIndex !== null && !failed && images[prevIndex] && <img
			aria-hidden="true"
			alt=""
			src={images[prevIndex].src}
			width={1400}
			height={933}
			decoding="async"
			className="tk-ops-photo-img is-loaded"
		/>}
		{current && <img
			className={`tk-ops-photo-img${loaded ? ' is-loaded' : ''}`}
			src={current.src}
			alt={current.altText || 'Technician at work'}
			width={1400}
			height={933}
			fetchPriority="high"
			decoding="async"
			onLoad={() => { setLoaded(true); setPrevIndex(null); }}
			onError={() => setFailed(true)}
		/>}
	</>;
}

function TickerGroup({ services, priceFor, hidden = false }: { services: Service[]; priceFor: (service: Service) => string | null; hidden?: boolean }) {
	return <span className="tk-ops-ticker-group" aria-hidden={hidden || undefined}>
		{services.map((service) => {
			const price = priceFor(service);
			return <span key={service.id} className="tk-ops-ticker-item">{service.name}{price ? <b>{price}</b> : <em>Quote</em>}</span>;
		})}
	</span>;
}
