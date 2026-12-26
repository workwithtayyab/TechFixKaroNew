import type { ActionFunctionArgs } from 'react-router';
import { pool } from '@/lib/db.js';
import { createRateLimiter, clientAddress } from '@/lib/rate-limit.server.js';
import logger from '@/lib/logger.server.js';
import { classifyWithClaude, type ChatTurn } from '@/lib/claude-chat.server.js';

/**
 * Customer service chat endpoint for TechFixKaro.
 *
 * Intent resolution is two-tier:
 *  1. If `ANTHROPIC_API_KEY` is set, Claude classifies the message (with the
 *     recent turns for context) into a structured intent. Natural language,
 *     multi-turn, "do you install CCTV?"-style phrasing all resolve cleanly.
 *  2. Otherwise — or whenever Claude is unavailable or returns something
 *     unusable — a deterministic keyword matcher handles the same intents.
 *
 * Answers themselves stay canned in this file so factual claims (warranty,
 * payment, coverage) never drift, and every DB flow is identical either way.
 */

const noStore = { 'Cache-Control': 'no-store' };
// 30 messages per 10 minutes per caller — enough for a real conversation,
// enough to stop a scripted flood.
const chatLimiter = createRateLimiter({ maxRequests: 30, windowSeconds: 600 });

type Settings = Record<string, string>;

const loadSettings = async (): Promise<Settings> => {
	try {
		const rows = await pool.query<{ key: string; value: string }>('SELECT key, value FROM site_settings');
		return Object.fromEntries(rows.rows.map((row) => [row.key, row.value]));
	} catch {
		return {};
	}
};

const phoneOf = (settings: Settings) => settings.contactPhone || '';
const emailOf = (settings: Settings) => settings.contactEmail || '';
const coverageOf = (settings: Settings) => settings.serviceCoverage || '';

const helpContact = (settings: Settings): string => {
	const phone = phoneOf(settings);
	const email = emailOf(settings);
	if (phone && email) return ` You can also reach us on ${phone} or ${email}.`;
	if (phone) return ` You can also reach us on ${phone}.`;
	return '';
};

// ── Canned, topic-keyed FAQ answers ─────────────────────────────────
const FAQ_ANSWERS: Record<string, (settings: Settings) => string> = {
	warranty: () =>
		'Our warranty covers the work we complete: 90 days on repairs, and a longer warranty on installed systems such as CCTV and access control. If something fails within the warranty period we return at no cost. Exact terms depend on the service — your quote will state the warranty that applies.',
	payment: () =>
		'Advance payment arranged through our team receives a fixed 10% discount on the confirmed service amount. The team confirms the final amount and payment instructions before you pay. Cash after the agreed service is complete has no discount. This website does not collect online payments. Any additional work or parts will be discussed with you and require your approval before proceeding.',
	coverage: (settings) =>
		coverageOf(settings)
			? `We cover ${coverageOf(settings)}. If you are outside that area, mention it in your enquiry and we will confirm availability for your location.`
			: 'We serve the local area. Tell us your city or suburb in the enquiry and we will confirm availability.',
	timing: () =>
		'Small repairs like laptop or network fixes are usually same-day or next-day. Larger jobs such as CCTV or access control installation take a few working days once we know your scope. The appointment step in this chat shows the current visit windows we have open.',
	contact: (settings) =>
		phoneOf(settings)
			? `You can reach us on ${phoneOf(settings)}${emailOf(settings) ? ` or ${emailOf(settings)}` : ''}. Or just send the details here and our team will follow up.`
			: 'Send the details here and our team will follow up, or use the contact form on the site.',
	hours: () =>
		'We work Monday to Saturday during the day and handle scheduled site visits on weekends. The exact visit window is confirmed through the booking step — ask "book a visit" and I will show what is open.',
	about: (settings) =>
		settings.aboutOverview ||
		'TechFixKaro is a technology and security services team covering installation, repair and support for homes and businesses.',
};

