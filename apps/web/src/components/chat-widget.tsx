import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

type Message = {
	id: string;
	role: 'user' | 'assistant';
	content: string;
	fallback?: boolean;
	timestamp: number;
};

type ChatWidgetProps = {
	customerName?: string;
	customerEmail?: string;
};

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Floating AI chat widget for customer service on TechFixKaro.
 *
 * Talks to `POST /api/chat`. Open/closed state persists per visitor so
 * returning visitors don't get a forced-open chat.
 */
export function ChatWidget({ customerName, customerEmail }: ChatWidgetProps) {
	const [messages, setMessages] = useState<Message[]>([]);
	const [input, setInput] = useState('');
	const [isLoading, setIsLoading] = useState(false);
	// SSR-safe default: first render assumes "open" (the common case for a new
	// visitor); the mount effect below corrects it from sessionStorage.
	const [isOpen, setIsOpen] = useState(false);
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const bottomRef = useRef<HTMLDivElement>(null);

	// Restore the visitor's remembered open/closed state (client-only).
	// On first visit, keep it closed (user must click to open).
	// Only open if sessionStorage explicitly says '1' (previously opened).
	useEffect(() => {
		try {
			const stored = sessionStorage.getItem('tfk-chat-open');
			// null = first visit (keep closed), '1' = was open, '0' = was closed
			setIsOpen(stored === '1');
		} catch {
			setIsOpen(false);
		}
	}, []);

	// Welcome message on first open
	useEffect(() => {
		if (isOpen && messages.length === 0) {
			setMessages([{
				id: 'welcome',
				role: 'assistant',
				content:
					"Hi! I'm the TechFixKaro assistant. I can answer questions about our services, pricing, hours and coverage — or help you send an enquiry right away. How can I help?",
				timestamp: Date.now(),
			}]);
		}
	}, [isOpen, messages.length]);

	// Auto-scroll to newest message
	useEffect(() => {
		bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
	}, [messages, isLoading]);

	// Remember open/closed across page loads
	useEffect(() => {
		try {
			if (isOpen) {
				sessionStorage.removeItem('tfk-chat-open');
			} else {
				sessionStorage.setItem('tfk-chat-open', '0');
			}
		} catch {
			// Private mode: widget still works, just doesn't remember
		}
	}, [isOpen]);

	useEffect(() => {
		if (isOpen) {
			inputRef.current?.focus();
		}
	}, [isOpen]);

	const toggle = () => setIsOpen((prev) => !prev);

	const submit = async (text: string) => {
		const trimmed = text.trim();
		if (!trimmed || isLoading) return;

		setMessages((prev) => [...prev, { id: newId(), role: 'user', content: trimmed, timestamp: Date.now() }]);
		setInput('');
		setIsLoading(true);

		try {
			const res = await fetch('/api/chat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					message: trimmed,
					customerName: customerName ?? '',
					customerEmail: customerEmail ?? '',
					// Last few turns so the server can use them as context
					history: messages.slice(-6).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content })),
				}),
			});
			const data = await res.json();

			if (data.response) {
				setMessages((prev) => [
					...prev,
					{ id: newId(), role: 'assistant', content: data.response, timestamp: Date.now() },
				]);
			} else {
				setMessages((prev) => [
					...prev,
					{ id: newId(), role: 'assistant', content: 'Sorry — I could not process that. Please try again, or use the contact form.', timestamp: Date.now() },
				]);
			}
		} catch {
			setMessages((prev) => [
				...prev,
				{ id: newId(), role: 'assistant', content: "Sorry, I couldn't reach the service. Please try again in a moment.", timestamp: Date.now() },
			]);
		} finally {
			setIsLoading(false);
		}
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			void submit(input);
		}
	};

	const onFormSubmit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		void submit(input);
	};

	if (!isOpen) {
		return (
			<button
				type="button"
				className="chat-fab"
				onClick={toggle}
				aria-label="Open chat with TechFixKaro assistant"
			>
				<ChatBubbleIcon />
			</button>
		);
	}

	return (
		<div className="chat-widget">
			<header className="chat-widget-head">
				<div>
					<strong>TechFixKaro Assistant</strong>
					<small>Typical reply: instantly</small>
				</div>
				<button type="button" className="chat-close" onClick={toggle} aria-label="Close chat">✕</button>
			</header>

			<div className="chat-widget-messages" role="log" aria-live="polite">
				{messages.map((message) => (
					<div key={message.id} className={message.role === 'user' ? 'chat-bubble chat-bubble-user' : 'chat-bubble chat-bubble-bot'}>
						{message.content}
						<time dateTime={new Date(message.timestamp).toISOString()}>{new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
					</div>
				))}
				{isLoading && (
					<div className="chat-bubble chat-bubble-bot chat-typing" aria-label="Assistant is typing">
						<span /><span /><span />
					</div>
				)}
				<div ref={bottomRef} />
			</div>

			<form className="chat-widget-form" onSubmit={onFormSubmit}>
				<textarea
					ref={inputRef}
					value={input}
					onChange={(e) => setInput(e.target.value)}
					onKeyDown={handleKeyDown}
					placeholder="Ask about services, pricing or book a visit…"
					rows={1}
					maxLength={1000}
					aria-label="Message the TechFixKaro assistant"
				/>
				<button type="submit" disabled={isLoading || !input.trim()}>
					{isLoading ? '…' : 'Send'}
				</button>
			</form>
		</div>
	);
}

function ChatBubbleIcon() {
	return (
		<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
			<path d="M21 12a8 8 0 0 1-8 8H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8a8 8 0 0 1 8 8Z" strokeLinecap="round" strokeLinejoin="round" />
			<circle cx="9" cy="12" r="0.8" fill="currentColor" />
			<circle cx="12.5" cy="12" r="0.8" fill="currentColor" />
			<circle cx="16" cy="12" r="0.8" fill="currentColor" />
		</svg>
	);
}

export default ChatWidget;