export const SERVICE_CART_KEY = 'techfixkaro-service-cart-v1';
export type CartService = { id?: string; name: string; description: string; price_amount?: number | string | null; price_type?: 'starting' | 'on_request' | 'unlisted' };

export function readServiceCart(): CartService[] {
	if (typeof window === 'undefined') return [];
	try {
		const value: unknown = JSON.parse(window.localStorage.getItem(SERVICE_CART_KEY) || '[]');
		return Array.isArray(value) ? value.filter((item): item is CartService => item && typeof item.name === 'string' && typeof item.description === 'string') : [];
	} catch { return []; }
}

export function writeServiceCart(items: CartService[]) {
	if (typeof window === 'undefined') return;
	window.localStorage.setItem(SERVICE_CART_KEY, JSON.stringify(items));
	window.dispatchEvent(new Event('techfixkaro-cart-change'));
}

export function addServiceToCart(service: CartService) {
	const items = readServiceCart();
	const exists = items.some((item) => (service.id && item.id === service.id) || item.name.trim().toLocaleLowerCase() === service.name.trim().toLocaleLowerCase());
	if (!exists) writeServiceCart([...items, service]);
	else window.dispatchEvent(new Event('techfixkaro-cart-change'));
}