const HELP_MESSAGE =
	'I can help with: our services ("what services do you offer"), pricing ("how much for CCTV"), booking a visit ("book a visit"), tracking an enquiry ("my status"), or FAQs about warranty, coverage, payment and timing. What would you like?';

// Service keywords mapped to the exact names in the `services` table (used by
// the deterministic fallback when the LLM is not in play).
const SERVICE_KEYWORDS: [string, string][] = [
	['cctv', 'CCTV Camera Installation'],
	['camera', 'CCTV Camera Installation'],
	['surveillance', 'CCTV Camera Installation'],
	['computer', 'Computer Repair & Maintenance'],
	['desktop', 'Computer Repair & Maintenance'],
	['laptop', 'Laptop Repair Services'],
	['wifi', 'Network & WiFi Setup'],
	['network', 'Network & WiFi Setup'],
	['router', 'Network & WiFi Setup'],
	['data recovery', 'Data Recovery'],
	['recovery', 'Data Recovery'],
	['hard disk', 'Data Recovery'],
	['hdd', 'Data Recovery'],
	['amc', 'IT AMC & Support'],
	['support', 'IT AMC & Support'],
	['maintenance contract', 'IT AMC & Support'],
	['door access', 'Door Access System Installation'],
	['biometric', 'Biometric Attendance Systems'],
	['attendance', 'Biometric Attendance Systems'],
	['security', 'Security System Installation'],
];

type Intent =
	| { type: 'greeting' }
	| { type: 'services' }
	| { type: 'pricing'; serviceName?: string | null }
	| { type: 'create_enquiry'; serviceName: string | null }
	| { type: 'check_status' }
	| { type: 'appointment_windows' }
	| { type: 'faq'; topic: string }
	| { type: 'help' };

function detectService(lower: string): string | null {
	for (const [keyword, service] of SERVICE_KEYWORDS) {
		if (lower.includes(keyword)) return service;
	}
	return null;
}

/** Deterministic intent matcher — the no-key / fallback path. */
function resolveIntentDeterministic(text: string): Intent {
	const lower = text.toLowerCase();
	const has = (...words: string[]) => words.some((word) => lower.includes(word));

	if (has('my status', 'status of', 'my enquiry', 'my request', 'track my', 'update on my', 'follow up')) {
		return { type: 'check_status' };
	}
	if (has('appointment', 'book a visit', 'visit window', 'schedule a visit', 'when can you come', 'reschedule')) {
		return { type: 'appointment_windows' };
	}
	if (has('how much', 'cost', 'price', 'pricing', 'charge', 'rate', 'quote', 'estimate', 'budget')) {
		const service = detectService(lower);
		return { type: 'pricing', serviceName: service };
	}
	if (has('i want', 'i need', 'i would like', 'book', 'install', 'repair', 'fix', 'setup', 'set up', 'interested in')) {
		const service = detectService(lower);
		return { type: 'create_enquiry', serviceName: service };
	}
	if (has('what services', 'your services', 'services do you', 'what do you offer', 'list of services', 'which services')) {
		return { type: 'services' };
	}
	if (has('warranty', 'guarantee')) return { type: 'faq', topic: 'warranty' };
	if (has('area', 'coverage', 'do you cover', 'near me')) return { type: 'faq', topic: 'coverage' };
	if (has('payment', 'pay', 'cash', 'card', 'upi', 'bank transfer', 'deposit')) return { type: 'faq', topic: 'payment' };
	if (has('how long', 'how soon', 'turnaround', 'when will')) return { type: 'faq', topic: 'timing' };
	if (has('contact', 'phone', 'email us', 'reach you')) return { type: 'faq', topic: 'contact' };
	if (has('open', 'hours', 'working day', 'when are you')) return { type: 'faq', topic: 'hours' };
	if (has('about you', 'about techfixkaro', 'about the company')) return { type: 'faq', topic: 'about' };
	if (has('hello') || lower.trim() === 'hi' || has('good morning', 'good evening')) return { type: 'greeting' };

	return { type: 'help' };
}

