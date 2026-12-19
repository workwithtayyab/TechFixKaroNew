import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Download, Pencil, Plus, Trash2, X } from 'lucide-react';
import { AdminDialog } from './admin-dialog';

type Item = { id: string; sku: string; name: string; description: string; quantity: number; reorder_level: number; unit_cost: string; unit_price: string; supplier_id: string | null; supplier_name: string | null };
type Supplier = { id: string; name: string; contact_name: string; email: string; phone: string; notes: string };
type OrderLine = { item_id: string; quantity: string; unit_cost: string };
type Order = { id: string; order_number: string; supplier_name: string; status: string; created_at: string; items: { item_id: string; name: string; sku: string; quantity: number; unit_cost: string }[] };
type Movement = { id: string; item_name: string; sku: string; movement_type: string; quantity_change: number; quantity_before: number; quantity_after: number; reason: string; actor_email: string | null; created_at: string };

const blankItem = { id: '', sku: '', name: '', description: '', quantity: '0', reorder_level: '0', unit_cost: '0.00', unit_price: '0.00', supplier_id: '', quantity_reason: '' };
const blankSupplier = { id: '', name: '', contact_name: '', email: '', phone: '', notes: '' };
const blankLine = (): OrderLine => ({ item_id: '', quantity: '1', unit_cost: '0.00' });

