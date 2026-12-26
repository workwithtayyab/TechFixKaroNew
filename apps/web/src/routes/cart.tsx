import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, MapPin, Plus, Trash2 } from 'lucide-react';
import { seo } from '@/lib/seo';
import { readServiceCart, writeServiceCart, type CartService } from '@/lib/service-cart';
import type { Service } from '@/lib/service-icons';
import { pool } from '@/lib/db.js';
import type { Route } from './+types/cart';

export async function loader() {
	try { return { services: (await pool.query<Service>("SELECT * FROM services WHERE is_active ORDER BY ordering,name")).rows }; }
	catch { return { services: [] as Service[] }; }
}
export function meta({ matches, location }: Route.MetaArgs) { return seo({ matches, location }, { title: 'Your Cart · TechFixKaro', description: 'Review selected services and choose cash after service or a team-arranged advance payment.', noindex: true }); }

export default function CartPage({ loaderData }: Route.ComponentProps) {
	const [items, setItems] = useState<CartService[]>([]);
	useEffect(() => { setItems(readServiceCart()); }, []);
	const products = useMemo(() => items.map((item) => ({ item, service: loaderData.services.find((service) => item.id ? service.id === item.id : service.name === item.name) })), [items, loaderData.services]);
	const total = products.reduce((sum, row) => sum + (row.service?.price_type === 'starting' ? Number(row.service.price_amount || 0) : 0), 0);
	const canCheckout = products.length > 0 && products.every((row) => row.service?.price_type === 'starting' && Number(row.service.price_amount) > 0);
	const update = (next: CartService[]) => { setItems(next); writeServiceCart(next); };
	return <main className="market-page cart-page">
		<div className="market-page-heading"><p className="market-eyebrow">YOUR CART</p><h1>Review your services</h1><p>Prices are starting rates. Advance payment arranged with our team receives a fixed 10% discount on the confirmed service amount; cash after service has no discount.</p></div>
		<div className="cart-layout"><section className="cart-list" aria-label="Selected services">
			{items.length === 0 ? <div className="market-empty"><h2>Your cart is empty</h2><p>Browse priced services and add the ones you need.</p><Link to="/#services" className="market-primary-link">Browse services <ArrowRight size={17}/></Link></div> : <>
				{products.map(({ item, service }) => <article className="cart-service" key={item.id || item.name}><div className="cart-service-icon"><MapPin size={20}/></div><div className="cart-service-copy"><h2>{service?.name || item.name}</h2><p>{service?.description || item.description}</p><strong className="cart-item-price">{service?.price_type === 'starting' ? `Starting at ₹${Number(service.price_amount).toLocaleString('en-IN')}` : service?.price_type === 'on_request' ? 'Contact for pricing' : 'Price not available'}</strong></div><button type="button" className="cart-remove" onClick={() => update(items.filter((entry) => entry.id !== item.id && entry.name !== item.name))} aria-label={`Remove ${item.name} from cart`}><Trash2 size={17}/> Remove</button></article>)}
				<div className="cart-add-more"><Link to="/#services"><Plus size={17}/> Add another service</Link></div>
			</>}
		</section><aside className="cart-summary"><p className="market-eyebrow">ORDER SUMMARY</p><h2>{items.length} {items.length === 1 ? 'service' : 'services'}</h2><p>{items.length === 0 ? 'Add a service to see your order summary.' : canCheckout ? 'Cash after service: no discount. Advance payment arranged with our team receives a fixed 10% discount on the confirmed service amount.' : 'Some selected services do not have a published starting price and cannot be checked out yet.'}</p><ul>{products.map(({ item, service }) => <li key={item.id || item.name}>{service?.name || item.name}</li>)}</ul>{canCheckout && <div className="cart-total"><strong>Starting total</strong><strong>₹{total.toLocaleString('en-IN')}</strong></div>}{canCheckout ? <Link to="/checkout" className="market-primary-link">Continue to checkout <ArrowRight size={17}/></Link> : items.length > 0 && <Link to="/contact" className="market-primary-link">Contact us about these services <ArrowRight size={17}/></Link>}</aside></div>
	</main>;
}