/** Claude path: classify, then shape into our internal Intent. */
function shapeFromClaude(cls: { intent: string; faqTopic: string | null; serviceName: string | null }): Intent {
	switch (cls.intent) {
		case 'greeting':
			return { type: 'greeting' };
		case 'services':
			return { type: 'services' };
		case 'pricing':
			return { type: 'pricing', serviceName: cls.serviceName };
		case 'create_enquiry':
			return { type: 'create_enquiry', serviceName: cls.serviceName };
		case 'check_status':
			return { type: 'check_status' };
		case 'appointment_windows':
			return { type: 'appointment_windows' };
		case 'faq':
			return { type: 'faq', topic: cls.faqTopic ?? 'help' };
		default:
			return { type: 'help' };
	}
}

const ok = (response: string, links?: { label: string; href: string }[]) => Response.json({ response, links: links ?? [] }, { headers: noStore });

const serviceSlug = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function action({ request }: ActionFunctionArgs) {
	const ip = clientAddress(request) || 'unknown';
	if (!(await chatLimiter(`chat:${ip}`))) {
		return Response.json({ response: 'Too many messages in a short time. Wait a few minutes and I will be ready again.' }, { status: 429, headers: noStore });
	}

	const parsed: unknown = await request.json().catch(() => null);
	const body = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
	const message = typeof body.message === 'string' ? body.message.trim() : '';

	if (!message || message.length > 2000) {
		return Response.json({ error: 'Send a message between 1 and 2000 characters.' }, { status: 400, headers: noStore });
	}

	let history: ChatTurn[] = [];
	if (Array.isArray(body.history)) {
		history = (body.history as unknown[])
			.filter((turn): turn is ChatTurn =>
				!!turn && typeof turn === 'object' &&
				((turn as ChatTurn).role === 'user' || (turn as ChatTurn).role === 'assistant') &&
				typeof (turn as ChatTurn).content === 'string',
			)
			.map((turn) => ({ role: turn.role, content: turn.content.slice(0, 1000) }))
			.slice(-8);
	}

	// Explicit fields win; the LLM may fill gaps it read from the conversation.
	let customerName = typeof body.customerName === 'string' ? body.customerName.slice(0, 200).trim() : '';
	let customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.toLowerCase().slice(0, 320).trim() : '';

	// No explicit fields: look for a name or email stated inside the message
	// ("my name is John", "use john@example.com for the reply") so multi-turn
	// conversations work on the deterministic path too.
	if (!customerName || !customerEmail) {
		const matchName = message.match(/(?:my name is|i am|im|call me|it's me,?)\s+([A-Za-z][\p{L} '.-]{1,40})/u);
		const matchEmail = message.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
		if (!customerName && matchName && !/^(yes|no|nothing|there|ok|okay|fine|here)$/.test(matchName[1].trim())) {
			customerName = matchName[1].trim().slice(0, 200);
		}
		if (!customerEmail && matchEmail) {
			customerEmail = matchEmail[0].toLowerCase().slice(0, 320);
		}
	}

	try {
		const settings = await loadSettings();

		// ── Intent resolution ──
		let intent: Intent;
		const apiKey = process.env.ANTHROPIC_API_KEY;
		const model = process.env.CHAT_MODEL || 'claude-haiku-5-5';

		if (apiKey) {
			try {
				const serviceNames = (await pool.query<{ name: string }>('SELECT name FROM services WHERE is_active ORDER BY ordering, name')).rows.map((r) => r.name);
				const cls = await classifyWithClaude({ apiKey, model, services: serviceNames, history, message });
				if (cls) {
					if (!customerName && cls.customerName) customerName = cls.customerName;
					if (!customerEmail && cls.customerEmail) customerEmail = cls.customerEmail;
					intent = shapeFromClaude(cls);
				} else {
					intent = resolveIntentDeterministic(message);
				}
			} catch {
				intent = resolveIntentDeterministic(message);
			}
		} else {
			intent = resolveIntentDeterministic(message);
		}

		// ── Dispatch ──
		switch (intent.type) {
			case 'greeting':
				return ok(`Hi${customerName ? ` ${customerName}` : ''}! I am the TechFixKaro assistant. ${HELP_MESSAGE}`);

			case 'help':
				return ok(`I am here to help with TechFixKaro services. ${HELP_MESSAGE}`);

			case 'faq': {
				const builder = FAQ_ANSWERS[intent.topic];
				return ok(builder ? builder(settings) : HELP_MESSAGE);
			}

			case 'services': {
				try {
					const result = await pool.query(
						'SELECT name, description, price_amount, price_type FROM services WHERE is_active ORDER BY ordering, name',
					);
					const rows = result.rows as { name: string; description?: string; price_amount?: number | string | null; price_type?: string }[];
					if (!rows.length) {
						return ok(`Our service list is being updated. Ask me about pricing or send an enquiry and we will get back to you.${helpContact(settings)}`);
					}
					const lines = rows.map((row) => {
						const price =
							row.price_type === 'starting' && Number(row.price_amount) > 0
								? ` — from ₹${Number(row.price_amount).toLocaleString('en-IN')}`
								: row.price_type === 'on_request'
									? ' — contact for pricing'
									: '';
						return `• ${row.name}${row.description ? ` — ${row.description}` : ''}${price}`;
					});
					return ok(`Here is what we offer:\n${lines.join('\n')}\n\nTell me which one you need and I will help you book it.`, rows.map((row) => ({ label: row.name, href: `/services/${serviceSlug(row.name)}` })));
				} catch {
					return ok('Our services include CCTV camera installation, computer and laptop repair, network and WiFi setup, data recovery, IT support contracts, door access and biometric systems.');
				}
			}

			case 'pricing': {
				const coverage = coverageOf(settings) ? ` We cover ${coverageOf(settings).toLowerCase()}.` : '';
				const serviceName = intent.serviceName ?? detectService(message.toLowerCase());
				if (serviceName) {
					try {
						const result = await pool.query<{ name: string; price_amount: number | string | null; price_type: string }>(
							'SELECT name, price_amount, price_type FROM services WHERE is_active AND LOWER(name) = LOWER($1) LIMIT 1', [serviceName],
						);
						const service = result.rows[0];
						if (service) {
							const price = service.price_type === 'starting' && Number(service.price_amount) > 0 ? `Starting at ₹${Number(service.price_amount).toLocaleString('en-IN')}.` : service.price_type === 'on_request' ? 'Pricing is confirmed after we understand the job.' : 'Please contact us for current pricing.';
							return ok(`${service.name}: ${price}${coverage} View the service details below.`, [{ label: `View ${service.name}`, href: `/services/${serviceSlug(service.name)}` }]);
						}
					} catch { /* Continue with the general pricing answer. */ }
				}
				return ok(
					`Pricing depends on the service and the size of the job.${coverage} Ask me "how much for CCTV installation" (or another service) and I will create an enquiry — our team then sends you an exact quote. You can also see "from" prices when you ask "what services do you offer".`,
				);
			}

			case 'appointment_windows': {
				try {
					const result = await pool.query(
						`SELECT w.starts_at, w.ends_at, w.capacity,
						COUNT(e.id) FILTER (WHERE e.appointment_status IN ('requested','confirmed'))::int AS reserved
						FROM appointment_windows w
						LEFT JOIN enquiries e ON e.appointment_window_id = w.id AND e.appointment_status IN ('requested','confirmed')
						WHERE w.is_active AND w.starts_at > NOW()
						GROUP BY w.id
						HAVING COUNT(e.id) FILTER (WHERE e.appointment_status IN ('requested','confirmed')) < w.capacity
						ORDER BY w.starts_at
						LIMIT 5`,
					);
					const windows = result.rows as { starts_at: string; ends_at: string; reserved: number; capacity: number }[];
					if (!windows.length) {
						return ok('No visit windows are open right now. Send an enquiry with the work you need and a contact number — our team will confirm a suitable visit time with you.');
					}
					const lines = windows.map((w) => {
						const day = new Date(w.starts_at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
						const start = new Date(w.starts_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
						const end = new Date(w.ends_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
						const spots = Math.max(0, Number(w.capacity) - Number(w.reserved));
						return `• ${day}, ${start}–${end} (${spots} spot${spots === 1 ? '' : 's'} left)`;
					});
					return ok(`Open visit windows:\n${lines.join('\n')}\n\nReply with which slot works and any notes, and our team will confirm it.`);
				} catch {
					return ok('Send an enquiry and our team will confirm a visit window that suits you.');
				}
			}

			case 'check_status': {
				if (!customerEmail) {
					return ok('To look up a request, tell me the email address you used when you enquired and I will check it.');
				}
				try {
					const result = await pool.query(
						`SELECT service_name, status, quote_status, created_at, follow_up_at
						FROM enquiries
						WHERE LOWER(email) = LOWER($1) OR customer_id IN (SELECT id FROM customer_accounts WHERE LOWER(email) = LOWER($1))
						ORDER BY created_at DESC
						LIMIT 5`,
						[customerEmail],
					);
					const rows = result.rows as { service_name: string | null; status: string; quote_status: string; created_at: string; follow_up_at: string | null }[];
					if (!rows.length) {
						return ok(`I could not find any requests for ${customerEmail}. You can create one — tell me the service you need and I will set it up.`);
					}
					const lines = rows.map((row) => {
						const service = row.service_name || 'Service request';
						const quoteNote =
							row.quote_status === 'sent' ? ', quote sent — please reply to accept or ask a question'
								: row.quote_status === 'accepted' ? ', quote accepted'
								: row.quote_status === 'question' ? ', awaiting your answer to a quote question'
								: '';
						const follow = row.follow_up_at ? ` (we will follow up ${new Date(row.follow_up_at).toLocaleDateString('en-GB')})` : '';
						return `• ${service} — ${row.status.replace(/_/g, ' ')}${quoteNote}${follow}, sent ${new Date(row.created_at).toLocaleDateString('en-GB')}`;
					});
					return ok(`Here is the latest on your requests:\n${lines.join('\n')}\n\nFor anything urgent, call ${phoneOf(settings) || 'our team'}.`);
				} catch {
					return ok(`I could not check the status right now. Please call ${phoneOf(settings) || 'our team'} or try again later.`);
				}
			}

			case 'create_enquiry': {
				let serviceLinks: { label: string; href: string }[] = [];
				let servicePriceNote = '';
				if (intent.serviceName) {
					try {
						const service = await pool.query<{ name: string; price_amount: number | string | null; price_type: string }>(
							'SELECT name, price_amount, price_type FROM services WHERE is_active AND LOWER(name) = LOWER($1) LIMIT 1', [intent.serviceName],
						);
						const row = service.rows[0];
						if (row) {
							serviceLinks = [{ label: `View ${row.name}`, href: `/services/${serviceSlug(row.name)}` }];
							servicePriceNote = row.price_type === 'starting' && Number(row.price_amount) > 0 ? ` ${row.name} starts at ₹${Number(row.price_amount).toLocaleString('en-IN')}.` : row.price_type === 'on_request' ? ` ${row.name} pricing is confirmed after we understand the job.` : '';
						}
					} catch { /* The enquiry can still be collected without catalogue details. */ }
				}
				const booking = body.booking && typeof body.booking === 'object' && !Array.isArray(body.booking) ? body.booking as Record<string, unknown> : null;
				if (booking) {
					const name = typeof booking.name === 'string' ? booking.name.trim().slice(0, 200) : '';
					const email = typeof booking.email === 'string' ? booking.email.toLowerCase().trim().slice(0, 320) : '';
					const phone = typeof booking.phone === 'string' ? booking.phone.trim().slice(0, 40) : '';
					const area = typeof booking.area === 'string' ? booking.area.trim().slice(0, 200) : '';
					const preferred = typeof booking.preferred === 'string' ? booking.preferred.trim().slice(0, 120) : '';
					const serviceName = typeof booking.service === 'string' ? booking.service.trim().slice(0, 200) : '';
					if (!booking.consent) return Response.json({ error: 'Please agree to the privacy notice before sending your booking request.' }, { status: 400, headers: noStore });
					if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || phone.length < 7 || !area || !preferred || !serviceName) {
						return Response.json({ error: 'Complete each booking field with a valid name, email, phone, service, area, and preferred time.' }, { status: 400, headers: noStore });
					}
					try {
						const insert = await pool.query<{ id: string }>(
							`INSERT INTO enquiries (name, email, phone, service_name, service_area, preferred_contact_time, message, privacy_consent)
							 VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE) RETURNING id`,
							[name, email, phone, serviceName, area, preferred, `[via guided chat booking] Service: ${serviceName}; area: ${area}; preferred visit: ${preferred}`],
						);
						return ok(`Thanks, ${name}. Your ${serviceName} booking request is sent (reference ${(insert.rows[0] as { id: string }).id}). We will contact you to confirm availability for ${preferred}.`, [{ label: 'View service details', href: `/services/${serviceSlug(serviceName)}` }]);
					} catch (error) {
						logger.error('Guided chat booking insert failed', error instanceof Error ? error : String(error));
						return Response.json({ error: 'We could not save the booking request. Please retry or contact us on WhatsApp.' }, { status: 503, headers: noStore });
					}
				}
				if (!customerName || customerName.length < 2) {
					return ok(`${servicePriceNote} Almost there — tell me your name and I will create the enquiry.`, serviceLinks);
				}
				if (!customerEmail) {
					return ok(`${servicePriceNote} One more detail: what email address should our team use to reply to you?`, serviceLinks);
				}
				if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
					return ok('That email address does not look valid — please send the one our team should use to reach you.');
				}

				let customerId: string | null = null;
				try {
					const existing = await pool.query('SELECT id FROM customer_accounts WHERE LOWER(email) = LOWER($1) LIMIT 1', [customerEmail]);
					customerId = (existing.rows[0] as { id: string } | undefined)?.id ?? null;
				} catch {
					customerId = null;
				}

				try {
					const insert = await pool.query(
						`INSERT INTO enquiries (name, email, phone, service_name, message, privacy_consent, customer_id)
						VALUES ($1, $2, NULL, $3, $4, TRUE, $5)
						RETURNING id, created_at`,
						[customerName, customerEmail, intent.serviceName, `[via chat] ${message.slice(0, 1000)}`, customerId],
					);
					const id = (insert.rows[0] as { id: string }).id;
					logger.info(`Chat enquiry ${id} created for ${customerEmail}`);
					return ok(
						`Done — your ${intent.serviceName ? `${intent.serviceName.toLowerCase()} ` : ''}request is with our team (reference ${id}). They will contact you at ${customerEmail} to confirm details and timing. If you want a visit slot, ask me "book a visit" next.`,
						serviceLinks,
					);
				} catch (error) {
					logger.error('Chat enquiry insert failed', error instanceof Error ? error : String(error));
					return ok(`Something went wrong saving your request. Please call ${phoneOf(settings) || 'our team'} directly, or use the contact form — and we are sorry for the trouble.`);
				}
			}
		}
	} catch (error) {
		logger.error('Chat endpoint failed', error instanceof Error ? error : String(error));
		return Response.json({ response: 'Sorry, I am having trouble right now. Please try again in a moment, or use the contact form.' }, { status: 500, headers: noStore });
	}
}
