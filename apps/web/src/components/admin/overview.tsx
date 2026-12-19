import { useEffect, useState } from 'react';
// import { ArrowRight, Inbox, Package, ShoppingCart, UsersRound, CalendarClock, ClipboardList, Clock3 } from 'lucide-react';
import { ArrowRight, Inbox, ShoppingCart, UsersRound, CalendarClock, ClipboardList, Clock3 } from 'lucide-react';

type OverviewData = {
	lowStock: number;
	openOrders: number;
	activeEmployees: number;
	newEnquiries: number;
	overdueFollowups: number;
	recentEnquiries: { id: string; name: string; email: string; message: string; handled: boolean; status: string; created_at: string }[];
	recentActivity: { action: string; details: Record<string, string | null>; created_at: string; enquiry_name: string; actor_email: string | null }[];
	attentionEnquiries: { id: string; name: string; service_name: string | null; status: string; created_at: string }[];
	attentionFollowups: { id: string; name: string; service_name: string | null; status: string; follow_up_at: string }[];
	lowStockItems: { id: string; sku: string; name: string; quantity: number; reorder_level: number }[];
	openOrderRows: { id: string; order_number: string; status: string; created_at: string }[];
};

export function AdminOverview({ onNavigate }: { onNavigate: (tab: 'inventory' | 'orders' | 'employees' | 'enquiries') => void }) {
	const [data, setData] = useState<OverviewData | null>(null);
	const [error, setError] = useState('');
	const [loading, setLoading] = useState(true);
	const [retryKey, setRetryKey] = useState(0);
	useEffect(() => {
		let mounted = true;
		fetch('/api/admin/overview').then(async (response) => {
			if (!response.ok) throw new Error('Could not load admin overview.');
			return response.json() as Promise<OverviewData>;
		}).then((result) => { if (mounted) setData(result); }).catch(() => { if (mounted) setError('Could not load the overview. Refresh the page to try again.'); }).finally(() => { if (mounted) setLoading(false); });
		return () => { mounted = false; };
	}, [retryKey]);
	if (loading) return <section className="admin-card admin-overview-state" role="status">Loading your overview…</section>;
	if (error || !data) return <section className="admin-card admin-overview-state" role="alert"><p>{error || 'Overview data is unavailable.'}</p><button type="button" className="button secondary" onClick={() => { setError(''); setLoading(true); setRetryKey((key) => key + 1); }}>Try again</button></section>;

	const formatDate = (value: string | null | undefined) => {
		if (!value) return 'N/A';
		const date = new Date(value);
		if (isNaN(date.getTime())) return 'N/A';
		return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(date);
	};

	return <div className="admin-overview">
		<div className="overview-metrics">
			{/* Inventory metrics are commented out while inventory management is disabled
			<button className="overview-metric" onClick={() => onNavigate('inventory')}><span><Package size={20}/></span><strong>{data.lowStock}</strong><small>Low stock items</small><ArrowRight size={16}/></button>
			*/}
			<button className="overview-metric" onClick={() => onNavigate('orders')}><span><ShoppingCart size={20}/></span><strong>{data.openOrders}</strong><small>Open orders</small><ArrowRight size={16}/></button>
			<button className="overview-metric" onClick={() => onNavigate('employees')}><span><UsersRound size={20}/></span><strong>{data.activeEmployees}</strong><small>Active employees</small><ArrowRight size={16}/></button>
			<button className="overview-metric" onClick={() => onNavigate('enquiries')}><span><Inbox size={20}/></span><strong>{data.newEnquiries}</strong><small>New enquiries</small><ArrowRight size={16}/></button>
			<button className="overview-metric" onClick={() => onNavigate('enquiries')}><span><CalendarClock size={20}/></span><strong>{data.overdueFollowups}</strong><small>Overdue follow-ups</small><ArrowRight size={16}/></button>
		</div>
		<section className="admin-card overview-enquiries"><div className="overview-heading"><div><h2>Priority work queue</h2><p>Items that need a staff action, grouped by what needs attention first.</p></div></div>
			<div className="overview-queue-grid">
				<article className="overview-queue-card"><div className="overview-queue-heading"><span><Inbox size={17}/></span><div><h3>New enquiries</h3><small>{data.newEnquiries} waiting for a first response</small></div></div>{data.attentionEnquiries.length ? <ul>{data.attentionEnquiries.map((item) => <li key={item.id}><div><strong>{item.name}</strong><small>{item.service_name || 'Service request'} · {formatDate(item.created_at)}</small></div><button type="button" aria-label={`Open enquiry from ${item.name}`} onClick={() => onNavigate('enquiries')}><ArrowRight size={16}/></button></li>)}</ul> : <p className="overview-queue-empty">No new enquiries are waiting.</p>}<button type="button" className="overview-queue-link" onClick={() => onNavigate('enquiries')}>Open enquiries <ArrowRight size={15}/></button></article>
				<article className="overview-queue-card"><div className="overview-queue-heading"><span><Clock3 size={17}/></span><div><h3>Overdue follow-ups</h3><small>{data.overdueFollowups} follow-ups past due</small></div></div>{data.attentionFollowups.length ? <ul>{data.attentionFollowups.map((item) => <li key={item.id}><div><strong>{item.name}</strong><small>{item.service_name || 'Service request'} · Due {formatDate(item.follow_up_at)}</small></div><button type="button" aria-label={`Open overdue follow-up for ${item.name}`} onClick={() => onNavigate('enquiries')}><ArrowRight size={16}/></button></li>)}</ul> : <p className="overview-queue-empty">No follow-ups are overdue.</p>}<button type="button" className="overview-queue-link" onClick={() => onNavigate('enquiries')}>Review follow-ups <ArrowRight size={15}/></button></article>
				{/* Inventory queue card is commented out while inventory management is disabled
				<article className="overview-queue-card"><div className="overview-queue-heading"><span><Package size={17}/></span><div><h3>Low stock</h3><small>{data.lowStock} items at or below reorder level</small></div></div>{data.lowStockItems.length ? <ul>{data.lowStockItems.map((item) => <li key={item.id}><div><strong>{item.name}</strong><small>{item.sku} · {item.quantity} in stock / reorder at {item.reorder_level}</small></div><button type="button" aria-label={`Open inventory item ${item.name}`} onClick={() => onNavigate('inventory')}><ArrowRight size={16}/></button></li>)}</ul> : <p className="overview-queue-empty">All active items are above their reorder levels.</p>}<button type="button" className="overview-queue-link" onClick={() => onNavigate('inventory')}>Review inventory <ArrowRight size={15}/></button></article>
				*/}
				<article className="overview-queue-card"><div className="overview-queue-heading"><span><ClipboardList size={17}/></span><div><h3>Open orders</h3><small>{data.openOrders} orders awaiting receipt</small></div></div>{data.openOrderRows.length ? <ul>{data.openOrderRows.map((item) => <li key={item.id}><div><strong>{item.order_number}</strong><small>Created {formatDate(item.created_at)}</small></div><button type="button" aria-label={`Open order ${item.order_number}`} onClick={() => onNavigate('orders')}><ArrowRight size={16}/></button></li>)}</ul> : <p className="overview-queue-empty">No orders are awaiting receipt.</p>}<button type="button" className="overview-queue-link" onClick={() => onNavigate('orders')}>Review orders <ArrowRight size={15}/></button></article>
			</div>
		</section>
		<section className="admin-card overview-enquiries"><div className="overview-heading"><div><h2>Recent enquiries</h2><p>Latest customer requests sent through the public site.</p></div><button className="button secondary" onClick={() => onNavigate('enquiries')}>All enquiries <ArrowRight size={16}/></button></div>
			{data.recentEnquiries.length === 0 ? <p className="admin-empty">No enquiries have arrived yet.</p> : <div className="overview-enquiry-list">{data.recentEnquiries.main ? null : data.recentEnquiries.map((item) => <article key={item.id} className="overview-enquiry"><div><strong>{item.name}</strong><small>{item.email}</small></div><p>{item.message}</p><span className={`admin-badge${item.handled ? '' : ' inactive'}`}>{item.handled ? 'Handled' : 'New'}</span></article>)}</div>}
		</section>
		<section className="admin-card overview-enquiries"><div className="overview-heading"><div><h2>Recent changes</h2><p>Latest enquiry status, assignment, and follow-up updates.</p></div></div>
			{data.recentActivity.length === 0 ? <p className="admin-empty">Enquiry changes will appear here.</p> : <ul className="overview-activity-list">{data.recentActivity.map((item, index) => <li key={`${item.action}-${item.created_at}-${index}`}><span><strong>{item.enquiry_name}</strong> · {item.action === 'status' ? `status changed to ${item.details?.to}` : item.action === 'assignment' ? 'assignment updated' : 'follow-up updated'}</span><small>{item.actor_email || 'Admin'} · {formatDate(item.created_at)}</small></li>)}</ul>}
		</section>
	</div>;
}