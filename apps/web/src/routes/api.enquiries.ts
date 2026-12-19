import { apiError, json, readFormData, withApi } from '@/lib/api.server';
import { clientIdentifier, createRateLimiter } from '@/lib/rate-limit.server';
import { pool } from '@/lib/db.js';
import { notifyNewEnquiry } from '@/lib/enquiry-notifications.server';
import { getCustomerSession } from '@/lib/customer-auth.server';

const allowEnquiry = createRateLimiter({ maxRequests: 5, windowSeconds: 10 * 60 });
const allowedInterests = new Set(['Tecelix', 'VtechBazaar', 'TechFixKaro', 'Infrastructure']);
const fieldLimits: Record<string, number> = {
	name: 160,
	email: 254,
	organisation: 200,
	phone: 40,
	interest: 32,
	service: 1000,
	serviceArea: 500,
	preferredServiceDate: 10,
	preferredContactMethod: 20,
	preferredContactTime: 20,
	message: 5000,
};

const validationError = (errors: Record<string, { message: string }>): Response =>
	json({ data: errors }, { status: 422 });

export const action = withApi(async ({ request }) => {
	if (request.method !== 'POST') {
		return apiError(405, 'Method not allowed');
	}
	const origin = request.headers.get('origin');
	if (!origin || origin !== new URL(request.url).origin) {
		return apiError(403, 'Request origin not allowed');
	}

	const allowed = await allowEnquiry(clientIdentifier(request));
	if (!allowed) {
		return apiError(429, 'Too many enquiries. Please wait a few minutes and try again.');
	}

	const formData = await readFormData(request);
	if (String(formData.get('company_website') ?? '').trim()) {
		return json({ ok: true }, { status: 202 });
	}

	const values: Record<string, string> = {};
	const errors: Record<string, { message: string }> = {};
	const isStructuredRequest = formData.has('service') || formData.has('preferredContactMethod') || formData.has('preferredContactTime');
	for (const [name, maxLength] of Object.entries(fieldLimits)) {
		const entries = formData.getAll(name);
		if (entries.length > 1 || (entries.length === 1 && typeof entries[0] !== 'string')) {
			errors[name] = { message: 'Enter a single text value.' };
			continue;
		}
		const value = typeof entries[0] === 'string' ? entries[0].trim() : '';
		if (value.length > maxLength) {
			errors[name] = { message: `Must be ${maxLength} characters or fewer.` };
			continue;
		}
		values[name] = value;
	}

	if (!values.name) errors.name ??= { message: 'Enter your name.' };
	if (isStructuredRequest && (!values.phone || !/^\+?[\d\s().-]{8,20}$/.test(values.phone) || values.phone.replace(/\D/g, '').length < 10 || values.phone.replace(/\D/g, '').length > 15)) {
		errors.phone ??= { message: 'Enter a valid phone number with 10 to 15 digits.' };
	}
	if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
		errors.email ??= { message: 'Enter a valid email address.' };
	}
	if (values.preferredServiceDate) {
		const date = new Date(`${values.preferredServiceDate}T00:00:00.000Z`);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(values.preferredServiceDate) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== values.preferredServiceDate) {
			errors.preferredServiceDate = { message: 'Enter a valid preferred service date.' };
		}
	}
	if (!allowedInterests.has(values.interest ?? '')) {
		errors.interest ??= { message: 'Select a valid area of interest.' };
	}
	// Keep accepting legacy integrations that only send the original area-of-interest field.
	if (isStructuredRequest && !['phone', 'email', 'whatsapp'].includes(values.preferredContactMethod ?? '')) {
		errors.preferredContactMethod ??= { message: 'Choose how you would like us to contact you.' };
	}
	if (isStructuredRequest && values.preferredContactMethod === 'email' && !values.email) {
		errors.email ??= { message: 'Enter your email address to be contacted by email.' };
	}
	if (isStructuredRequest && !['anytime', 'morning', 'afternoon', 'evening'].includes(values.preferredContactTime ?? '')) {
		errors.preferredContactTime ??= { message: 'Choose a preferred contact time.' };
	}
	if ((values.message ?? '').length < 10) {
		errors.message ??= { message: 'Tell us a little more about your requirements.' };
	}
	const consentEntries = formData.getAll('privacyConsent');
	if (consentEntries.length !== 1 || consentEntries[0] !== 'true') {
		errors.privacyConsent = { message: 'Consent is required to submit this enquiry.' };
	}
	if (isStructuredRequest && !values.service) errors.service ??= { message: 'Choose the service you need.' };
	if (Object.keys(errors).length) {
		return validationError(errors);
	}
	if (values.service) {
		const requestedServices = [...new Set(values.service.split('|').map((name) => name.trim()).filter(Boolean))];
		if (!requestedServices.length || requestedServices.length > 20) return validationError({ service: { message: 'Choose up to 20 available services.' } });
		const serviceResult = await pool.query('SELECT name FROM services WHERE is_active = true AND name = ANY($1::text[])', [requestedServices]);
		if (serviceResult.rowCount !== requestedServices.length) return validationError({ service: { message: 'Choose available services.' } });
		values.service = requestedServices.join(' | ');
	}

	let customerId: string | null = null;
	try {
		const customerSession = await getCustomerSession(request);
		if (typeof customerSession.user?.id === 'string') customerId = customerSession.user.id;
	} catch {
		// A request can still be submitted as a guest if optional account lookup fails.
	}
	const inserted = await pool.query<{ id: string; created_at: string }>(
		'INSERT INTO enquiries (name, email, phone, service_name, service_area, preferred_contact_method, preferred_contact_time, message, privacy_consent, customer_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, created_at',
		[values.name, values.email || null, values.phone || null, values.service || null, values.serviceArea || null, values.preferredContactMethod || null, values.preferredContactTime || null, values.message, true, customerId]
	);
	await notifyNewEnquiry({
		name: values.name,
		email: values.email,
		phone: values.phone,
		service: values.service,
		serviceArea: values.serviceArea,
		preferredServiceDate: values.preferredServiceDate,
		preferredContactMethod: values.preferredContactMethod,
		preferredContactTime: values.preferredContactTime,
		message: values.message,
		createdAt: new Date(inserted.rows[0].created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
	});

	return json({ ok: true, reference: inserted.rows[0].id.slice(0, 8).toUpperCase() }, { status: 201 });
});
