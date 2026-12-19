import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check } from 'lucide-react';
import type { Service } from '@/lib/service-icons';
import { addServiceToCart, readServiceCart } from '@/lib/service-cart';

export function ServicePurchaseAction({ service }: { service: Service }) {
	const [added, setAdded] = useState(false);
	useEffect(() => {
		const sync = () => setAdded(readServiceCart().some((item) => item.id === service.id || item.name === service.name));
		sync();
		window.addEventListener('techfixkaro-cart-change', sync);
		window.addEventListener('storage', sync);
		return () => { window.removeEventListener('techfixkaro-cart-change', sync); window.removeEventListener('storage', sync); };
	}, [service.id, service.name]);
	return <div className="service-purchase-action"><button type="button" className="button primary" onClick={() => addServiceToCart(service)}>{added ? <>Added to cart <Check size={18}/></> : <>Add to cart <ArrowRight size={18}/></>}</button>{added && <Link to="/cart">Review cart</Link>}</div>;
}
