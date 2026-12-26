import { useEffect, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';

type Order = {
  id: string; customer_name: string; customer_email: string; phone: string; service_area: string;
  preferred_date: string | null; notes: string; status: string; payment_status: string;
  payment_preference: string; technician_id: string | null; subtotal: number | string;
  discount_amount: number | string; total_due: number | string; created_at: string;
  items: { name: string; unit_price: number | string }[];
};
type Technician = { id: string; email: string };
const statuses = ['pending', 'confirmed', 'in_progress', 'completed', 'cancelled'];
const rupees = (amount: number | string) => `₹${Number(amount).toLocaleString('en-IN')}`;

export function OrdersManager() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [saved, setSaved] = useState('');
  const load = async () => {
    setLoading(true);
    try {
      const [ordersResponse, staffResponse] = await Promise.all([fetch('/api/admin/orders'), fetch('/api/admin/technicians')]);
      if (!ordersResponse.ok || !staffResponse.ok) throw new Error('Could not load orders and technicians.');
      const [orderData, staffData] = await Promise.all([ordersResponse.json(), staffResponse.json()]);
      setOrders(orderData.items ?? []); setTechnicians(staffData.items ?? []); setError('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load orders.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  const edit = (id: string, changes: Partial<Order>) => {
    setSaved(''); setOrders(rows => rows.map(row => row.id === id ? { ...row, ...changes } : row));
  };
  const update = async (order: Order) => {
    setBusy(order.id); setError(''); setSaved('');
    try {
      const response = await fetch('/api/admin/orders/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: order.id, status: order.status, payment_status: order.payment_status, technician_id: order.technician_id }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not update order.');
      setSaved(order.id);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update order.'); }
    finally { setBusy(''); }
  };
  return <section className="admin-card admin-orders"><header className="admin-orders-heading"><div><h2>Customer orders</h2><p>Manage assignments, payment preferences and order status.</p></div><button className="button secondary" type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button></header>
    {loading && <p className="admin-loading">Loading orders…</p>}{error && <p className="admin-error" role="alert">{error}</p>}
    {!loading && !error && orders.length === 0 && <p className="admin-empty">No customer orders yet.</p>}
    <div className="admin-order-list">{orders.map(order => <article className="admin-order-row" key={order.id} data-admin-search-id={order.id}>
      <div className="admin-order-info"><div className="admin-order-title"><div><strong>Order {order.id.slice(0, 8).toUpperCase()} · {order.customer_name}</strong><small>{order.customer_email} · {order.phone}</small></div><strong>{rupees(order.total_due ?? order.subtotal)}</strong></div>
        <small>{order.payment_preference === 'advance_payment_arranged' ? `Advance requested · 10% discount ${rupees(order.discount_amount)} · team to arrange` : 'Cash after service · no discount'} · {order.payment_status === 'paid' ? 'Paid' : 'Payment due'}</small>
        <ul>{order.items.map((item, index) => <li key={`${item.name}-${index}`}>{item.name} · {rupees(item.unit_price)}</li>)}</ul>
        <small>{order.service_area}{order.preferred_date ? ` · Preferred ${new Date(order.preferred_date).toLocaleDateString('en-IN')}` : ''}</small>{order.notes && <p>{order.notes}</p>}
      </div>
      <div className="admin-order-controls"><label>Technician<select value={order.technician_id ?? ''} onChange={e => edit(order.id, { technician_id: e.target.value || null })}><option value="">Unassigned</option>{technicians.map(tech => <option key={tech.id} value={tech.id}>{tech.email}</option>)}</select></label>
        <label>Status<select value={order.status} onChange={e => edit(order.id, { status: e.target.value })}>{statuses.map(status => <option key={status} value={status}>{status.replace('_', ' ')}</option>)}</select></label>
        <label>Payment status<select value={order.payment_status} onChange={e => edit(order.id, { payment_status: e.target.value })}><option value="unpaid">Payment due</option><option value="paid">Paid</option></select></label>
        <button className="button primary" type="button" disabled={busy === order.id} onClick={() => void update(order)}>{busy === order.id ? 'Saving…' : saved === order.id ? <><Check size={15}/> Saved</> : 'Save updates'}</button>
      </div>
    </article>)}</div>
  </section>;
}
