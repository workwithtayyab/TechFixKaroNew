type EnquiryNotification = {
	name: string;
	email: string;
	phone: string;
	service: string;
	serviceArea: string;
	preferredServiceDate: string;
	preferredContactMethod: string;
	preferredContactTime: string;
	message: string;
	createdAt: string;
};

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (character) => ({
	'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]!);

async function sendEmail(enquiry: EnquiryNotification): Promise<void> {
	const { RESEND_API_KEY, NOTIFICATION_EMAIL, NOTIFICATION_EMAIL_FROM } = process.env;
	if (!RESEND_API_KEY || !NOTIFICATION_EMAIL || !NOTIFICATION_EMAIL_FROM) return;
	const lines = [
		`Name: ${enquiry.name}`,
		`Phone: ${enquiry.phone || 'Not provided'}`,
		`Email: ${enquiry.email || 'Not provided'}`,
		`Service: ${enquiry.service || 'Not specified'}`,
		`Service address or area: ${enquiry.serviceArea || 'Not provided'}`,
		`Preferred service date: ${enquiry.preferredServiceDate || 'Not specified'}${enquiry.preferredServiceDate ? ' (requested; confirm with customer)' : ''}`,
		`Preferred contact: ${enquiry.preferredContactMethod || 'Not specified'}${enquiry.preferredContactTime ? ` (${enquiry.preferredContactTime})` : ''}`,
		`Received: ${enquiry.createdAt}`,
		'',
		'Customer message:',
		enquiry.message,
	];
	const response = await fetch('https://api.resend.com/emails', {
		method: 'POST',
		headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
		signal: AbortSignal.timeout(8_000),
		body: JSON.stringify({
			from: NOTIFICATION_EMAIL_FROM,
			to: [NOTIFICATION_EMAIL],
			subject: `New service request${enquiry.service ? `: ${enquiry.service}` : ''}`,
			text: lines.join('\n'),
			html: `<h2>New service request</h2><dl><dt>Name</dt><dd>${escapeHtml(enquiry.name)}</dd><dt>Phone</dt><dd>${escapeHtml(enquiry.phone || 'Not provided')}</dd><dt>Email</dt><dd>${escapeHtml(enquiry.email || 'Not provided')}</dd><dt>Service</dt><dd>${escapeHtml(enquiry.service || 'Not specified')}</dd><dt>Service address or area</dt><dd>${escapeHtml(enquiry.serviceArea || 'Not provided')}</dd><dt>Preferred service date</dt><dd>${escapeHtml(enquiry.preferredServiceDate || 'Not specified')}${enquiry.preferredServiceDate ? ' (requested; confirm with customer)' : ''}</dd><dt>Preferred contact</dt><dd>${escapeHtml(enquiry.preferredContactMethod || 'Not specified')}${enquiry.preferredContactTime ? ` (${escapeHtml(enquiry.preferredContactTime)})` : ''}</dd><dt>Received</dt><dd>${escapeHtml(enquiry.createdAt)}</dd></dl><h3>Customer message</h3><p>${escapeHtml(enquiry.message).replace(/\n/g, '<br>')}</p>`,
		}),
	});
	if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
}

type CustomerQuoteNotification = { email: string; name: string; scope: string; amount: number; accountUrl: string };
export async function notifyCustomerQuote(quote: CustomerQuoteNotification): Promise<boolean> {
	const { RESEND_API_KEY, NOTIFICATION_EMAIL_FROM } = process.env;
	if (!RESEND_API_KEY || !NOTIFICATION_EMAIL_FROM || !quote.email) return false;
	try {
		const safeUrl = /^https:\/\//.test(quote.accountUrl) || /^http:\/\/localhost(?::\d+)?\//.test(quote.accountUrl) ? quote.accountUrl : '';
		if (!safeUrl) return false;
		const amount = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(quote.amount);
		const response = await fetch('https://api.resend.com/emails', {
			method: 'POST',
			headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
			signal: AbortSignal.timeout(8_000),
			body: JSON.stringify({
				from: NOTIFICATION_EMAIL_FROM,
				to: [quote.email],
				subject: 'Your TechFixKaro service quote is ready',
				text: `Hello ${quote.name},\n\nYour service quote is ready to review.\n\nIncluded work:\n${quote.scope}\n\nQuote total: ${amount}\n\nSign in to accept the quote or ask us a question: ${safeUrl}\n\nAccepting a quote does not schedule a visit. Our team will contact you to confirm scheduling.`,
				html: `<p>Hello ${escapeHtml(quote.name)},</p><p>Your service quote is ready to review.</p><h3>Included work</h3><p>${escapeHtml(quote.scope).replace(/\n/g, '<br>')}</p><p><strong>Quote total: ${escapeHtml(amount)}</strong></p><p><a href="${escapeHtml(safeUrl)}">Sign in to accept the quote or ask us a question</a></p><p>Accepting a quote does not schedule a visit. Our team will contact you to confirm scheduling.</p>`,
			}),
		});
		if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
		return true;
	} catch (error) {
		console.error('[enquiry-notification] customer quote email failed', error instanceof Error ? error.message : 'Unknown provider error');
		return false;
	}
}

/** Send configured staff notifications without allowing provider errors to undo a saved enquiry. */
export async function notifyNewEnquiry(enquiry: EnquiryNotification): Promise<void> {
	try {
		await sendEmail(enquiry);
	} catch (error) {
		console.error('[enquiry-notification] email notification failed', error instanceof Error ? error.message : 'Unknown provider error');
	}
}
