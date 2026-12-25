import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ArrowUpRight, CheckCircle2, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useFormSubmission } from '@/hooks/use-form-submission';
import { mailtoHref, telHref, whatsappUrl } from '@/lib/contact-links';
import type { Service } from '@/lib/service-icons';
import type { SiteSettings } from '@/lib/site-settings';
import { writeServiceCart } from '@/lib/service-cart';

const CONTACT_METHODS = [
	{ value: 'phone', label: 'Phone call' },
	{ value: 'whatsapp', label: 'WhatsApp' },
	{ value: 'email', label: 'Email' },
];

const CONTACT_TIMES = [
	{ value: 'anytime', label: 'Any time' },
	{ value: 'morning', label: 'Morning' },
	{ value: 'afternoon', label: 'Afternoon' },
	{ value: 'evening', label: 'Evening' },
];

export function Contact({ services, settings, variant = 'home' }: { services: Service[]; settings: SiteSettings; variant?: 'home' | 'contact-page' }) {
	const isContactPage = variant === 'contact-page';
	const [searchParams] = useSearchParams();
	const requestedService = searchParams.get('service') || '';
	const requestedCart = searchParams.get('services')?.split('|').map((name) => name.trim()).filter(Boolean) ?? [];
	const [selectedService, setSelectedService] = useState('');
	const [serviceArea, setServiceArea] = useState(settings.locationCity);
	const [preferredContactMethod, setPreferredContactMethod] = useState('phone');
	const [showStickyRequest, setShowStickyRequest] = useState(true);
	const enquiryPanel = useRef<HTMLDivElement>(null);
	const enquiryForm = useRef<HTMLFormElement>(null);

	useEffect(() => {
		const requested = requestedCart.length ? requestedCart : requestedService ? [requestedService] : [];
		setSelectedService(requested.length && requested.every((name) => services.some((service) => service.name === name)) ? requested.join(' | ') : '');
	}, [requestedService, searchParams, services]);
	useEffect(() => {
		const syncArea = (value?: string) => {
			const saved = value ?? window.localStorage.getItem('techfixkaro-location');
			setServiceArea(saved && saved !== 'Near me' ? saved : settings.locationCity);
		};
		const onLocationChange = (event: Event) => syncArea((event as CustomEvent<{ location?: string }>).detail?.location);
		syncArea();
		window.addEventListener('techfixkaro-location-change', onLocationChange);
		return () => window.removeEventListener('techfixkaro-location-change', onLocationChange);
	}, [settings.locationCity]);

	useEffect(() => {
		const panel = enquiryPanel.current;
		if (!panel || typeof IntersectionObserver === 'undefined') return;
		const observer = new IntersectionObserver(([entry]) => setShowStickyRequest(!entry.isIntersecting), { threshold: 0.1 });
		observer.observe(panel);
		return () => observer.disconnect();
	}, []);

	const form = useFormSubmission({
		validate: (data) => {
			const errors: Record<string, string> = {};
			const name = String(data.get('name') ?? '').trim();
			const phone = String(data.get('phone') ?? '').trim();
			const email = String(data.get('email') ?? '').trim();
			const service = String(data.get('service') ?? '');
			const message = String(data.get('message') ?? '').trim();
			const method = String(data.get('preferredContactMethod') ?? '');
			const time = String(data.get('preferredContactTime') ?? '');
			if (!name) errors.name = 'Enter your full name.';
			if (!/^\+?[\d\s().-]{8,20}$/.test(phone) || phone.replace(/\D/g, '').length < 10 || phone.replace(/\D/g, '').length > 15) errors.phone = 'Enter a valid phone number with 10 to 15 digits.';
			if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address.';
			if (method === 'email' && !email) errors.email = 'Enter your email address to be contacted by email.';
			if (!service.split('|').map((name) => name.trim()).filter(Boolean).every((name) => services.some((item) => item.name === name))) errors.service = 'Choose available services.';
			if (message.length < 10) errors.message = 'Tell us a little more (at least 10 characters).';
			if (!CONTACT_METHODS.some((item) => item.value === method)) errors.preferredContactMethod = 'Choose a contact method.';
			if (!CONTACT_TIMES.some((item) => item.value === time)) errors.preferredContactTime = 'Choose a preferred contact time.';
			if (data.get('privacyConsent') !== 'true') errors.privacyConsent = 'Consent is required to submit this request.';
			return errors;
		},
		submit: async (_values, data) => {
			data.set('interest', 'TechFixKaro');
			const response = await fetch('/api/enquiries', { method: 'POST', body: data });
			if (!response.ok) {
				const body = await response.json().catch(() => ({}));
				const error = Object.assign(new Error('Enquiry submission failed'), {
					status: response.status,
					response: { data: body?.data ?? {} },
				});
				throw error;
			}
		},
	});
	const sendEnquiryOnWhatsApp = () => {
		const formElement = enquiryForm.current;
		if (!formElement) return;
		const phoneInput = formElement.elements.namedItem('phone');
		if (phoneInput instanceof HTMLInputElement) {
			const digits = phoneInput.value.replace(/\D/g, '');
			phoneInput.setCustomValidity(/^\+?[\d\s().-]{8,20}$/.test(phoneInput.value.trim()) && digits.length >= 10 && digits.length <= 15 ? '' : 'Enter a valid phone number with 10 to 15 digits.');
		}
		if (!formElement.reportValidity()) return;
		const data = new FormData(formElement);
		const method = String(data.get('preferredContactMethod') ?? '');
		const time = String(data.get('preferredContactTime') ?? '');
		const message = [
			'Hello TechFixKaro, I would like to request a service.',
			'',
			`Name: ${String(data.get('name') ?? '').trim()}`,
			`My phone: ${String(data.get('phone') ?? '').trim()}`,
			`Email: ${String(data.get('email') ?? '').trim() || 'Not provided'}`,
			`Service: ${String(data.get('service') ?? '').trim()}`,
			`Preferred contact: ${CONTACT_METHODS.find((item) => item.value === method)?.label ?? method}`,
			`Preferred time: ${CONTACT_TIMES.find((item) => item.value === time)?.label ?? time}`,
			`Request details: ${String(data.get('message') ?? '').trim()}`,
		].join('\n');
		window.location.assign(whatsappUrl({ phone: settings.contactPhone, text: message }));
	};

	useEffect(() => {
		if (!form.isSuccess) return;
		setSelectedService('');
		setPreferredContactMethod('phone');
		writeServiceCart([]);
	}, [form.isSuccess]);

	const errorFor = (name: string) => form.fieldErrors[name];
	const invalid = (name: string) => Boolean(errorFor(name));

	return (
		<>
			<section className={`contact section-rail${isContactPage ? ' contact-page-form' : ''}`} id="contact" aria-labelledby="contact-title">
				{!isContactPage && <div className="section-label"><span>04 / LET’S CONNECT</span><span>YOUR NEXT STEP STARTS HERE</span></div>}
				<div className="contact-layout">
					<div className="contact-copy">
						<h2 id="contact-title">{isContactPage ? 'Talk to our support team' : <>Let’s connect<br /><span>your next<br />possibility.</span></>}</h2>
						<p>{isContactPage ? 'Choose the channel that works best for you.' : 'Tell us what support you need. Choose a service and the best way and time for our team to contact you.'}</p>
						{isContactPage ? <>
							<div className="contact-channel-list">
								<a href={mailtoHref({ email: settings.contactEmail })}><span className="contact-channel-icon"><Mail size={19}/></span><span><small>Support email</small><strong>{settings.contactEmail}</strong></span></a>
								<a href={mailtoHref({ email: settings.vtechBazaarEmail })}><span className="contact-channel-icon"><Mail size={19}/></span><span><small>VtechBazaar email</small><strong>{settings.vtechBazaarEmail}</strong></span></a>
								<a href={whatsappUrl({ phone: settings.contactPhone })} target="_blank" rel="noopener noreferrer"><span className="contact-channel-icon"><MessageCircle size={19}/></span><span><small>WhatsApp support</small><strong>{settings.contactPhone}</strong></span></a>
								<a href={telHref(settings.contactPhone)}><span className="contact-channel-icon"><Phone size={19}/></span><span><small>Customer care</small><strong>{settings.contactPhone}</strong></span></a>
							</div>
							<div className="contact-address"><small>Registered office</small><strong>{settings.headOffice}</strong></div>
						</> : <>
							<div className="location-tag"><MapPin size={18} /><span>{settings.locationCity}<br /><small>Service coverage: {settings.serviceCoverage}</small></span></div>
							<div className="contact-details">
								<a href={mailtoHref({ email: settings.contactEmail })}><Mail size={18} />{settings.contactEmail}</a>
								<a href={mailtoHref({ email: settings.vtechBazaarEmail })}><Mail size={18} />{settings.vtechBazaarEmail}</a>
								<a href={telHref(settings.contactPhone)}><Phone size={18} />{settings.contactPhone}</a>
							</div>
							<div className="contact-note">Your enquiry is handled by<br /><em>{settings.registeredName}</em></div>
						</>}
					</div>
					<div className="enquiry-panel" ref={enquiryPanel}>
						<h3>{isContactPage ? 'Send us a message' : 'Request a service'}</h3>
						<p className="form-intro">{isContactPage ? 'Fields marked * are required.' : 'Share the essentials. We’ll use your preferences when following up.'}</p>
						<form ref={enquiryForm} onSubmit={form.onSubmit} noValidate>
							<input {...form.honeypotProps} />
							<input type="hidden" name="interest" value="TechFixKaro" />
							<input type="hidden" name="serviceArea" value={serviceArea} />
							<fieldset disabled={form.isSubmitting} aria-busy={form.isSubmitting}>
								<label htmlFor="name">Full name <span aria-hidden="true">*</span>
									<input id="name" name="name" autoComplete="name" placeholder="Your full name" required maxLength={160} aria-invalid={invalid('name')} aria-describedby={errorFor('name') ? 'name-error' : undefined} />
									{errorFor('name') && <small id="name-error" className="field-error">{errorFor('name')}</small>}
								</label>
								<div className="form-row">
									<label htmlFor="phone">Phone number <span aria-hidden="true">*</span>
										<input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="10 to 15 digits" required maxLength={40} aria-invalid={invalid('phone')} aria-describedby={errorFor('phone') ? 'phone-error' : 'phone-hint'} />
										{errorFor('phone') ? <small id="phone-error" className="field-error">{errorFor('phone')}</small> : <small id="phone-hint" className="field-hint">Include your country code if outside India.</small>}
									</label>
									<label htmlFor="email">Email address <span className="optional">(optional)</span>
										<input id="email" name="email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" maxLength={254} required={preferredContactMethod === 'email'} aria-invalid={invalid('email')} aria-describedby={errorFor('email') ? 'email-error' : preferredContactMethod === 'email' ? 'email-hint' : undefined} />
										{errorFor('email') ? <small id="email-error" className="field-error">{errorFor('email')}</small> : preferredContactMethod === 'email' && <small id="email-hint" className="field-hint">Email is needed for your selected contact method.</small>}
									</label>
								</div>
				<label htmlFor="service">{selectedService.includes('|') ? 'Services in this request' : 'Required service'} <span aria-hidden="true">*</span>
					{selectedService.includes('|') ? <><input type="hidden" id="service" name="service" value={selectedService}/><span className="selected-cart-services">{selectedService.split('|').map((name) => <span key={name.trim()}>{name.trim()}</span>)}</span></> :
									<select id="service" name="service" required value={selectedService} onChange={(event) => setSelectedService(event.target.value)} aria-invalid={invalid('service')} aria-describedby={errorFor('service') ? 'service-error' : 'service-hint'}>
										<option value="" disabled>Select the service you need</option>
										{services.map((service) => <option key={service.id} value={service.name}>{service.name}</option>)}
					</select>}
									{errorFor('service') ? <small id="service-error" className="field-error">{errorFor('service')}</small> : <small id="service-hint" className="field-hint">Choose a service to see its scope and details.</small>}
								</label>
								{selectedService && <p className="selected-service-description">{services.find((service) => service.name === selectedService)?.description}</p>}
								<label htmlFor="message">Briefly describe what you need <span aria-hidden="true">*</span>
									<textarea id="message" name="message" placeholder="What needs attention? Include your area or location if relevant." rows={4} required minLength={10} maxLength={5000} aria-invalid={invalid('message')} aria-describedby={errorFor('message') ? 'message-error' : 'message-hint'} />
									{errorFor('message') ? <small id="message-error" className="field-error">{errorFor('message')}</small> : <small id="message-hint" className="field-hint">At least 10 characters. Please don’t include passwords or sensitive information.</small>}
								</label>
								<div className="form-row">
									<label htmlFor="preferredContactMethod">Preferred contact method <span aria-hidden="true">*</span>
										<select id="preferredContactMethod" name="preferredContactMethod" value={preferredContactMethod} onChange={(event) => setPreferredContactMethod(event.target.value)} required aria-invalid={invalid('preferredContactMethod')} aria-describedby={errorFor('preferredContactMethod') ? 'contact-method-error' : undefined}>
											{CONTACT_METHODS.map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
										</select>
										{errorFor('preferredContactMethod') && <small id="contact-method-error" className="field-error">{errorFor('preferredContactMethod')}</small>}
									</label>
									<label htmlFor="preferredContactTime">Preferred contact time <span aria-hidden="true">*</span>
										<select id="preferredContactTime" name="preferredContactTime" defaultValue="anytime" required aria-invalid={invalid('preferredContactTime')} aria-describedby={errorFor('preferredContactTime') ? 'contact-time-error' : undefined}>
											{CONTACT_TIMES.map((time) => <option key={time.value} value={time.value}>{time.label}</option>)}
										</select>
										{errorFor('preferredContactTime') && <small id="contact-time-error" className="field-error">{errorFor('preferredContactTime')}</small>}
									</label>
								</div>
								<label className="consent-field"><input name="privacyConsent" type="checkbox" value="true" required aria-invalid={invalid('privacyConsent')} aria-describedby={errorFor('privacyConsent') ? 'privacyConsent-error' : undefined} />
									<span>I have read the <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Notice</a> and consent to Tecelix Solutions Pvt. Ltd. using my details to handle this request. <span aria-hidden="true">*</span>
										{errorFor('privacyConsent') && <small id="privacyConsent-error" className="field-error">{errorFor('privacyConsent')}</small>}
									</span>
								</label>
								<div className="enquiry-submit-actions">
									<button className="button primary submit-button" type="submit" disabled={form.isSubmitting}>
										{form.isSubmitting ? <><span className="submit-spinner" aria-hidden="true" /> Sending request…</> : <>Send service request <ArrowUpRight size={20} /> </>}
									</button>
									<button className="button secondary enquiry-whatsapp-button" type="button" onClick={sendEnquiryOnWhatsApp} disabled={form.isSubmitting}>Send enquiry through WhatsApp <ArrowUpRight size={18} /></button>
								</div>
							</fieldset>
							{form.isSuccess && <div className="form-success enquiry-confirmation" role="status" aria-live="polite"><CheckCircle2 size={20} /><div><strong>Request received.</strong><span>Thank you. Our team will review your request and contact you using your selected method and preferred time.</span></div></div>}
			{form.isError && <p className="form-error" role="alert">{form.errorStatus === 429 ? 'Too many requests. Please wait a few minutes and try again.' : Object.keys(form.fieldErrors).length ? 'Please correct the highlighted fields and try again.' : 'We couldn’t send your request. Your details are still here; check your connection and try again.'}</p>}
						</form>
					</div>
				</div>
			</section>
			{showStickyRequest && <a className="mobile-request-cta" href="#contact">Request a service <ArrowUpRight size={19} /></a>}
		</>
	);
}
