import { PasswordInput } from '@/components/password-input';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ArrowRight, UserRound } from 'lucide-react';
import { seo } from '@/lib/seo';
import type { Route } from './+types/account';
import { CustomerOrders } from '@/components/customer-orders';

type Customer = { id: string; email: string; full_name: string };
type CustomerRequest = { id: string; service_name: string; status: string; created_at: string; updated_at: string; quote_scope: string | null; quote_amount: string | number | null; quote_status: string; quote_question: string | null; quote_sent_at: string | null; quote_responded_at: string | null; appointment_status: string; appointment_requested_at: string | null; appointment_responded_at: string | null; appointment_note: string | null; appointment_change_kind: string | null; appointment_change_note: string | null; change_visit_starts_at: string | null; change_visit_ends_at: string | null; visit_starts_at: string | null; visit_ends_at: string | null };
type VisitWindow = { id: string; starts_at: string; ends_at: string; capacity: number; spots_left: number };
const statusLabels: Record<string, string> = { new: 'Received', contacted: 'Contacted', scheduled: 'Scheduled', completed: 'Completed', closed: 'Closed' };

export function meta({ matches, location }: Route.MetaArgs) { return seo({ matches, location }, { title: 'Customer Account · TechFixKaro', description: 'Sign in to your TechFixKaro customer account.', noindex: true }); }

function safeReturnPath(value: string | null) {
	return value && value.startsWith('/') && !value.startsWith('//') ? value : null;
}

