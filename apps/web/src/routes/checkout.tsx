import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck, Trash2 } from 'lucide-react';
import type { Route } from './+types/checkout';
import { pool } from '@/lib/db.js';
import type { Service } from '@/lib/service-icons';
import { readServiceCart, writeServiceCart, type CartService } from '@/lib/service-cart';
import { seo } from '@/lib/seo';

type Customer = { id: string; email: string; full_name: string };
export async function loader() {
	try { const result = await pool.query<Service>("SELECT * FROM services WHERE is_active AND price_type='starting' AND price_amount IS NOT NULL ORDER BY ordering,name"); return { services: result.rows }; }
	catch { return { services: [] as Service[] }; }
}
export function meta({ matches, location }: Route.MetaArgs) { return seo({ matches, location }, { title: 'Checkout · TechFixKaro', description: 'Review your service order and choose a payment preference.', noindex: true }); }

export default function CheckoutPage({ loaderData }: Route.ComponentProps) {
	const [cart, setCart] = useState<CartService[]>([]);
	const [customer, setCustomer] = useState<Customer | null>(null);
	const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [area, setArea] = useState(''); const [date, setDate] = useState(''); const [notes, setNotes] = useState('');
	const [paymentPreference, setPaymentPreference] = useState<'cash_after_service' | 'advance_payment_arranged'>('cash_after_service');
	const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [orderId, setOrderId] = useState('');
	const attempt = useRef<{ signature: string; key: string } | null>(null);
	useEffect(() => {
		setCart(readServiceCart());
		fetch('/api/auth/customer/me', { credentials: 'same-origin' }).then(async (response) => { if (!response.ok) return; const data = await response.json(); setCustomer(data.user); setName(data.user.full_name || ''); }).catch(() => {});
	}, []);
	const products = useMemo(() => cart.map((item) => loaderData.services.find((service) => service.id === item.id || service.name === item.name)).filter((service): service is Service => Boolean(service)), [cart, loaderData.services]);
	const staleCount = cart.length - products.length;
	const total = products.reduce((sum, service) => sum + Number(service.price_amount || 0), 0);
	const discount = paymentPreference === 'advance_payment_arranged' ? Math.round(total * 10) / 100 : 0;
	const amountDue = Math.round((total - discount) * 100) / 100;
	const remove = (service: Service) => { const next = cart.filter((item) => item.id !== service.id && item.name !== service.name); setCart(next); writeServiceCart(next); };
	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault(); setBusy(true); setError('');
		try {
			const orderPayload = { serviceIds: products.map((service) => service.id), name, phone, serviceArea: area, preferredDate: date || null, notes, paymentPreference };
			const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(orderPayload)));
			const payloadSignature = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
			const storageKey = 'techfixkaro-checkout-idempotency';
			let idempotencyKey = attempt.current?.signature === payloadSignature ? attempt.current.key : '';
			try {
				const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null') as { signature?: string; key?: string } | null;
				if (saved?.signature === payloadSignature && saved.key) idempotencyKey = saved.key;
			} catch { /* A malformed browser entry is replaced with a fresh key. */ }
			if (!idempotencyKey) {
				idempotencyKey = crypto.randomUUID();
			}
			attempt.current = { signature: payloadSignature, key: idempotencyKey };
			try { sessionStorage.setItem(storageKey, JSON.stringify(attempt.current)); } catch { /* The current page can still retry. */ }
			const response = await fetch('/api/orders', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...orderPayload, idempotencyKey }) });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not place your order.');
			setOrderId(data.orderId); setCart([]); writeServiceCart([]);
			try { sessionStorage.removeItem(storageKey); } catch { /* Storage may be unavailable. */ }
		} catch (submitError) { setError(submitError instanceof Error ? submitError.message : 'Could not place your order. Please try again.'); }
		finally { setBusy(false); }
	};
	if (orderId) return <main className="market-page checkout-page"><section className="checkout-confirmation"><span className="checkout-confirmation-icon"><CheckCircle2 size={30}/></span><p className="market-eyebrow">ORDER PLACED</p><h1>Thanks, your order is in.</h1><p>{paymentPreference === 'advance_payment_arranged' ? 'Your order records your request for the 10% advance payment option. Our team will contact you with confirmed payment instructions before you pay.' : 'We’ll contact you to confirm the service visit. Cash after the agreed service is complete has no discount.'}</p><p className="checkout-reference">Order number <strong>{orderId.slice(0, 8).toUpperCase()}</strong></p><Link to="/account" className="market-primary-link">View your orders <ArrowRight size={17}/></Link></section></main>;
	return <main className="market-page checkout-page">
		<Link to="/cart" className="checkout-back"><ArrowLeft size={16}/> Back to cart</Link>
		<div className="market-page-heading checkout-heading"><p className="market-eyebrow">CHECKOUT</p><h1>Place your service order.</h1><p>Review the starting prices, request a visit, and select how you prefer to pay. The team will confirm service availability and any payment instructions.</p></div>
		{!customer ? <section className="market-empty checkout-empty"><h2>Sign in to continue</h2><p>Create an account or sign in to place orders and see their status.</p><Link to="/account?returnTo=%2Fcheckout" className="market-primary-link">Sign in or create account <ArrowRight size={17}/></Link></section> : cart.length === 0 ? <section className="market-empty checkout-empty"><h2>Your cart is empty</h2><p>Choose a priced service before checkout.</p><Link to="/services" className="market-primary-link">Browse services <ArrowRight size={17}/></Link></section> : <div className="checkout-layout">
			<section className="checkout-form-card"><div className="checkout-card-heading"><span>01</span><div><h2>Visit details</h2><p>We’ll use these details to confirm the service.</p></div></div>
			<form onSubmit={submit}><div className="checkout-fields">
				<label>Full name<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={160}/></label>
				<label>Phone number<input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} required placeholder="10 to 15 digits" maxLength={25}/></label>
				<label className="checkout-field-wide">Service address or area<textarea autoComplete="street-address" value={area} onChange={(event) => setArea(event.target.value)} required maxLength={500} rows={3} placeholder="Building, street, area, city, PIN code"/></label>
				<label>Preferred date<input type="date" value={date} onChange={(event) => setDate(event.target.value)}/></label>
				<label className="checkout-field-wide">Notes for the technician<textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={3000} rows={3} placeholder="Device details, symptoms, or access instructions"/></label>
			</div><fieldset className="checkout-payment-options"><legend>Choose a payment preference</legend><label><input type="radio" name="paymentPreference" value="cash_after_service" checked={paymentPreference === 'cash_after_service'} onChange={() => setPaymentPreference('cash_after_service')}/><span><strong>Cash after service</strong><small>Pay after the agreed work is complete. No discount applies.</small></span></label><label><input type="radio" name="paymentPreference" value="advance_payment_arranged" checked={paymentPreference === 'advance_payment_arranged'} onChange={() => setPaymentPreference('advance_payment_arranged')}/><span><strong>Arrange 10% advance payment</strong><small>Request confirmed payment instructions from our team. This website does not collect advance or online payments.</small></span></label></fieldset><div className="checkout-cash-choice"><span><ShieldCheck size={19}/></span><div><strong>Payment options</strong><p>Selecting advance payment records your preference only. Our team will confirm the final amount and secure payment instructions before you pay. Do not send payment until you have verified the instructions with us.</p></div></div>
			{error && <p className="market-error" role="alert">{error}</p>}{staleCount > 0 && <p className="market-error" role="alert">Remove the unavailable service from your cart and add it again at its current price before placing this order.</p>}<button className="market-primary-link checkout-submit" type="submit" disabled={busy || products.length === 0 || staleCount > 0}>{busy ? 'Placing order…' : <>Place order · ₹{total.toLocaleString('en-IN')} <ArrowRight size={17}/></>}</button></form>
			</section>
			<aside className="checkout-order-card"><div className="checkout-card-heading"><span>02</span><div><h2>Order summary</h2><p>{products.length} {products.length === 1 ? 'service' : 'services'}</p></div></div>
				{products.length > 0 ? <ul className="checkout-service-list">{products.map((service) => <li key={service.id}><div className="checkout-service-copy"><strong>{service.name}</strong><small>Starting price</small></div><strong>₹{Number(service.price_amount).toLocaleString('en-IN')}</strong><button type="button" aria-label={`Remove ${service.name}`} onClick={() => remove(service)}><Trash2 size={16}/></button></li>)}</ul> : <p className="market-error">No priced services are available to order.</p>}
				{staleCount > 0 && <p className="market-error">{staleCount} cart item(s) need to be added again at the current price.</p>}
				<div className="checkout-total-row"><strong>Starting total</strong><strong>₹{total.toLocaleString('en-IN')}</strong></div>{discount > 0 && <div className="checkout-total-row"><strong>10% advance discount</strong><strong>−₹{discount.toLocaleString('en-IN')}</strong></div>}<div className="checkout-total-row"><strong>{discount > 0 ? 'Estimated advance amount' : 'Amount after service'}</strong><strong>₹{amountDue.toLocaleString('en-IN')}</strong></div><p className="checkout-secure-note">Listed service prices are starting rates. We’ll confirm availability and the final amount before the visit.</p>
			</aside>
		</div>}
	</main>;
}
