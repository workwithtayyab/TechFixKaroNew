import { useState, type FormEvent } from 'react';
import type { Route } from './+types/lead';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { pool } from '@/lib/db.js';
import { seo } from '@/lib/seo';
import type { Service } from '@/lib/service-icons';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, { title: 'Request a Service Callback | TechFixKaro', description: 'Request a callback about CCTV, computer repair, networking, or another TechFixKaro service in Mumbai and nearby areas.' });
}

export async function loader() {
	try {
		const result = await pool.query<Service>('SELECT * FROM services WHERE is_active = true ORDER BY ordering ASC, name ASC');
		return { services: result.rows };
	} catch { return { services: [] as Service[] }; }
}

export default function CallbackPage({ loaderData }: Route.ComponentProps) {
	const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [success, setSuccess] = useState(false);
	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault(); setBusy(true); setError(''); setSuccess(false);
		const form = event.currentTarget; const input = new FormData(form);
		const name = String(input.get('name') ?? '').trim(); const phone = String(input.get('phone') ?? '').trim(); const digits = phone.replace(/\D/g, '');
		if (!name || digits.length < 10 || digits.length > 15) { setError('Enter your name and a valid phone number with 10 to 15 digits.'); setBusy(false); return; }
		const service = String(input.get('requestedService') ?? '').trim(); const notes = String(input.get('notes') ?? '').trim();
		const message = [`Callback request${service ? ` · ${service}` : ''}`, notes || 'The customer would like help choosing the right service.'].join('\n');
		const data = new FormData(); data.set('company_website', String(input.get('company_website') ?? '')); data.set('name', name); data.set('phone', phone); data.set('serviceArea', String(input.get('city') ?? 'Mumbai')); data.set('message', message); data.set('interest', 'TechFixKaro'); data.set('privacyConsent', input.get('consent') === 'on' ? 'true' : 'false');
		if (input.get('consent') !== 'on') { setError('Please agree to be contacted about this request.'); setBusy(false); return; }
		try { const response = await fetch('/api/enquiries', { method: 'POST', body: data }); if (!response.ok) { const body = await response.json().catch(() => ({})); setError(body?.error || 'We could not send your request. Please try again.'); return; } form.reset(); setSuccess(true); }
		catch { setError('Could not reach the team. Please check your connection and try again.'); }
		finally { setBusy(false); }
	};
	return <main className="tk-lead-page"><a className="tk-text-link" href="/#home"><ArrowLeft size={16}/> Back to home</a><div className="tk-lead-layout"><section className="tk-lead-copy"><h1>Request a callback</h1><p>Share your contact details and our team will call to discuss the service you need.</p><div className="tk-lead-points"><span>No charge to enquire</span><span>Choose a service or ask us to help</span><span>Your request goes to the TechFixKaro team</span></div></section><form className="tk-lead-form" onSubmit={submit} noValidate><label>Full name <span>*</span><input name="name" autoComplete="name" maxLength={160} required placeholder="Your full name"/></label><label>Mobile number <span>*</span><input name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={40} required placeholder="10 to 15 digits"/></label><label>City <span>*</span><select name="city" required defaultValue="Mumbai"><option>Mumbai</option><option>Navi Mumbai</option><option>Thane</option><option>Pune</option><option>Other</option></select></label><label>Service <small>(optional)</small><select name="requestedService" defaultValue=""><option value="">Not sure yet</option>{loaderData.services.map((service) => <option key={service.id} value={service.name}>{service.name}</option>)}</select></label><label>Notes <small>(optional)</small><textarea name="notes" rows={4} maxLength={1500} placeholder="What would you like help with?"/></label><label className="tk-consent"><input type="checkbox" name="consent" required/><span>I agree to be contacted about my enquiry. Read our <a href="/privacy">Privacy Notice</a>.</span></label><input className="tk-honeypot" name="company_website" tabIndex={-1} autoComplete="off" aria-hidden="true"/><button className="tk-button tk-button-dark" type="submit" disabled={busy}>{busy ? 'Sending request…' : 'Request callback'} <ArrowRight size={17}/></button>{error&&<p className="tk-form-error" role="alert">{error}</p>}{success&&<p className="tk-form-success" role="status">Your request has been sent. Our team will call you back.</p>}</form></div></main>;
}
