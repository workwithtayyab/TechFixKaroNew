import { useState, useEffect, useMemo, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { AdminDialog } from './admin-dialog';

type Activity = { action: string; details: { from?: string | null; to?: string | null; response?: string | null }; created_at: string; actor_email: string | null };
type Enquiry = {
	id: string; name: string; email: string | null; phone: string | null; service_name: string | null; service_area: string | null;
	preferred_contact_method: string | null; preferred_contact_time: string | null; message: string;
	privacy_consent: boolean; handled: boolean; status: string; assigned_to: string | null;
	assigned_email: string | null; follow_up_at: string | null; created_at: string; activity: Activity[];
	customer_id: string | null; quote_scope: string | null; quote_amount: string | number | null; quote_status: string; quote_question: string | null;
	appointment_status: string; appointment_window_id: string | null; appointment_note: string | null; visit_starts_at: string | null; visit_ends_at: string | null;
	appointment_change_kind: string | null; appointment_change_note: string | null; change_visit_starts_at: string | null; change_visit_ends_at: string | null;
};
type Admin = { id: string; email: string };
type AdminVisitWindow = { id: string; starts_at: string; ends_at: string; capacity: number; is_active: boolean; reserved: number };
const STATUSES = ['new', 'contacted', 'scheduled', 'completed', 'closed'] as const;
const statusLabel = (value: string) => value[0].toUpperCase() + value.slice(1);
type EnquiryFilter = 'all' | typeof STATUSES[number] | 'overdue' | 'unassigned';
const activityDescription = (item: Activity) => {
	if (item.action === 'status') return `Status changed${item.details.from ? ` from ${statusLabel(item.details.from)}` : ''}${item.details.to ? ` to ${statusLabel(item.details.to)}` : ''}`;
	if (item.action === 'assignment') return 'Assignment updated';
	if (item.action === 'follow_up') return item.details.to ? `Follow-up set for ${new Date(item.details.to).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}` : 'Follow-up cleared';
	if (item.action === 'quote_sent') return 'Quote sent to customer account';
	if (item.action === 'quote_draft') return 'Quote draft saved';
	if (item.action === 'quote_response') return item.details.response === 'accepted' ? 'Customer accepted the quote' : 'Customer asked a question about the quote';
	if (item.action === 'appointment_requested') return 'Customer requested a visit window';
	if (item.action === 'appointment_confirmed') return 'Visit window approved and confirmed';
	if (item.action === 'appointment_declined') return 'Visit window request declined';
	if (item.action === 'appointment_cancel_requested') return 'Customer requested visit cancellation';
	if (item.action === 'appointment_reschedule_requested') return 'Customer requested a different visit time';
	if (item.action === 'appointment_change_approved') return 'Appointment change approved';
	if (item.action === 'appointment_change_declined') return 'Appointment change declined';
	return 'Request updated';
};
const localDateTime = (value: string | null) => {
	if (!value) return '';
	const date = new Date(value);
	return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const localDateTimeOffset = (days: number, hour: number) => {
	const date = new Date(); date.setDate(date.getDate() + days); date.setHours(hour, 0, 0, 0);
	return localDateTime(date.toISOString());
};

export function EnquiriesManager() {
	const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
	const [admins, setAdmins] = useState<Admin[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [feedback, setFeedback] = useState('');
	const [savingId, setSavingId] = useState('');
	const [pendingDelete, setPendingDelete] = useState<Enquiry | null>(null);
	const [search, setSearch] = useState('');
	const [filter, setFilter] = useState<EnquiryFilter>('all');
	const [sort, setSort] = useState('newest');
	const [quoteDrafts, setQuoteDrafts] = useState<Record<string, { scope: string; amount: string }>>({});
	const [visitWindows, setVisitWindows] = useState<AdminVisitWindow[]>([]);
	const [windowStart, setWindowStart] = useState(() => localDateTimeOffset(1, 10));
	const [windowEnd, setWindowEnd] = useState(() => localDateTimeOffset(1, 11));
	const [windowCapacity, setWindowCapacity] = useState('1');
	const [windowBusy, setWindowBusy] = useState(false);

	const fetchEnquiries = async () => {
		try {
			const [res, windowResponse] = await Promise.all([fetch('/api/admin/enquiries'), fetch('/api/admin/appointment-windows')]);
			if (!res.ok || !windowResponse.ok) throw new Error('Could not load enquiries and visit windows.');
			const [data, windowsData] = await Promise.all([res.json(), windowResponse.json()]);
			setEnquiries(data.items);
			setAdmins(data.admins ?? []);
			setVisitWindows(windowsData.items ?? []);
			setError('');
		} catch {
			setError('Could not load enquiries. Refresh the page to try again.');
		} finally { setLoading(false); }
	};
	useEffect(() => { void fetchEnquiries(); }, []);

	const update = async (enquiry: Enquiry, changes: Partial<Pick<Enquiry, 'status' | 'assigned_to' | 'follow_up_at'>>) => {
		setSavingId(enquiry.id); setError(''); setFeedback('');
		try {
			const response = await fetch('/api/admin/enquiries/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: enquiry.id, status: changes.status ?? enquiry.status, assigned_to: Object.hasOwn(changes, 'assigned_to') ? changes.assigned_to : enquiry.assigned_to, follow_up_at: Object.hasOwn(changes, 'follow_up_at') ? changes.follow_up_at : enquiry.follow_up_at }) });
			if (!response.ok) throw new Error((await response.text()) || 'Could not update enquiry.');
			setFeedback(`Updated enquiry from ${enquiry.name}.`);
			await fetchEnquiries();
		} catch (updateError) { setError(updateError instanceof Error ? updateError.message : 'Could not update this enquiry. Please try again.'); }
		finally { setSavingId(''); }
	};

	const onDelete = async (id: string) => {
		setSavingId(id); setError(''); setFeedback('');
		try {
			const response = await fetch('/api/admin/enquiries/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
			if (!response.ok) throw new Error((await response.text()) || 'Could not delete this enquiry.');
			setPendingDelete(null); setFeedback('Enquiry deleted.'); await fetchEnquiries();
		} catch (deleteError) { setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this enquiry. Please try again.'); }
		finally { setSavingId(''); }
	};

	const saveQuote = async (enquiry: Enquiry, intent: 'draft' | 'send') => {
		const draft = quoteDrafts[enquiry.id] ?? { scope: enquiry.quote_scope ?? '', amount: enquiry.quote_amount == null ? '' : String(enquiry.quote_amount) };
		const amount = Number(draft.amount);
		if (draft.scope.trim().length < 10 || !Number.isFinite(amount) || amount < 0 || Math.round(amount * 100) !== amount * 100) {
			setError('Enter the included work and a valid price with no more than two decimal places.'); return;
		}
		setSavingId(enquiry.id); setError(''); setFeedback('');
		try {
			const response = await fetch('/api/admin/enquiries/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: enquiry.id, scope: draft.scope, amount, intent }) });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(typeof data === 'object' && data ? data.error || 'Could not save quote.' : 'Could not save quote.');
			setFeedback(intent === 'draft' ? `Quote draft saved for ${enquiry.name}.` : data.emailSent ? `Quote sent to ${enquiry.name}; email notification sent.` : `Quote published to ${enquiry.name}'s account. Email notification could not be sent because email delivery is not configured or available.`);
			await fetchEnquiries();
		} catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Could not save quote.'); }
		finally { setSavingId(''); }
	};
	const addVisitWindow = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault(); setWindowBusy(true); setError(''); setFeedback('');
		try {
			const response = await fetch('/api/admin/appointment-windows/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ starts_at: new Date(windowStart).toISOString(), ends_at: new Date(windowEnd).toISOString(), capacity: Number(windowCapacity) }) });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not add this visit window.');
			setFeedback('Visit window published for customers.'); await fetchEnquiries();
		} catch (windowError) { setError(windowError instanceof Error ? windowError.message : 'Could not add this visit window.'); }
		finally { setWindowBusy(false); }
	};
	const deactivateWindow = async (window: AdminVisitWindow) => {
		setWindowBusy(true); setError(''); setFeedback('');
		try {
			const response = await fetch('/api/admin/appointment-windows/deactivate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: window.id }) });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not deactivate this visit window.');
			setFeedback('Visit window deactivated.'); await fetchEnquiries();
		} catch (windowError) { setError(windowError instanceof Error ? windowError.message : 'Could not deactivate this visit window.'); }
		finally { setWindowBusy(false); }
	};
	const respondAppointment = async (enquiry: Enquiry, decision: 'approve' | 'decline') => {
		setSavingId(enquiry.id); setError(''); setFeedback('');
		try {
			const response = await fetch('/api/admin/enquiries/appointment-response', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: enquiry.id, decision }) });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not update this appointment request.');
			setFeedback(decision === 'approve' ? `Visit confirmed for ${enquiry.name}.` : `Visit request declined for ${enquiry.name}.`); await fetchEnquiries();
		} catch (appointmentError) { setError(appointmentError instanceof Error ? appointmentError.message : 'Could not update this appointment request.'); }
		finally { setSavingId(''); }
	};
	const respondAppointmentChange = async (enquiry: Enquiry, decision: 'approve' | 'decline') => {
		setSavingId(enquiry.id); setError(''); setFeedback('');
		try {
			const response = await fetch('/api/admin/enquiries/appointment-change-response', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: enquiry.id, decision }) });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not update this appointment change.');
			setFeedback(decision === 'approve' ? `Appointment change approved for ${enquiry.name}.` : `Appointment change declined for ${enquiry.name}.`); await fetchEnquiries();
		} catch (changeError) { setError(changeError instanceof Error ? changeError.message : 'Could not update this appointment change.'); }
		finally { setSavingId(''); }
	};

	const overdueCount = useMemo(() => enquiries.filter((item) => item.follow_up_at && new Date(item.follow_up_at).getTime() <= Date.now() && !['completed', 'closed'].includes(item.status)).length, [enquiries]);
	const unassignedCount = useMemo(() => enquiries.filter((item) => !item.assigned_to && !['completed', 'closed'].includes(item.status)).length, [enquiries]);
	const visible = useMemo(() => enquiries.filter((item) => {
		const matchesFilter = filter === 'all' || filter === 'overdue'
			? (filter === 'all' || Boolean(item.follow_up_at && new Date(item.follow_up_at).getTime() <= Date.now() && !['completed', 'closed'].includes(item.status)))
			: filter === 'unassigned' ? !item.assigned_to && !['completed', 'closed'].includes(item.status) : item.status === filter;
		return matchesFilter && `${item.name} ${item.email ?? ''} ${item.phone ?? ''} ${item.service_name ?? ''} ${item.message}`.toLowerCase().includes(search.toLowerCase());
	}).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'followup' ? (a.follow_up_at ? new Date(a.follow_up_at).getTime() : Infinity) - (b.follow_up_at ? new Date(b.follow_up_at).getTime() : Infinity) : new Date(b.created_at).getTime() - new Date(a.created_at).getTime()), [enquiries, filter, search, sort]);
	const counts = useMemo(() => Object.fromEntries(STATUSES.map((status) => [status, enquiries.filter((item) => item.status === status).length])), [enquiries]);

	return <><section className="admin-card appointment-admin-card"><div className="appointment-admin-heading"><div><h2>Available visit windows</h2><p>Publish candidate times. Customers can request a time after accepting a quote; it stays pending until you approve it.</p></div></div>
		<form className="appointment-window-form" onSubmit={(event) => void addVisitWindow(event)}><label className="admin-field"><span>Starts</span><input type="datetime-local" value={windowStart} onChange={(event) => setWindowStart(event.target.value)} required/></label><label className="admin-field"><span>Ends</span><input type="datetime-local" value={windowEnd} onChange={(event) => setWindowEnd(event.target.value)} required/></label><label className="admin-field"><span>Capacity</span><input type="number" min="1" max="50" step="1" value={windowCapacity} onChange={(event) => setWindowCapacity(event.target.value)} required/></label><button type="submit" className="button primary" disabled={windowBusy}>{windowBusy ? 'Saving…' : 'Publish window'}</button></form>
		{visitWindows.length > 0 && <ul className="appointment-window-list">{visitWindows.map((window) => <li key={window.id}><div><strong>{new Date(window.starts_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} – {new Date(window.ends_at).toLocaleTimeString('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' })}</strong><small>{window.reserved}/{window.capacity} spots requested or confirmed{!window.is_active ? ' · Inactive' : ''}</small></div>{window.is_active && <button type="button" className="button secondary" disabled={windowBusy || window.reserved > 0} title={window.reserved > 0 ? 'Resolve pending or confirmed visits before deactivating.' : undefined} onClick={() => void deactivateWindow(window)}>Deactivate</button>}</li>)}</ul>}
	</section><div className="admin-card">
		<div className="enquiry-manager-heading"><div><h2>Enquiries <span className="enquiry-total">{visible.length} shown · {enquiries.length} total</span></h2><p>Track each request from first contact through completion.</p></div></div>
		<div className="enquiry-quick-filters" aria-label="Quick enquiry filters"><button type="button" className={filter === 'all' ? 'active' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All <span>{enquiries.length}</span></button><button type="button" className={filter === 'new' ? 'active' : ''} aria-pressed={filter === 'new'} onClick={() => setFilter('new')}>New <span>{counts.new}</span></button><button type="button" className={filter === 'overdue' ? 'active' : ''} aria-pressed={filter === 'overdue'} onClick={() => setFilter('overdue')}>Overdue <span>{overdueCount}</span></button><button type="button" className={filter === 'unassigned' ? 'active' : ''} aria-pressed={filter === 'unassigned'} onClick={() => setFilter('unassigned')}>Unassigned <span>{unassignedCount}</span></button></div>
		<div className="enquiry-toolbar"><label className="admin-field"><span>Search enquiries</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, contact, service, or message"/></label><label className="admin-field"><span>Filter by status</span><select value={filter} onChange={(event) => setFilter(event.target.value as EnquiryFilter)}><option value="all">All statuses</option>{STATUSES.map((status) => <option key={status} value={status}>{statusLabel(status)} ({counts[status]})</option>)}<option value="overdue">Overdue follow-ups ({overdueCount})</option><option value="unassigned">Unassigned open enquiries ({unassignedCount})</option></select></label><label className="admin-field"><span>Sort by</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">Newest first</option><option value="followup">Follow-up due first</option><option value="name">Name A–Z</option></select></label></div>
		{loading && <p className="admin-loading" role="status">Loading enquiries…</p>}
		{error && <p className="admin-error" role="alert">{error}</p>}
		{feedback && <p className="admin-success" role="status">{feedback}</p>}
		{!loading && !error && visible.length === 0 && <p className="admin-empty">{enquiries.length ? 'No enquiries match these filters.' : 'No enquiries yet. New customer requests will appear here.'}</p>}
		<div className="enquiry-list">
			{visible.map((e) => <article className="enquiry-row" key={e.id} data-admin-search-id={e.id}>
				<div className="enquiry-row-head"><div><h3>{e.name}</h3><p className="enquiry-meta">Received {new Date(e.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p></div><div className="enquiry-status-stack"><span className={`admin-badge enquiry-status-badge status-${e.status}`}>{statusLabel(e.status)}</span>{e.follow_up_at && !['completed', 'closed'].includes(e.status) && <span className={`enquiry-followup-indicator${new Date(e.follow_up_at).getTime() <= Date.now() ? ' overdue' : ''}`}>{new Date(e.follow_up_at).getTime() <= Date.now() ? 'Follow-up overdue' : `Follow-up ${new Date(e.follow_up_at).toLocaleString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })}`}</span>}</div></div>
				<div className="enquiry-contacts">{e.email ? <a href={`mailto:${e.email}`}>{e.email}</a> : <span>No email</span>}{e.phone && <a href={`tel:${e.phone.replace(/[^\d+]/g, '')}`}>{e.phone}</a>}</div>
				{(e.service_name || e.service_area || e.preferred_contact_method || e.preferred_contact_time) && <dl className="enquiry-request-details">{e.service_name && <div><dt>Services</dt><dd>{e.service_name.split('|').map((name) => name.trim()).join(', ')}</dd></div>}{e.service_area && <div><dt>Service area</dt><dd>{e.service_area}</dd></div>}{e.preferred_contact_method && <div><dt>Preferred contact</dt><dd>{e.preferred_contact_method}</dd></div>}{e.preferred_contact_time && <div><dt>Preferred time</dt><dd>{e.preferred_contact_time}</dd></div>}</dl>}
				<div className="enquiry-message">{e.message}</div>
				<div className="enquiry-quote-editor"><div className="enquiry-quote-editor-heading"><div><h4>Quote for customer</h4><p>{e.quote_status === 'sent' ? 'Waiting for customer response.' : e.quote_status === 'accepted' ? 'Customer accepted this quote.' : e.quote_status === 'question' ? 'Customer asked a question; revise and send an updated quote.' : 'Describe the work included and set the total price.'}</p></div><span className={`admin-badge quote-admin-badge quote-admin-${e.quote_status}`}>{e.quote_status === 'none' ? 'Not prepared' : statusLabel(e.quote_status)}</span></div>
					<label className="admin-field"><span>Included work</span><textarea rows={3} maxLength={3000} value={(quoteDrafts[e.id]?.scope ?? e.quote_scope) || ''} onChange={(event) => setQuoteDrafts((current) => ({ ...current, [e.id]: { scope: event.target.value, amount: current[e.id]?.amount ?? (e.quote_amount == null ? '' : String(e.quote_amount)) } }))} placeholder="List the work, parts, and exclusions covered by this quote"/></label>
					<div className="enquiry-quote-price"><label className="admin-field"><span>Total price (INR)</span><input type="number" min="0" max="1000000000" step="0.01" value={quoteDrafts[e.id]?.amount ?? (e.quote_amount == null ? '' : String(e.quote_amount))} onChange={(event) => setQuoteDrafts((current) => ({ ...current, [e.id]: { scope: current[e.id]?.scope ?? (e.quote_scope || ''), amount: event.target.value } }))} placeholder="0.00"/></label><small>Customer must be signed in and linked to this request to receive a quote.</small></div>
					{e.quote_question && <div className="enquiry-customer-question"><strong>Customer question</strong><p>{e.quote_question}</p></div>}
					<div className="enquiry-actions"><button type="button" className="button secondary enquiry-quote-save" disabled={savingId === e.id} onClick={() => void saveQuote(e, 'draft')}>{savingId === e.id ? 'Saving…' : 'Save draft'}</button><button type="button" className="button primary enquiry-quote-send" disabled={savingId === e.id || !e.customer_id} title={!e.customer_id ? 'This enquiry is not linked to a customer account.' : undefined} onClick={() => void saveQuote(e, 'send')}>{savingId === e.id ? 'Sending…' : e.quote_status === 'question' ? 'Send updated quote' : 'Send quote'}</button></div>
				</div>
				<div className="enquiry-management-fields">
					<label className="admin-field"><span>Status</span><select value={e.status} disabled={savingId === e.id} onChange={(event) => void update(e, { status: event.target.value })}>{STATUSES.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></label>
					<label className="admin-field"><span>Assigned to</span><select value={e.assigned_to ?? ''} disabled={savingId === e.id} onChange={(event) => void update(e, { assigned_to: event.target.value || null })}><option value="">Unassigned</option>{admins.map((admin) => <option key={admin.id} value={admin.id}>{admin.email}</option>)}</select></label>
					<label className="admin-field"><span>Next follow-up</span><input type="datetime-local" value={localDateTime(e.follow_up_at)} disabled={savingId === e.id} onChange={(event) => void update(e, { follow_up_at: event.target.value ? new Date(event.target.value).toISOString() : null })}/></label>
				</div>
				{e.appointment_status !== 'none' && <section className={`enquiry-appointment enquiry-appointment-${e.appointment_status}`}><div><strong>{e.appointment_status === 'requested' ? 'Visit window awaiting approval' : e.appointment_status === 'confirmed' ? 'Visit window confirmed' : e.appointment_status === 'cancelled' ? 'Visit cancelled' : 'Visit window declined'}</strong>{e.visit_starts_at && e.visit_ends_at && <span>{new Date(e.visit_starts_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} – {new Date(e.visit_ends_at).toLocaleTimeString('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' })}</span>}{e.appointment_note && <small>Customer note: {e.appointment_note}</small>}</div>{e.appointment_status === 'requested' && <div className="enquiry-appointment-actions"><button type="button" className="button primary" disabled={savingId === e.id} onClick={() => void respondAppointment(e, 'approve')}>{savingId === e.id ? 'Saving…' : 'Approve and confirm'}</button><button type="button" className="button secondary" disabled={savingId === e.id} onClick={() => void respondAppointment(e, 'decline')}>Decline</button></div>}</section>}
				{e.appointment_change_kind && <section className="enquiry-appointment enquiry-appointment-requested"><div><strong>{e.appointment_change_kind === 'cancel' ? 'Customer requests visit cancellation' : 'Customer requests rescheduling'}</strong>{e.appointment_change_kind === 'reschedule' && e.change_visit_starts_at && e.change_visit_ends_at && <span>Replacement: {new Date(e.change_visit_starts_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} – {new Date(e.change_visit_ends_at).toLocaleTimeString('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' })}</span>}{e.appointment_change_note && <small>Customer note: {e.appointment_change_note}</small>}</div><div className="enquiry-appointment-actions"><button type="button" className="button primary" disabled={savingId === e.id} onClick={() => void respondAppointmentChange(e, 'approve')}>{savingId === e.id ? 'Saving…' : 'Approve change'}</button><button type="button" className="button secondary" disabled={savingId === e.id} onClick={() => void respondAppointmentChange(e, 'decline')}>Decline</button></div></section>}
				<details className="enquiry-activity"><summary>Activity history ({e.activity?.length ?? 0})</summary>{e.activity?.length ? <ul>{e.activity.slice(0, 8).map((item, index) => <li key={`${item.action}-${item.created_at}-${index}`}><span>{activityDescription(item)}</span><small>{item.actor_email || 'Admin'} · {new Date(item.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</small></li>)}</ul> : <p className="enquiry-activity-empty">No updates yet. Status, assignment, and follow-up changes will appear here.</p>}</details>
				<div className="enquiry-actions">{e.status === 'new' && <button type="button" className="button secondary enquiry-status" disabled={savingId === e.id} onClick={() => void update(e, { status: 'contacted' })}>{savingId === e.id ? 'Saving…' : 'Mark contacted'}</button>}<button type="button" className="enquiry-delete-button" aria-label={`Delete enquiry from ${e.name}`} disabled={savingId === e.id} onClick={() => setPendingDelete(e)}><Trash2 size={16} aria-hidden="true"/> <span>Delete enquiry</span></button></div>
			</article>)}
		</div>
	</div><AdminDialog open={Boolean(pendingDelete)} title="Delete enquiry?" description={pendingDelete ? `The enquiry from ${pendingDelete.name} will be permanently removed along with its activity history.` : undefined} onClose={() => setPendingDelete(null)} footer={<><button type="button" className="button secondary" onClick={() => setPendingDelete(null)}>Cancel</button><button type="button" className="button primary admin-danger-action" disabled={!pendingDelete || savingId === pendingDelete.id} onClick={() => pendingDelete && void onDelete(pendingDelete.id)}>{pendingDelete && savingId === pendingDelete.id ? 'Deleting…' : 'Delete enquiry'}</button></>} /></>;
}
