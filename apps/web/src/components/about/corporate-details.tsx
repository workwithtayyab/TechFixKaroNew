import { ArrowUpRight, Globe, Mail, Phone } from 'lucide-react';
import { mailtoHref, telHref } from '@/lib/contact-links';
import type { SiteSettings } from '@/lib/site-settings';

export function CorporateDetails({ settings }: { settings: SiteSettings }) {
	const websiteLabel = settings.website.replace(/^https?:\/\//, '');
	return (
		<section className="about-section section-rail" aria-labelledby="details-title">
			<div className="section-label"><span>07 / CORPORATE DETAILS</span><span>GET IN TOUCH</span></div>
			<div className="details-layout">
				<div className="details-copy">
					<h2 id="details-title">Corporate details.</h2>
					<p>
						Registered as {settings.registeredName}, headquartered in {settings.headOffice} with
						pan-India project support.
					</p>
				</div>
				<div className="details-grid">
					<div className="detail-item">
						<span className="detail-label">Registered Name</span>
						<p>{settings.registeredName}</p>
					</div>
					<div className="detail-item">
						<span className="detail-label">Head Office</span>
						<p>{settings.headOffice}</p>
					</div>
					<div className="detail-item">
						<span className="detail-label">Service Coverage</span>
						<p>{settings.serviceCoverage}</p>
					</div>
					<a className="detail-link" href={telHref(settings.contactPhone)}>
						<span className="detail-icon"><Phone size={18} /></span>
						<span className="detail-label">Contact</span>
						<span className="detail-value">{settings.contactPhone}</span>
					</a>
					<a className="detail-link" href={mailtoHref({ email: settings.contactEmail })}>
						<span className="detail-icon"><Mail size={18} /></span>
						<span className="detail-label">Email</span>
						<span className="detail-value">{settings.contactEmail}</span>
					</a>
					<a className="detail-link" href={mailtoHref({ email: settings.vtechBazaarEmail })}>
						<span className="detail-icon"><Mail size={18} /></span>
						<span className="detail-label">VtechBazaar Email</span>
						<span className="detail-value">{settings.vtechBazaarEmail}</span>
					</a>
					<a className="detail-link" href={settings.website.replace(/^http:\/\//i, 'https://')} target="_blank" rel="noopener noreferrer">
						<span className="detail-icon"><Globe size={18} /></span>
						<span className="detail-label">Website</span>
						<span className="detail-value">{websiteLabel} <ArrowUpRight size={14} /></span>
					</a>
				</div>
			</div>
			<p className="details-foot">
				Tecelix Group brings product sales, installation, and support together.
			</p>
		</section>
	);
}
