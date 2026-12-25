import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { DEFAULT_SETTINGS } from '@/lib/site-settings';
import { whatsappUrl } from '@/lib/contact-links';

type ChatLink = { label: string; href: string };
type Message = { id: string; role: 'user' | 'assistant'; content: string; timestamp: number; links?: ChatLink[]; failed?: boolean; retryText?: string };
type ChatWidgetProps = { customerName?: string; customerEmail?: string };
type Booking = { service: string; area: string; preferred: string; name: string; email: string; phone: string; consent: boolean };

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const quickReplies = [
	{ label: 'Services', text: 'What services do you offer?' },
	{ label: 'Pricing', text: 'Show service pricing' },
	{ label: 'Book a visit', text: '' },
	{ label: 'Coverage', text: 'What areas do you cover?' },
	{ label: 'Contact support', text: '' },
];
const displayTime = (timestamp: number) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(timestamp));

/** Floating customer support chat for TechFixKaro. */
export function ChatWidget({ customerName, customerEmail }: ChatWidgetProps) {
	const [messages, setMessages] = useState<Message[]>([]);
	const [input, setInput] = useState('');
	const [isLoading, setIsLoading] = useState(false);
	const [isOpen, setIsOpen] = useState(false);
	const [showBooking, setShowBooking] = useState(false);
	const [booking, setBooking] = useState<Booking>({ service: '', area: '', preferred: '', name: customerName ?? '', email: customerEmail ?? '', phone: '', consent: false });
	const [bookingError, setBookingError] = useState('');
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const bottomRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		try { setIsOpen(sessionStorage.getItem('tfk-chat-open') === '1'); } catch { setIsOpen(false); }
	}, []);

	useEffect(() => {
		if (isOpen && messages.length === 0) setMessages([{ id: 'welcome', role: 'assistant', content: "Hi! I'm the TechFixKaro assistant. I can help with services, prices, coverage, and booking a visit. What can I help you with?", timestamp: Date.now() }]);
	}, [isOpen, messages.length]);

	useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, isLoading, showBooking]);
	useEffect(() => { try { if (isOpen) sessionStorage.setItem('tfk-chat-open', '1'); else sessionStorage.setItem('tfk-chat-open', '0'); } catch { /* Chat remains usable without storage. */ } }, [isOpen]);
	useEffect(() => { if (isOpen) inputRef.current?.focus(); }, [isOpen]);

	const sendRequest = async (body: Record<string, unknown>, visibleText: string) => {
		const userMessage: Message = { id: newId(), role: 'user', content: visibleText, timestamp: Date.now() };
		setMessages((prev) => [...prev, userMessage]);
		setIsLoading(true);
		try {
			const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })) }) });
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'The chat service is temporarily unavailable.');
			setMessages((prev) => [...prev, { id: newId(), role: 'assistant', content: typeof data.response === 'string' ? data.response : 'I could not process that. Please try again.', timestamp: Date.now(), links: Array.isArray(data.links) ? data.links : [] }]);
			return true;
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'The chat service is temporarily unavailable.';
			setMessages((prev) => [...prev, { id: newId(), role: 'assistant', content: `${reason} You can retry or contact our team on WhatsApp.`, timestamp: Date.now(), failed: true, retryText: visibleText }]);
			return false;
		} finally { setIsLoading(false); }
	};

	const submit = async (text: string) => {
		const trimmed = text.trim();
		if (!trimmed || isLoading) return;
		setInput('');
		await sendRequest({ message: trimmed, customerName: customerName ?? '', customerEmail: customerEmail ?? '' }, trimmed);
	};

	const submitBooking = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setBookingError('');
		if (!booking.consent) { setBookingError('Please agree to the privacy notice before sending your request.'); return; }
		const summary = `Booking request: ${booking.service}, ${booking.area}, preferred ${booking.preferred}`;
		const sent = await sendRequest({ message: summary, booking }, summary);
		if (sent) { setShowBooking(false); setBooking((current) => ({ ...current, service: '', area: '', preferred: '', phone: '', consent: false })); }
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void submit(input); } };
	const openWhatsApp = () => window.open(whatsappUrl({ phone: DEFAULT_SETTINGS.contactPhone, text: 'Hi TechFixKaro, I need help with a service booking.' }), '_blank', 'noopener,noreferrer');
	const toggle = () => setIsOpen((prev) => !prev);

	if (!isOpen) return <button type="button" className="chat-fab" onClick={toggle} aria-label="Open chat with TechFixKaro assistant"><ChatBubbleIcon /></button>;

	return <section className="chat-widget" aria-label="TechFixKaro customer support chat">
		<header className="chat-widget-head">
			<div className="chat-head-copy"><strong>TechFixKaro Assistant</strong><small><span className="chat-online-dot" /> Online · usually replies instantly</small></div>
			<button type="button" className="chat-close" onClick={toggle} aria-label="Close chat">✕</button>
		</header>
		<div className="chat-widget-messages" role="log" aria-live="polite">
			{messages.map((message) => <div key={message.id} className={message.role === 'user' ? 'chat-bubble chat-bubble-user' : 'chat-bubble chat-bubble-bot'}>
				{message.content}
				{message.links?.length ? <div className="chat-service-links">{message.links.map((link) => <a href={link.href} key={`${link.href}-${link.label}`}>{link.label} ↗</a>)}</div> : null}
				<time dateTime={new Date(message.timestamp).toISOString()}>{displayTime(message.timestamp)}</time>
				{message.failed && message.retryText && <button type="button" className="chat-retry" disabled={isLoading} onClick={() => void submit(message.retryText!)}>Retry message</button>}
			</div>)}
			{isLoading && <div className="chat-bubble chat-bubble-bot chat-typing" aria-label="Assistant is typing"><span /><span /><span /></div>}
			<div ref={bottomRef} />
		</div>
		{!showBooking && <nav className="chat-quick-replies" aria-label="Suggested questions">
			{quickReplies.map((reply) => <button key={reply.label} type="button" onClick={() => reply.label === 'Book a visit' ? setShowBooking(true) : reply.label === 'Contact support' ? openWhatsApp() : void submit(reply.text)}>{reply.label}</button>)}
		</nav>}
		{showBooking && <form className="chat-booking-form" onSubmit={submitBooking}>
			<div className="chat-booking-heading"><strong>Request a visit</strong><button type="button" className="chat-booking-close" onClick={() => { setShowBooking(false); setBookingError(''); }} aria-label="Cancel booking">✕</button></div>
			<div className="chat-booking-grid">
				<label>Service<input required value={booking.service} onChange={(event) => setBooking({ ...booking, service: event.target.value })} placeholder="e.g. CCTV installation" /></label>
				<label>Area / postcode<input required value={booking.area} onChange={(event) => setBooking({ ...booking, area: event.target.value })} placeholder="Your locality" /></label>
				<label>Preferred date and time<input required value={booking.preferred} onChange={(event) => setBooking({ ...booking, preferred: event.target.value })} placeholder="e.g. 12 Jan, morning" /></label>
				<label>Your name<input required minLength={2} value={booking.name} onChange={(event) => setBooking({ ...booking, name: event.target.value })} autoComplete="name" /></label>
				<label>Email<input type="email" required value={booking.email} onChange={(event) => setBooking({ ...booking, email: event.target.value })} autoComplete="email" /></label>
				<label>Phone<input type="tel" required minLength={7} value={booking.phone} onChange={(event) => setBooking({ ...booking, phone: event.target.value })} autoComplete="tel" /></label>
			</div>
			<label className="chat-privacy"><input type="checkbox" checked={booking.consent} onChange={(event) => setBooking({ ...booking, consent: event.target.checked })} /> I agree that Tecelix Solutions may use these details to respond to this service request. See our <a href="/privacy" target="_blank" rel="noreferrer">privacy notice</a>.</label>
			{bookingError && <p className="chat-booking-error" role="alert">{bookingError}</p>}
			<button className="chat-booking-submit" type="submit" disabled={isLoading}>{isLoading ? 'Sending…' : 'Send booking request'}</button>
		</form>}
		{!showBooking && <form className="chat-widget-form" onSubmit={(event) => { event.preventDefault(); void submit(input); }}>
			<textarea ref={inputRef} value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={handleKeyDown} placeholder="Ask about services, prices or coverage…" rows={1} maxLength={1000} aria-label="Message the TechFixKaro assistant" />
			<button type="submit" disabled={isLoading || !input.trim()}>{isLoading ? '…' : 'Send'}</button>
		</form>}
		<div className="chat-widget-footer"><span>We use your details only to respond to your request.</span><button type="button" onClick={openWhatsApp}>WhatsApp support</button></div>
	</section>;
}

function ChatBubbleIcon() { return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8a8 8 0 0 1 8 8Z" strokeLinecap="round" strokeLinejoin="round" /><circle cx="9" cy="12" r="0.8" fill="currentColor" /><circle cx="12.5" cy="12" r="0.8" fill="currentColor" /><circle cx="16" cy="12" r="0.8" fill="currentColor" /></svg>; }

export default ChatWidget;
