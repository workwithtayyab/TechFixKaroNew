import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, MapPin, Menu, X, ShoppingBag, UserRound, LocateFixed } from 'lucide-react';
import { readServiceCart } from '@/lib/service-cart';

export function SiteHeader() {
	const [menuOpen, setMenuOpen] = useState(false);
	const [cartCount, setCartCount] = useState(0);
	const [location, setLocation] = useState('Mumbai');
	const [locating, setLocating] = useState(false);
	const [locationMessage, setLocationMessage] = useState('');
	const menuToggleRef = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		const sync = () => setCartCount(readServiceCart().length);
		const onStorage = (event: StorageEvent) => { if (event.key === 'techfixkaro-service-cart-v1') sync(); };
		const savedLocation = window.localStorage.getItem('techfixkaro-location');
		if (savedLocation) setLocation(savedLocation);
		sync(); window.addEventListener('storage', onStorage); window.addEventListener('techfixkaro-cart-change', sync);
		return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('techfixkaro-cart-change', sync); };
	}, []);
	useEffect(() => {
		if (!menuOpen) return;
		const closeOnEscape = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			setMenuOpen(false);
			menuToggleRef.current?.focus();
		};
		window.addEventListener('keydown', closeOnEscape);
		return () => window.removeEventListener('keydown', closeOnEscape);
	}, [menuOpen]);
	const closeMenu = () => setMenuOpen(false);
	const detectLocation = () => {
		if (!navigator.geolocation) { setLocationMessage('Location detection is not available in this browser.'); return; }
		setLocating(true); setLocationMessage('');
		navigator.geolocation.getCurrentPosition((position) => {
			const label = `${position.coords.latitude.toFixed(3)}, ${position.coords.longitude.toFixed(3)}`;
			setLocation('Near me'); window.localStorage.setItem('techfixkaro-location', 'Near me');
			window.localStorage.setItem('techfixkaro-location-coordinates', label);
			window.dispatchEvent(new CustomEvent('techfixkaro-location-change', { detail: { location: 'Near me' } }));
			setLocationMessage(`Location detected (${label}). Exact coordinates stay on this device; your selected service city is shared with a request.`); setLocating(false);
		}, () => { setLocationMessage('Could not access your location. Choose your city instead.'); setLocating(false); }, { timeout: 10000, maximumAge: 60000 });
	};

	return <header className="service-header">
		<a href="/#home" className="service-brand" onClick={closeMenu}>TechFix<span>Karo</span><small>BY TECELIX SOLUTIONS</small></a>
		<div className="header-location-wrap"><label className="header-location"><MapPin size={17} /><span className="sr-only">Service city</span><select aria-label="Service city" value={location} onChange={(event) => { const next = event.target.value; setLocation(next); window.localStorage.setItem('techfixkaro-location', next); window.localStorage.removeItem('techfixkaro-location-coordinates'); window.dispatchEvent(new CustomEvent('techfixkaro-location-change', { detail: { location: next } })); setLocationMessage(''); }}><option value="Mumbai">Mumbai</option><option value="Navi Mumbai">Navi Mumbai</option><option value="Thane">Thane</option><option value="Pune">Pune</option><option value="Near me">Near me</option></select></label><button className="location-detect" type="button" onClick={detectLocation} disabled={locating} aria-label="Use my current location"><LocateFixed size={15}/>{locating ? 'Locating…' : 'Use my location'}</button>{locationMessage && <span className="location-message" role="status">{locationMessage}</span>}</div>
		<button ref={menuToggleRef} type="button" className="mobile-menu-toggle" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="primary-navigation" onClick={() => setMenuOpen((open) => !open)}>
			{menuOpen ? <X size={22} /> : <Menu size={22} />}
		</button>
		<nav id="primary-navigation" className={menuOpen ? 'is-open' : ''} aria-label="Main navigation">
			<a href="/services" onClick={closeMenu}>Services</a><a href="/about" onClick={closeMenu}>About</a>
			<a href="/contact" onClick={closeMenu}>Contact</a>
		</nav>
		<div className="header-utilities"><a className="header-cart" href="/cart" aria-label={`Cart, ${cartCount} services`}><ShoppingBag size={19}/><span>Cart</span><b>{cartCount}</b></a><a className="header-account" href="/account" aria-label="Customer account"><UserRound size={19}/><span>Account</span></a><a className="service-header-button" href="/lead" aria-label="Request a callback"><span className="header-cta-full">Request callback</span><span className="header-cta-short">Request</span><ArrowUpRight size={16}/></a></div>
	</header>;
}
