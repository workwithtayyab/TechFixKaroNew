import { DEFAULT_SETTINGS } from '@/lib/site-settings';
import { mapsUrl, telHref } from '@/lib/contact-links';

export function SiteFooter() {
	const office = DEFAULT_SETTINGS.headOffice;
	return <footer className="service-footer">
		<div><a className="service-brand" href="/#home">TechFix<span>Karo</span></a><p>Technology services, made simpler. A doorstep service marketplace by Tecelix Solutions.</p></div>
		<div><strong>Explore</strong><a href="/services">Services</a><a href="/cart">Cart</a><a href="/account">My account</a><a href="/about">About Us</a><a href="/lead">Request a callback</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div>
		<div><strong>Contact</strong><a href={`mailto:${DEFAULT_SETTINGS.contactEmail}`}>{DEFAULT_SETTINGS.contactEmail}</a><a href={`mailto:${DEFAULT_SETTINGS.vtechBazaarEmail}`}>{DEFAULT_SETTINGS.vtechBazaarEmail}</a><a href={telHref(DEFAULT_SETTINGS.contactPhone)}>{DEFAULT_SETTINGS.contactPhone}</a><a href="https://vtechbazaar.com" target="_blank" rel="noopener noreferrer">VtechBazaar.com ↗</a><a href="https://techfixkaro.com" target="_blank" rel="noopener noreferrer">TechFixKaro.com ↗</a><a href={mapsUrl({ query: office })}>{office}</a></div>
		<div className="service-copyright"><span>© 2026 Tecelix Solutions Pvt. Ltd. · TechFixKaro</span><span className="developer-credit">Designed &amp; Developed by <a href="https://www.linkedin.com/in/mohd-tayyab-salmani-67456140a/" target="_blank" rel="noopener noreferrer"><strong>TECELIX SOLUTIONS</strong></a></span></div>
	</footer>;
}
