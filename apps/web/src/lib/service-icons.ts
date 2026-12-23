import {
	Battery,
	Camera,
	Cpu,
	DoorClosed,
	Fingerprint,
	HardDrive,
	Laptop,
	Monitor,
	Network,
	Phone,
	Plug,
	Printer,
	Router,
	Server,
	Settings,
	ShieldCheck,
	Tv,
	Wifi,
	type LucideIcon,
} from 'lucide-react';

export type Service = {
	id: string;
	name: string;
	description: string;
	category?: string;
	category_summary?: string;
	icon: string;
	price_amount?: number | string | null;
	price_type?: 'starting' | 'on_request' | 'unlisted';
	ordering: number;
	is_active: boolean;
	/** Storage key of a custom image set from the admin panel; absent means "no custom image". */
	image_storage_key?: string | null;
};

/** Explicit icon map — keys mirror the `icon` select values on the services collection. */
export const SERVICE_ICONS: Record<string, LucideIcon> = {
	camera: Camera,
	monitor: Monitor,
	laptop: Laptop,
	shield: ShieldCheck,
	fingerprint: Fingerprint,
	door: DoorClosed,
	wifi: Wifi,
	server: Server,
	printer: Printer,
	phone: Phone,
	network: Network,
	cpu: Cpu,
	drive: HardDrive,
	settings: Settings,
	plug: Plug,
	router: Router,
	tv: Tv,
	battery: Battery,
};

export const ICON_OPTIONS = Object.keys(SERVICE_ICONS);

export function getServiceIcon(name: string): LucideIcon {
	return SERVICE_ICONS[name] ?? Settings;
}

/**
 * Photo for a service card or detail page: a custom image set from the admin
 * panel (streamed through `/api/service-images/:id`) when one exists,
 * otherwise the default category photo.
 */
export function getServiceImage(service: Pick<Service, 'name' | 'description' | 'category' | 'icon' | 'image_storage_key' | 'id'>): string {
	if (service.image_storage_key) return `/api/service-images/${service.id}`;
	const context = `${service.name} ${service.description} ${service.category ?? ''} ${service.icon}`.toLowerCase();
	if (/cctv|camera|surveillance|security/.test(context)) return '/images/service-cctv-installation.jpg';
	if (/data recover|hard ?drive|ssd|memory card/.test(context)) return '/images/service-data-recovery.jpg';
	if (/network|wi[ -]?fi|router|cabling|internet/.test(context)) return '/images/service-network-wifi.jpg';
	if (/laptop|notebook|macbook/.test(context)) return '/images/service-laptop-repair.jpg';
	if (/computer|desktop|pc repair|hardware repair/.test(context)) return '/images/service-computer-repair.jpg';
	return '/images/service-it-support.jpg';
}
