/**
 * Claude-powered intent classification for the customer chat.
 *
 * The LLM only classifies: it returns a structured intent (and any
 * name/email the customer shared earlier in the conversation). Answers stay
 * canned in `api.chat.ts` so factual claims — warranty, payment, coverage —
 * never drift, and DB flows are unchanged. If the API is unset, slow or
 * errors, callers fall back to the deterministic matcher.
 */
import logger from '@/lib/logger.server.js';

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2025-06-01';
const CALL_TIMEOUT_MS = 15_000;

export type LlmIntent = {
	intent:
		| 'greeting'
		| 'services'
		| 'pricing'
		| 'create_enquiry'
		| 'check_status'
		| 'appointment_windows'
		| 'faq'
		| 'help';
	faqTopic: 'warranty' | 'payment' | 'coverage' | 'timing' | 'contact' | 'hours' | 'about' | null;
	serviceName: string | null;
	customerName: string | null;
	customerEmail: string | null;
};

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

export const classifyWithClaude = async ({
	apiKey,
	model,
	services,
	history,
	message,
}: {
	apiKey: string;
	model: string;
	services: string[];
	history: ChatTurn[];
	message: string;
}): Promise<LlmIntent | null> => {
	const system = [
		'You are the intent classifier for TechFixKaro\'s customer chat. TechFixKaro is a Mumbai-based technology and security services company. Its services: '
			+ services.join(', '),
		'',
		'Classify the customer\'s latest message (given the recent conversation) into exactly one intent:',
		'- greeting — greetings, thanks, farewells',
		'- services — asking what services the company offers',
		'- pricing — asking about cost without clearly wanting to book',
		'- create_enquiry — the customer wants work done, wants a quote, or wants to book (even vaguely, e.g. "do you install CCTV")',
		'- check_status — asking about the progress of an existing request',
		'- appointment_windows — wants to see or book a visit time',
		'- faq — a general question; set faqTopic to one of: warranty, payment, coverage, timing, contact, hours, about',
		'- help — the message is unclear or asks what the assistant can do',
		'',
		'Extract from the WHOLE conversation (never invent, null when absent):',
		'- service_name: one of the services above if the customer names a specific one, else null',
		'- customer_name: the customer\'s name if they stated it',
		'- customer_email: the customer\'s email if they stated it',
		'',
		'Reply with a single JSON object and nothing else:',
		'{"intent":"...","faqTopic":"...|null","serviceName":"...|null","customerName":"...|null","customerEmail":"...|null"}',
	].join('\n');

	const messages: ChatTurn[] = [
		...history.slice(-8),
		{ role: 'user', content: message },
	];

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), CALL_TIMEOUT_MS);

	try {
		const response = await fetch(ANTHROPIC_API_URL, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'x-api-key': apiKey,
				'anthropic-version': API_VERSION,
			},
			body: JSON.stringify({
				model,
				max_tokens: 300,
				system,
				messages: messages.map((turn) => ({ role: turn.role, content: turn.content.slice(0, 500) })),
			}),
			signal: controller.signal,
		});

		if (!response.ok) {
			logger.warn(`Claude chat classification failed with status ${response.status}`);
			return null;
		}

		const payload = (await response.json()) as {
			content?: { type?: string; text?: string }[];
		};
		const raw = payload.content?.find((block) => block.type === 'text')?.text;
		if (!raw) return null;

		// The model may wrap the JSON in prose despite the instruction — grab the first {...} block.
		const start = raw.indexOf('{');
		const end = raw.lastIndexOf('}');
		if (start === -1 || end <= start) return null;

		const parsed: unknown = JSON.parse(raw.slice(start, end + 1));
		return sanitizeIntent(parsed);
	} catch (error) {
		// Timeout or network failure: callers fall back to the deterministic matcher.
		logger.warn('Claude chat classification unavailable', error instanceof Error ? error.message : String(error));
		return null;
	} finally {
		clearTimeout(timer);
	}
};

const INTENTS = new Set([
	'greeting',
	'services',
	'pricing',
	'create_enquiry',
	'check_status',
	'appointment_windows',
	'faq',
	'help',
]);

const FAQ_TOPICS = new Set(['warranty', 'payment', 'coverage', 'timing', 'contact', 'hours', 'about']);

function sanitizeIntent(value: unknown): LlmIntent | null {
	if (!value || typeof value !== 'object') return null;
	const record = value as Record<string, unknown>;
	const intent = record.intent;
	if (typeof intent !== 'string' || !INTENTS.has(intent)) return null;

	const faqTopic =
		record.faqTopic && typeof record.faqTopic === 'string' && FAQ_TOPICS.has(record.faqTopic)
			? (record.faqTopic as LlmIntent['faqTopic'])
			: null;

	const textOf = (value: unknown, max: number) =>
		typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

	return {
		intent: intent as LlmIntent['intent'],
		faqTopic,
		serviceName: textOf(record.serviceName, 120),
		customerName: textOf(record.customerName, 200),
		customerEmail: textOf(record.customerEmail, 320),
	};
}