export function InventoryManager() {
	const [items, setItems] = useState<Item[]>([]);
	const [suppliers, setSuppliers] = useState<Supplier[]>([]);
	const [orders, setOrders] = useState<Order[]>([]);
	const [history, setHistory] = useState<Movement[]>([]);
	const [form, setForm] = useState(blankItem);
	const [tab, setTab] = useState<'items' | 'suppliers' | 'orders' | 'history'>('items');
	const [filter, setFilter] = useState('');
	const [lowOnly, setLowOnly] = useState(false);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [itemError, setItemError] = useState('');
	const [itemSuccess, setItemSuccess] = useState('');
	const [error, setError] = useState('');
	const [success, setSuccess] = useState('');
	const [supplierForm, setSupplierForm] = useState(blankSupplier);
	const [orderForm, setOrderForm] = useState({ supplier_id: '', order_number: '', notes: '' });
	const [orderLines, setOrderLines] = useState<OrderLine[]>([blankLine()]);
	const [adjustItem, setAdjustItem] = useState<Item | null>(null);
	const [adjustDelta, setAdjustDelta] = useState('');
	const [adjustReason, setAdjustReason] = useState('');
	const [adjustError, setAdjustError] = useState('');
	const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
	const [actionSaving, setActionSaving] = useState(false);

	async function load() {
		setLoading(true);
		try {
			const responses = await Promise.all([
				fetch('/api/admin/inventory'), fetch('/api/admin/inventory/suppliers'),
				fetch('/api/admin/inventory/orders'), fetch('/api/admin/inventory/history'),
			]);
			if (responses.some((response) => !response.ok)) throw new Error('Could not load inventory data.');
			const [itemData, supplierData, orderData, historyData] = await Promise.all(responses.map((response) => response.json()));
			setItems(itemData.items); setSuppliers(supplierData.items); setOrders(orderData.items); setHistory(historyData.items); setError('');
		} catch {
			setError('Could not load inventory data. Refresh the page to try again.');
		} finally { setLoading(false); }
	}
	useEffect(() => { void load(); }, []);
	async function post(path: string, data: unknown) {
		const response = await fetch(`/api/admin/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
		if (!response.ok) throw new Error((await response.text()) || 'The request could not be completed.');
	}
	async function saveItem(event: FormEvent) {
		event.preventDefault(); setSaving(true); setItemError(''); setItemSuccess('');
		const numeric = ['quantity', 'reorder_level', 'unit_cost', 'unit_price'] as const;
		if (numeric.some((key) => !/^\d+(\.\d{1,2})?$/.test(form[key]))) { setItemError('Enter valid quantities and prices.'); setSaving(false); return; }
		const existing = items.find((item) => item.id === form.id);
		if (existing && existing.quantity !== Number(form.quantity) && !form.quantity_reason.trim()) { setItemError('Enter a reason for changing stock quantity.'); setSaving(false); return; }
		try {
			await post('inventory/upsert', { ...form, quantity: Number(form.quantity), reorder_level: Number(form.reorder_level), unit_cost: Number(form.unit_cost), unit_price: Number(form.unit_price), supplier_id: form.supplier_id || null });
			setItemSuccess(form.id ? 'Item updated.' : 'Item added.'); setForm(blankItem); await load();
		} catch (saveError) { setItemError(saveError instanceof Error ? saveError.message : 'Could not save item.'); }
		finally { setSaving(false); }
	}
	async function adjust(item: Item) {
		setAdjustItem(item); setAdjustDelta(''); setAdjustReason(''); setAdjustError('');
	}
	async function submitAdjustment(event: FormEvent) {
		event.preventDefault();
		if (!adjustItem) return;
		const delta = Number(adjustDelta);
		if (!Number.isSafeInteger(delta) || delta === 0) { setAdjustError('Enter a nonzero whole number.'); return; }
		if (!adjustReason.trim()) { setAdjustError('Add a reason for this stock adjustment.'); return; }
		setActionSaving(true); setAdjustError('');
		try { await post('inventory/adjust', { id: adjustItem.id, delta, reason: adjustReason.trim() }); setSuccess('Stock movement recorded.'); setAdjustItem(null); await load(); }
		catch (adjustmentError) { setAdjustError(adjustmentError instanceof Error ? adjustmentError.message : 'Could not adjust stock.'); }
		finally { setActionSaving(false); }
	}
	async function saveSupplier(event: FormEvent) {
		event.preventDefault(); setSaving(true); setError(''); setSuccess('');
		try {
			await post('inventory/supplier/upsert', supplierForm);
			setSuccess(supplierForm.id ? 'Supplier updated.' : 'Supplier added.'); setSupplierForm(blankSupplier); await load();
		} catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Could not save supplier.'); }
		finally { setSaving(false); }
	}
	async function createOrder(event: FormEvent) {
		event.preventDefault(); setSaving(true); setError(''); setSuccess('');
		const lines = orderLines.map((line) => ({ item_id: line.item_id, quantity: Number(line.quantity), unit_cost: Number(line.unit_cost) }));
		if (lines.some((line) => !line.item_id || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || !Number.isFinite(line.unit_cost) || line.unit_cost < 0) || new Set(lines.map((line) => line.item_id)).size !== lines.length) {
			setError('Choose a different inventory item for each line and enter valid quantities and costs.'); setSaving(false); return;
		}
		try {
			await post('inventory/order', { ...orderForm, items: lines });
			setSuccess('Purchase order created.'); setOrderForm({ supplier_id: '', order_number: '', notes: '' }); setOrderLines([blankLine()]); await load();
		} catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Could not create purchase order.'); }
		finally { setSaving(false); }
	}
	function addLine(item?: Item) {
		setOrderLines((current) => [...current, item ? { item_id: item.id, quantity: String(Math.max(1, item.reorder_level - item.quantity)), unit_cost: String(Number(item.unit_cost).toFixed(2)) } : blankLine()]);
		if (item?.supplier_id) setOrderForm((current) => ({ ...current, supplier_id: current.supplier_id || item.supplier_id || '' }));
		setTab('orders'); setError('');
	}
	async function receive(order: Order) {
		setActionSaving(true);
		try { await post('inventory/order/receive', { id: order.id }); setSuccess('Purchase order received and stock updated.'); setPendingOrder(null); await load(); }
		catch (receiveError) { setError(receiveError instanceof Error ? receiveError.message : 'Could not receive order.'); }
		finally { setActionSaving(false); }
	}
	const lowStockItems = items.filter((item) => item.quantity <= item.reorder_level);
	const priceReviewItems = items.filter((item) => Number(item.unit_price) <= 0 || Number(item.unit_price) < Number(item.unit_cost));
	const visible = useMemo(() => items.filter((item) => (!lowOnly || item.quantity <= item.reorder_level) && `${item.name} ${item.sku}`.toLowerCase().includes(filter.toLowerCase())), [items, lowOnly, filter]);
	const valuation = items.reduce((total, item) => total + item.quantity * Number(item.unit_cost), 0);
	const potentialSalesValue = items.reduce((total, item) => total + item.quantity * Number(item.unit_price), 0);
	const margin = Number(form.unit_price) - Number(form.unit_cost);
	function exportCsv() {
		const rows = [['SKU', 'Name', 'Quantity', 'Reorder level', 'Unit cost', 'Selling price', 'Stock cost value', 'Potential sales value', 'Supplier'], ...visible.map((item) => [item.sku, item.name, item.quantity, item.reorder_level, item.unit_cost, item.unit_price, (item.quantity * Number(item.unit_cost)).toFixed(2), (item.quantity * Number(item.unit_price)).toFixed(2), item.supplier_name || ''])];
		const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
		const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); const link = document.createElement('a'); link.href = url; link.download = 'inventory.csv'; link.click(); URL.revokeObjectURL(url);
	}
	return <><div className="admin-grid inventory-admin">
		<section className="admin-card admin-create-card"><h2>{form.id ? 'Edit item' : 'Add inventory item'}</h2><p className="admin-create-helper">Record the item, its current quantity, and the prices used in inventory reports.</p><form className="inventory-create-form" onSubmit={saveItem}>
			{([['sku', 'SKU'], ['name', 'Item name'], ['description', 'Description']] as const).map(([key, label]) => <div className="admin-field" key={key}><label htmlFor={`inventory-${key}`}>{label}</label>{key === 'description' ? <textarea id={`inventory-${key}`} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })}/> : <input id={`inventory-${key}`} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} required/>}</div>)}
			<div className="admin-field"><label htmlFor="inventory-quantity">Quantity in stock</label><input id="inventory-quantity" type="text" inputMode="numeric" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} required/><small>Set the exact stock quantity.</small></div>
			{form.id && <div className="admin-field"><label htmlFor="inventory-quantity-reason">Reason for changing quantity</label><input id="inventory-quantity-reason" value={form.quantity_reason} onChange={(event) => setForm({ ...form, quantity_reason: event.target.value })} placeholder="Required when quantity changes"/></div>}
			<div className="admin-field"><label htmlFor="inventory-reorder">Low stock alert at</label><input id="inventory-reorder" type="text" inputMode="numeric" value={form.reorder_level} onChange={(event) => setForm({ ...form, reorder_level: event.target.value })} required/></div>
			<div className="admin-field"><label htmlFor="inventory-cost">Unit cost (₹)</label><input id="inventory-cost" type="text" inputMode="decimal" value={form.unit_cost} onChange={(event) => setForm({ ...form, unit_cost: event.target.value })} required/></div>
			<div className="admin-field"><label htmlFor="inventory-price">Selling price (₹)</label><input id="inventory-price" type="text" inputMode="decimal" value={form.unit_price} onChange={(event) => setForm({ ...form, unit_price: event.target.value })} required/><small>Gross margin per unit: ₹{Number.isFinite(margin) ? margin.toFixed(2) : '0.00'}</small></div>
			<div className="admin-field"><label htmlFor="inventory-supplier">Supplier</label><select id="inventory-supplier" value={form.supplier_id} onChange={(event) => setForm({ ...form, supplier_id: event.target.value })}><option value="">No supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></div>
			<div className="inventory-form-actions"><button className="button primary" disabled={saving}>{saving ? 'Saving…' : form.id ? 'Save changes' : 'Add item'} <Plus size={17}/></button>{form.id && <button className="button secondary" type="button" onClick={() => setForm(blankItem)}><X size={16}/>Cancel</button>}</div>
		</form>
			{itemError && <p className="admin-error" role="alert">{itemError}</p>}{itemSuccess && <p className="form-success" role="status"><CheckCircle2 size={18}/>{itemSuccess}</p>}
		</section>
		<section className="admin-card">
			<div className="inventory-tabs" role="tablist" aria-label="Inventory sections">{(['items', 'suppliers', 'orders', 'history'] as const).map((section) => <button type="button" role="tab" aria-selected={tab === section} className={`button ${tab === section ? 'primary' : 'secondary'}`} key={section} onClick={() => setTab(section)}>{section[0].toUpperCase() + section.slice(1)}</button>)}</div>
			{error && <p className="admin-error inventory-global-error" role="alert">{error}</p>}{success && <p className="form-success inventory-global-success" role="status"><CheckCircle2 size={18}/>{success}</p>}
			{tab === 'items' && <>
				<div className="inventory-heading"><div><h2>Inventory ({items.length})</h2><p>Cost value: ₹{valuation.toFixed(2)} · Potential sales value: ₹{potentialSalesValue.toFixed(2)} · {lowStockItems.length} low stock</p><small>Cost value = quantity × unit cost. Potential sales value = quantity × selling price; it is before expenses and assumes all stock sells.</small></div><button type="button" className="button secondary inventory-export" onClick={exportCsv}><Download size={16}/>Export CSV</button></div>
				{priceReviewItems.length > 0 && <div className="price-review-callout" role="status"><strong>{priceReviewItems.length} {priceReviewItems.length === 1 ? 'item needs' : 'items need'} a price review</strong><span>Some selling prices are zero or below unit cost. Check these values before relying on sales or margin reports.</span></div>}
				{lowStockItems.length > 0 && <div className="low-stock-callout"><div><strong>{lowStockItems.length} items need attention</strong><span>Stock is at or below each item’s reorder alert level.</span></div><button type="button" className="button secondary" aria-pressed={lowOnly} onClick={() => setLowOnly((current) => !current)}>{lowOnly ? 'Show all items' : 'View low stock'}</button></div>}
				<label className="inventory-search"><span className="sr-only">Search inventory</span><input aria-label="Search inventory" placeholder="Search name or SKU" value={filter} onChange={(event) => setFilter(event.target.value)}/></label>
				{loading ? <p className="admin-loading" role="status">Loading inventory…</p> : visible.length === 0 ? <p className="admin-empty">{items.length ? 'No inventory items match this search.' : 'No inventory items yet. Add your first item using the form.'}</p> : visible.map((item) => <article className="admin-row" key={item.id}><div className="admin-row-info"><h3>{item.name}</h3><p>SKU {item.sku} · {item.quantity} on hand · cost ₹{Number(item.unit_cost).toFixed(2)} · price ₹{Number(item.unit_price).toFixed(2)}{item.supplier_name ? ` · ${item.supplier_name}` : ''}</p><span className={`admin-badge${item.quantity <= item.reorder_level ? ' inactive' : ''}`}>{item.quantity <= item.reorder_level ? 'Low stock' : 'In stock'} · alert at {item.reorder_level}</span>{(Number(item.unit_price) <= 0 || Number(item.unit_price) < Number(item.unit_cost)) && <span className="admin-badge price-review-badge">Review price</span>}</div><div className="admin-row-actions"><button type="button" className="button secondary" onClick={() => void adjust(item)}>Adjust stock</button>{item.quantity <= item.reorder_level && <button type="button" className="button secondary" onClick={() => addLine(item)}>Add to order</button>}<button type="button" className="icon-btn" aria-label={`Edit ${item.name}`} title="Edit item" onClick={() => setForm({ ...item, quantity: String(item.quantity), reorder_level: String(item.reorder_level), unit_cost: String(item.unit_cost), unit_price: String(item.unit_price), supplier_id: item.supplier_id || '', quantity_reason: '' })}><Pencil size={16}/></button></div></article>)}
			</>}
			{tab === 'suppliers' && <><div className="inventory-heading"><h2>{supplierForm.id ? 'Edit supplier' : 'Suppliers'}</h2></div><form onSubmit={saveSupplier} className="supplier-form">{(['name', 'contact_name', 'email', 'phone', 'notes'] as const).map((key) => <div className="admin-field" key={key}><label htmlFor={`supplier-${key}`}>{key === 'name' ? 'Supplier name' : key.replace('_', ' ')}</label><input id={`supplier-${key}`} type={key === 'email' ? 'email' : 'text'} value={supplierForm[key]} onChange={(event) => setSupplierForm({ ...supplierForm, [key]: event.target.value })} required={key === 'name'}/></div>)}<div className="inventory-form-actions"><button className="button primary" disabled={saving}>{supplierForm.id ? 'Save supplier' : 'Add supplier'}</button>{supplierForm.id && <button className="button secondary" type="button" onClick={() => setSupplierForm(blankSupplier)}>Cancel</button>}</div></form>{loading ? <p className="admin-loading" role="status">Loading suppliers…</p> : suppliers.length === 0 ? <p className="admin-empty">No suppliers yet. Add one to link inventory and purchase orders.</p> : suppliers.map((supplier) => <article className="admin-row" key={supplier.id}><div className="admin-row-info"><h3>{supplier.name}</h3><p>{[supplier.contact_name, supplier.email, supplier.phone].filter(Boolean).join(' · ') || 'No contact details provided'}</p>{supplier.notes && <p>{supplier.notes}</p>}</div><div className="admin-row-actions"><button type="button" className="icon-btn" aria-label={`Edit supplier ${supplier.name}`} onClick={() => setSupplierForm({ id: supplier.id, name: supplier.name, contact_name: supplier.contact_name || '', email: supplier.email || '', phone: supplier.phone || '', notes: supplier.notes || '' })}><Pencil size={16}/></button></div></article>)}</>}
			{tab === 'orders' && <><h2>Purchase orders</h2><form onSubmit={createOrder}><div className="admin-field"><label htmlFor="order-supplier">Supplier</label><select id="order-supplier" required value={orderForm.supplier_id} onChange={(event) => setOrderForm({ ...orderForm, supplier_id: event.target.value })}><option value="">Select supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></div><div className="admin-field"><label htmlFor="order-number">Order number</label><input id="order-number" required value={orderForm.order_number} onChange={(event) => setOrderForm({ ...orderForm, order_number: event.target.value })}/></div><div className="purchase-order-lines"><h3>Items in this order</h3>{orderLines.map((line, index) => <div className="purchase-order-line" key={`line-${index}`}><div className="admin-field"><label htmlFor={`order-item-${index}`}>Item {index + 1}</label><select id={`order-item-${index}`} required value={line.item_id} onChange={(event) => setOrderLines((current) => current.map((value, i) => i === index ? { ...value, item_id: event.target.value, unit_cost: String(Number(items.find((item) => item.id === event.target.value)?.unit_cost || 0).toFixed(2)) } : value))}><option value="">Select item</option>{items.filter((item) => !orderLines.some((other, i) => i !== index && other.item_id === item.id)).map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}</select></div><div className="admin-field"><label htmlFor={`order-quantity-${index}`}>Quantity</label><input id={`order-quantity-${index}`} required type="number" min="1" step="1" value={line.quantity} onChange={(event) => setOrderLines((current) => current.map((value, i) => i === index ? { ...value, quantity: event.target.value } : value))}/></div><div className="admin-field"><label htmlFor={`order-cost-${index}`}>Unit cost (₹)</label><input id={`order-cost-${index}`} required type="number" min="0" step="0.01" value={line.unit_cost} onChange={(event) => setOrderLines((current) => current.map((value, i) => i === index ? { ...value, unit_cost: event.target.value } : value))}/></div><button type="button" className="icon-btn danger" aria-label={`Remove item ${index + 1}`} disabled={orderLines.length === 1} onClick={() => setOrderLines((current) => current.filter((_, i) => i !== index))}><Trash2 size={16}/></button></div>)}</div><button type="button" className="button secondary order-add-line" onClick={() => addLine()}><Plus size={16}/>Add another item</button><div className="admin-field"><label htmlFor="order-notes">Notes (optional)</label><textarea id="order-notes" value={orderForm.notes} onChange={(event) => setOrderForm({ ...orderForm, notes: event.target.value })}/></div><button className="button primary" disabled={saving}>{saving ? 'Creating…' : 'Create purchase order'}</button></form><h3 className="orders-list-title">Orders</h3>{loading ? <p className="admin-loading" role="status">Loading purchase orders…</p> : orders.length === 0 ? <p className="admin-empty">No purchase orders yet.</p> : orders.map((order) => <article className="admin-row" key={order.id}><div className="admin-row-info"><h3>{order.order_number} · {order.supplier_name}</h3><p>{order.items.map((line) => `${line.name} (${line.quantity})`).join(', ')} · {order.status}</p></div>{order.status === 'ordered' && <button type="button" className="button primary receive-order-button" onClick={() => setPendingOrder(order)}>Receive items</button>}</article>)}</>}
			{tab === 'history' && <><h2>Stock movement history</h2>{loading ? <p className="admin-loading" role="status">Loading stock history…</p> : history.length === 0 ? <p className="admin-empty">Stock changes will appear here as they are recorded.</p> : history.map((movement) => <article className="admin-row" key={movement.id}><div className="admin-row-info"><h3>{movement.item_name} · {movement.quantity_change > 0 ? '+' : ''}{movement.quantity_change}</h3><p>{movement.quantity_before} → {movement.quantity_after} · {movement.reason} · {movement.actor_email || 'System'} · {new Date(movement.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p></div></article>)}</>}
		</section>
	</div>
	<AdminDialog open={Boolean(adjustItem)} title={`Adjust stock${adjustItem ? ` · ${adjustItem.name}` : ''}`} description="Enter a positive number to add stock or a negative number to remove stock. Every adjustment is added to stock history." onClose={() => setAdjustItem(null)} footer={<><button type="button" className="button secondary" onClick={() => setAdjustItem(null)}>Cancel</button><button type="submit" form="stock-adjustment-form" className="button primary" disabled={actionSaving}>{actionSaving ? 'Saving…' : 'Record adjustment'}</button></>}>
		<form id="stock-adjustment-form" onSubmit={(event) => void submitAdjustment(event)}><div className="admin-field"><label htmlFor="stock-adjustment-delta">Quantity change</label><input id="stock-adjustment-delta" type="number" step="1" value={adjustDelta} onChange={(event) => setAdjustDelta(event.target.value)} required placeholder="e.g. 5 or -2"/></div><div className="admin-field"><label htmlFor="stock-adjustment-reason">Reason</label><textarea id="stock-adjustment-reason" value={adjustReason} onChange={(event) => setAdjustReason(event.target.value)} required maxLength={500} placeholder="e.g. Damaged stock or manual count correction"/></div>{adjustError && <p className="admin-error" role="alert">{adjustError}</p>}</form>
	</AdminDialog>
	<AdminDialog open={Boolean(pendingOrder)} title="Receive purchase order?" description={pendingOrder ? `Receiving ${pendingOrder.order_number} will add all listed quantities to inventory and record stock movements.` : undefined} onClose={() => setPendingOrder(null)} footer={<><button type="button" className="button secondary" onClick={() => setPendingOrder(null)}>Cancel</button><button type="button" className="button primary" disabled={actionSaving || !pendingOrder} onClick={() => pendingOrder && void receive(pendingOrder)}>{actionSaving ? 'Receiving…' : 'Receive items'}</button></>}>
		{pendingOrder && <p className="admin-dialog-note">{pendingOrder.items.map((line) => `${line.name} × ${line.quantity}`).join(' · ')}</p>}{error && <p className="admin-error" role="alert">{error}</p>}
	</AdminDialog>
	</>;
}