export default function AccountPage() {
	const [searchParams] = useSearchParams();
	const navigate = useNavigate();
	const returnPath = safeReturnPath(searchParams.get('returnTo'));
	const [user, setUser] = useState<Customer | null>(null);
	const [mode, setMode] = useState<'login' | 'register'>('login');
	const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
	const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
	const [requests, setRequests] = useState<CustomerRequest[]>([]);
	const [requestsLoading, setRequestsLoading] = useState(false);
	const [requestsError, setRequestsError] = useState('');
	const [quoteBusyId, setQuoteBusyId] = useState('');
	const [quoteFeedback, setQuoteFeedback] = useState<Record<string, string>>({});
	const [quoteErrors, setQuoteErrors] = useState<Record<string, string>>({});
	const [questionDrafts, setQuestionDrafts] = useState<Record<string, string>>({});
	const [visitWindows, setVisitWindows] = useState<Record<string, VisitWindow[]>>({});
	const [visitWindowsLoading, setVisitWindowsLoading] = useState<Record<string, boolean>>({});
	const [selectedWindows, setSelectedWindows] = useState<Record<string, string>>({});
	const [appointmentNotes, setAppointmentNotes] = useState<Record<string, string>>({});
	const [appointmentChangeModes, setAppointmentChangeModes] = useState<Record<string, 'cancel' | 'reschedule' | undefined>>({});

	useEffect(() => {
		let active = true;
		fetch('/api/auth/customer/me', { credentials: 'same-origin' }).then(async (response) => {
			if (response.ok) {
				const data = await response.json();
				if (active) setUser(data.user);
			}
		}).catch(() => {});
		return () => { active = false; };
	}, []);

	useEffect(() => {
		if (!user) { setRequests([]); setRequestsError(''); return; }
		let active = true;
		setRequestsLoading(true); setRequestsError('');
		fetch('/api/auth/customer/requests', { credentials: 'same-origin' }).then(async (response) => {
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not load your requests.');
			if (active) setRequests(Array.isArray(data.requests) ? data.requests : []);
		}).catch((loadError: unknown) => {
			if (active) setRequestsError(loadError instanceof Error ? loadError.message : 'Could not load your requests.');
		}).finally(() => { if (active) setRequestsLoading(false); });
		return () => { active = false; };
	}, [user]);

	useEffect(() => {
		if (user && returnPath) navigate(returnPath, { replace: true });
	}, [user, returnPath, navigate]);

	const submit = async (event: FormEvent) => {
		event.preventDefault(); setBusy(true); setError(''); setMessage('');
		try {
			const response = await fetch(`/api/auth/customer/${mode === 'register' ? 'register' : 'login'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ fullName: name, email, password }) });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) { setError(data.error || 'Account sign-in failed. Please try again.'); return; }
			setUser(data.user); setPassword(''); setMessage(mode === 'register' ? 'Your account is ready.' : 'You are signed in.');
		} catch { setError('Could not reach the account service. Try again.'); } finally { setBusy(false); }
	};

	const logout = async () => { setBusy(true); try { await fetch('/api/auth/customer/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: '{}' }); setUser(null); setRequests([]); setMessage('You are signed out.'); } finally { setBusy(false); } };
	const refreshRequests = () => {
		if (!user) return;
		setRequestsLoading(true); setRequestsError('');
		fetch('/api/auth/customer/requests', { credentials: 'same-origin' }).then(async (response) => {
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not load your requests.');
			setRequests(Array.isArray(data.requests) ? data.requests : []);
		}).catch((loadError: unknown) => setRequestsError(loadError instanceof Error ? loadError.message : 'Could not load your requests.')).finally(() => setRequestsLoading(false));
	};
	const respondToQuote = async (request: CustomerRequest, responseType: 'accepted' | 'question') => {
		const question = questionDrafts[request.id]?.trim() ?? '';
		if (responseType === 'question' && question.length < 3) { setQuoteErrors((current) => ({ ...current, [request.id]: 'Write a question of at least 3 characters.' })); return; }
		setQuoteBusyId(request.id); setQuoteErrors((current) => ({ ...current, [request.id]: '' })); setQuoteFeedback((current) => ({ ...current, [request.id]: '' }));
		try {
			const result = await fetch('/api/auth/customer/quote-response', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ enquiryId: request.id, response: responseType, question }) });
			const data = await result.json().catch(() => ({}));
			if (!result.ok) throw new Error(data.error || 'Could not save your response.');
			const updatedStatus = responseType === 'accepted' ? 'accepted' : 'question';
			setRequests((current) => current.map((item) => item.id === request.id ? { ...item, quote_status: updatedStatus, quote_question: responseType === 'question' ? question : null, quote_responded_at: new Date().toISOString() } : item));
			setQuoteFeedback((current) => ({ ...current, [request.id]: responseType === 'accepted' ? 'Quote accepted. Our team will contact you to confirm scheduling.' : 'Question sent. Our team will follow up.' }));
			if (responseType === 'question') setQuestionDrafts((current) => ({ ...current, [request.id]: '' }));
		} catch (responseError) { setQuoteErrors((current) => ({ ...current, [request.id]: responseError instanceof Error ? responseError.message : 'Could not save your response.' })); }
		finally { setQuoteBusyId(''); }
	};
	const formatDate = (value: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value));
	const showVisitWindows = async (request: CustomerRequest) => {
		setVisitWindowsLoading((current) => ({ ...current, [request.id]: true }));
		setQuoteErrors((current) => ({ ...current, [request.id]: '' }));
		try {
			const response = await fetch(`/api/auth/customer/visit-windows?enquiryId=${encodeURIComponent(request.id)}`, { credentials: 'same-origin' });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not load visit windows.');
			setVisitWindows((current) => ({ ...current, [request.id]: Array.isArray(data.windows) ? data.windows : [] }));
		} catch (loadError) { setQuoteErrors((current) => ({ ...current, [request.id]: loadError instanceof Error ? loadError.message : 'Could not load visit windows.' })); }
		finally { setVisitWindowsLoading((current) => ({ ...current, [request.id]: false })); }
	};
	const requestVisitWindow = async (request: CustomerRequest) => {
		const windowId = selectedWindows[request.id];
		if (!windowId) { setQuoteErrors((current) => ({ ...current, [request.id]: 'Choose a visit window first.' })); return; }
		setQuoteBusyId(request.id); setQuoteErrors((current) => ({ ...current, [request.id]: '' })); setQuoteFeedback((current) => ({ ...current, [request.id]: '' }));
		try {
			const response = await fetch('/api/auth/customer/appointment-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ enquiryId: request.id, windowId, note: appointmentNotes[request.id] ?? '' }) });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not request this visit window.');
			const window = visitWindows[request.id]?.find((item) => item.id === windowId);
			setRequests((current) => current.map((item) => item.id === request.id ? { ...item, appointment_status: 'requested', appointment_requested_at: new Date().toISOString(), appointment_responded_at: null, appointment_note: appointmentNotes[request.id] || null, visit_starts_at: window?.starts_at ?? null, visit_ends_at: window?.ends_at ?? null } : item));
			setQuoteFeedback((current) => ({ ...current, [request.id]: 'Visit window requested. It is not confirmed until the team approves it.' }));
		} catch (requestError) { setQuoteErrors((current) => ({ ...current, [request.id]: requestError instanceof Error ? requestError.message : 'Could not request this visit window.' })); }
		finally { setQuoteBusyId(''); }
	};
	const requestAppointmentChange = async (request: CustomerRequest, kind: 'cancel' | 'reschedule') => {
		const windowId = kind === 'reschedule' ? selectedWindows[request.id] : null;
		if (kind === 'reschedule' && !windowId) { setQuoteErrors((current) => ({ ...current, [request.id]: 'Choose a replacement visit window first.' })); return; }
		setQuoteBusyId(request.id); setQuoteErrors((current) => ({ ...current, [request.id]: '' })); setQuoteFeedback((current) => ({ ...current, [request.id]: '' }));
		try {
			const response = await fetch('/api/auth/customer/appointment-change', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ enquiryId: request.id, kind, windowId, note: appointmentNotes[request.id] ?? '' }) });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not request this appointment change.');
			setRequests((current) => current.map((item) => item.id === request.id ? { ...item, appointment_change_kind: kind, appointment_change_note: appointmentNotes[request.id] || null, change_visit_starts_at: data.starts_at, change_visit_ends_at: data.ends_at } : item));
			setAppointmentChangeModes((current) => ({ ...current, [request.id]: undefined }));
			setQuoteFeedback((current) => ({ ...current, [request.id]: 'Change request sent. Your current confirmed visit stays in place until the team reviews it.' }));
		} catch (changeError) { setQuoteErrors((current) => ({ ...current, [request.id]: changeError instanceof Error ? changeError.message : 'Could not request this appointment change.' })); }
		finally { setQuoteBusyId(''); }
	};

	return <main className="market-page account-page">
		<div className={user ? 'account-dashboard' : 'account-dashboard account-dashboard-single'}>
			<section className="account-card">
				<div className="account-icon"><UserRound size={22}/></div>
				{user ? <><p className="market-eyebrow">CUSTOMER ACCOUNT</p><h1>Welcome, {user.full_name.split(' ')[0]}</h1><p className="account-intro">Signed in as {user.email}</p><Link className="market-primary-link" to="/cart">Review your cart <ArrowRight size={17}/></Link><button type="button" className="market-text-button" onClick={() => void logout()} disabled={busy}>Sign out</button></> : <><p className="market-eyebrow">CUSTOMER ACCOUNT</p><h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1><p className="account-intro">Create an account to place service orders and track their status.</p><form onSubmit={submit} className="account-form">{mode === 'register' && <label>Full name<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={160} required/></label>}<label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required/></label><div className="account-password-field"><label htmlFor="customer-password">Password</label><PasswordInput id="customer-password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={mode === 'register' ? 12 : 1} maxLength={1024} required/>{mode === 'register' && <small>Use at least 12 characters.</small>}</div><button className="market-primary-link" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'} <ArrowRight size={17}/></button></form><button type="button" className="market-text-button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setMessage(''); }}>{mode === 'login' ? 'New to TechFixKaro? Create an account' : 'Already have an account? Sign in'}</button>{error && <p className="market-error" role="alert">{error}</p>}{message && <p className="market-success" role="status">{message}</p>}</>}
			</section>
			{user && <section className="account-requests-card" aria-labelledby="account-requests-title">
				<div className="account-requests-heading"><div><p className="market-eyebrow">YOUR SERVICE HISTORY</p><h2 id="account-requests-title">Service requests</h2></div><span>{requests.length} {requests.length === 1 ? 'request' : 'requests'}</span></div>
				{requestsLoading ? <p className="account-request-state" role="status">Loading your requests…</p> : requestsError ? <div className="account-request-state"><p className="market-error" role="alert">{requestsError}</p><button type="button" className="market-text-button" onClick={refreshRequests}>Try again</button></div> : requests.length === 0 ? <div className="account-request-state"><p>No requests are linked to this account yet.</p><small>Sign in before submitting a service request to see its updates.</small><Link className="account-browse-link" to="/services">Browse services <ArrowRight size={15}/></Link></div> : <ul className="account-request-list">{requests.map((request) => <li key={request.id}><div className="account-request-top"><div><strong>{request.service_name}</strong><small>Request {request.id.slice(0, 8).toUpperCase()}</small></div><span className={`account-status account-status-${request.status}`}>{statusLabels[request.status] ?? 'In progress'}</span></div><div className="account-request-dates"><span>Received {formatDate(request.created_at)}</span><span>Updated {formatDate(request.updated_at)}</span></div>
					{request.quote_status !== 'none' && request.quote_status !== 'draft' && <section className="account-quote" aria-label="Service quote"><div className="account-quote-heading"><div><p className="market-eyebrow">SERVICE QUOTE</p><h3>{new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(request.quote_amount ?? 0))}</h3></div><span className={`account-quote-status account-quote-${request.quote_status}`}>{request.quote_status === 'sent' ? 'Needs your response' : request.quote_status === 'accepted' ? 'Accepted' : 'Question sent'}</span></div><h4>Included work</h4><p className="account-quote-scope">{request.quote_scope}</p>{request.quote_status === 'question' && request.quote_question && <div className="account-quote-question"><strong>Your question</strong><p>{request.quote_question}</p></div>}{request.quote_status === 'sent' ? <div className="account-quote-actions"><button type="button" className="market-primary-link" disabled={quoteBusyId === request.id} onClick={() => void respondToQuote(request, 'accepted')}>{quoteBusyId === request.id ? 'Saving…' : 'Accept quote'}</button><label>Ask a question<textarea value={questionDrafts[request.id] ?? ''} onChange={(event) => setQuestionDrafts((current) => ({ ...current, [request.id]: event.target.value.slice(0, 2000) }))} rows={2} maxLength={2000} placeholder="Ask about the included work or price"/></label><button type="button" className="market-text-button" disabled={quoteBusyId === request.id} onClick={() => void respondToQuote(request, 'question')}>Send question</button></div> : request.quote_status === 'accepted' ? <p className="account-quote-note">Your acceptance does not book a visit. The team will contact you to confirm a schedule.</p> : <p className="account-quote-note">The team will review your question and follow up. You can respond after they send an updated quote.</p>}{quoteErrors[request.id] && <p className="market-error" role="alert">{quoteErrors[request.id]}</p>}{quoteFeedback[request.id] && <p className="market-success" role="status">{quoteFeedback[request.id]}</p>}</section>}
					{request.quote_status === 'accepted' && <section className="account-appointment" aria-label="Visit scheduling">
						<div className="account-appointment-heading"><div><p className="market-eyebrow">VISIT SCHEDULING</p><h3>{request.appointment_status === 'confirmed' ? 'Visit confirmed' : request.appointment_status === 'requested' ? 'Approval pending' : request.appointment_status === 'cancelled' ? 'Visit cancelled' : request.appointment_status === 'declined' ? 'Choose another time' : 'Choose a visit window'}</h3></div>{request.appointment_status === 'confirmed' && <span className="account-appointment-badge confirmed">Confirmed</span>}{request.appointment_status === 'requested' && <span className="account-appointment-badge pending">Pending approval</span>}</div>
						{request.appointment_change_kind ? <><p className="account-appointment-note">Your {request.appointment_change_kind === 'cancel' ? 'cancellation' : 'rescheduling'} request is waiting for staff approval. Your current confirmed visit remains in place until the team responds.</p>{request.appointment_change_kind === 'reschedule' && request.change_visit_starts_at && request.change_visit_ends_at && <p className="account-appointment-slot">Requested replacement: {formatDate(request.change_visit_starts_at)} – {new Intl.DateTimeFormat('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(request.change_visit_ends_at))}</p>}</> : request.appointment_status === 'confirmed' && request.visit_starts_at && request.visit_ends_at ? <><p className="account-appointment-slot">{formatDate(request.visit_starts_at)} – {new Intl.DateTimeFormat('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(request.visit_ends_at))}</p><p className="account-appointment-note">Request a change below. Your confirmed visit stays booked until staff approves the request.</p><div className="account-appointment-picker"><button type="button" className="market-text-button" disabled={quoteBusyId === request.id} onClick={() => void requestAppointmentChange(request, 'cancel')}>{quoteBusyId === request.id ? 'Sending…' : 'Request cancellation'}</button><button type="button" className="market-text-button" onClick={() => { setAppointmentChangeModes((current) => ({ ...current, [request.id]: 'reschedule' })); void showVisitWindows(request); }}>Request rescheduling</button></div>{appointmentChangeModes[request.id] === 'reschedule' && <div className="account-appointment-picker">{visitWindowsLoading[request.id] ? <p className="account-appointment-note">Loading replacement times…</p> : <><label>Replacement visit window<select value={selectedWindows[request.id] ?? ''} onChange={(event) => setSelectedWindows((current) => ({ ...current, [request.id]: event.target.value }))}><option value="">Choose a time</option>{(visitWindows[request.id] ?? []).map((window) => <option key={window.id} value={window.id}>{formatDate(window.starts_at)} – {new Intl.DateTimeFormat('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(window.ends_at))}</option>)}</select></label><label>Note for the team (optional)<textarea rows={2} maxLength={500} value={appointmentNotes[request.id] ?? ''} onChange={(event) => setAppointmentNotes((current) => ({ ...current, [request.id]: event.target.value }))} placeholder="Why do you need to change the time?"/></label><button type="button" className="market-primary-link" disabled={quoteBusyId === request.id || !selectedWindows[request.id]} onClick={() => void requestAppointmentChange(request, 'reschedule')}>{quoteBusyId === request.id ? 'Sending…' : 'Send rescheduling request'}</button></>}</div>}</> : request.appointment_status === 'requested' ? <><p className="account-appointment-note">This time is awaiting staff approval. We’ll confirm it here after the team reviews your request.</p>{request.visit_starts_at && request.visit_ends_at && <p className="account-appointment-slot">Requested: {formatDate(request.visit_starts_at)} – {new Intl.DateTimeFormat('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(request.visit_ends_at))}</p>}</> : <><p className="account-appointment-note">Choose a listed time that works for you. The visit is booked only after the team approves your request.</p>{request.appointment_status === 'declined' && <p className="account-appointment-declined">The previous time could not be approved. Please select another available window.</p>}{!visitWindows[request.id] && <button type="button" className="market-primary-link" disabled={visitWindowsLoading[request.id]} onClick={() => void showVisitWindows(request)}>{visitWindowsLoading[request.id] ? 'Loading times…' : 'Show available visit windows'} <ArrowRight size={16}/></button>}{visitWindows[request.id] && (visitWindows[request.id].length ? <div className="account-appointment-picker"><label>Available visit windows<select value={selectedWindows[request.id] ?? ''} onChange={(event) => setSelectedWindows((current) => ({ ...current, [request.id]: event.target.value }))}><option value="">Choose a time</option>{visitWindows[request.id].map((window) => <option key={window.id} value={window.id}>{formatDate(window.starts_at)} – {new Intl.DateTimeFormat('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(window.ends_at))}</option>)}</select></label><label>Note for the team (optional)<textarea rows={2} maxLength={500} value={appointmentNotes[request.id] ?? ''} onChange={(event) => setAppointmentNotes((current) => ({ ...current, [request.id]: event.target.value }))} placeholder="Share access details or a timing note"/></label><button type="button" className="market-primary-link" disabled={quoteBusyId === request.id || !selectedWindows[request.id]} onClick={() => void requestVisitWindow(request)}>{quoteBusyId === request.id ? 'Requesting…' : 'Request this window'}</button><button type="button" className="market-text-button" onClick={() => void showVisitWindows(request)}>Refresh available times</button></div> : <p className="account-appointment-note">There are no available visit windows right now. Please check again later or contact the team.</p>)}</>}{quoteErrors[request.id] && <p className="market-error" role="alert">{quoteErrors[request.id]}</p>}{quoteFeedback[request.id] && <p className="market-success" role="status">{quoteFeedback[request.id]}</p>}
					</section>}
					</li>)}</ul>}
			</section>}
			{user && <CustomerOrders />}
		</div>
	</main>;
}
