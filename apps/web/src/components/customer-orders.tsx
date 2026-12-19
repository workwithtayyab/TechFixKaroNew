import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, PackageCheck } from 'lucide-react';

type Order = { id: string; status: string; payment_status: string; payment_method: string; subtotal: number | string; service_area: string; preferred_date: string | null; created_at: string; items: { name: string; unit_price: number | string; quantity: number }[] };
const labels: Record<string, string> = { pending: 'Received', confirmed: 'Confirmed', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled' };

export function CustomerOrders() {
	const [orders, setOrders] = useState<Order[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
	useEffect(() => { fetch('/api/orders', { credentials: 'same-origin' }).then(async (response) => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error || 'Could not load orders.'); setOrders(Array.isArray(data.orders) ? data.orders : []); }).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load orders.')).finally(() => setLoading(false)); }, []);
	return <section className="customer-orders account-requests-card" aria-labelledby="customer-orders-title"><div className="account-requests-heading"><div><p className="market-eyebrow">PURCHASE HISTORY</p><h2 id="customer-orders-title">Your orders</h2></div><span>{orders.length} {orders.length === 1 ? 'order' : 'orders'}</span></div>
		{loading ? <p className="account-request-state">Loading orders…</p> : error ? <p className="account-request-state market-error" role="alert">{error}</p> : orders.length === 0 ? <div className="account-request-state"><PackageCheck size={22}/><p>No orders yet.</p><Link className="account-browse-link" to="/services">Browse services <ArrowRight size={15}/></Link></div> : <div className="customer-order-list">{orders.map((order) => <article className="customer-order" key={order.id}><header><div><strong>Order {order.id.slice(0,8).toUpperCase()}</strong><small>{new Intl.DateTimeFormat('en-IN',{dateStyle:'medium'}).format(new Date(order.created_at))}</small></div><span className={`account-status account-status-${order.status}`}>{labels[order.status] || order.status}</span></header><ul>{order.items.map((item,index) => <li key={`${item.name}-${index}`}><span>{item.name}</span><strong>₹{Number(item.unit_price).toLocaleString('en-IN')}</strong></li>)}</ul><footer><span>Cash on completion · {order.payment_status === 'paid' ? 'Paid' : 'Payment due'}</span><strong>₹{Number(order.subtotal).toLocaleString('en-IN')}</strong></footer><small className="customer-order-area">{order.service_area}</small></article>)}</div>}
	</section>;
}
