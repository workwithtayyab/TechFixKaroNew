import { useState } from 'react';
import { Activity, ArrowLeft, ArrowUpRight, Inbox, Image as ImageIcon, LayoutGrid, Settings2, LogOut, UsersRound, Gauge, ShieldCheck, ShoppingBag, type LucideIcon } from 'lucide-react';
import { ServicesManager } from './services-manager';
import { EnquiriesManager } from './enquiries-manager';
import { ContentManager } from './content-manager';
// import { InventoryManager } from './inventory-manager'; // Kept available; inventory is temporarily hidden.
import { EmployeesManager } from './employees-manager';
import { HeroImagesManager } from './hero-images-manager';
import { AdminOverview } from './overview';
import { AdminManager } from './admin-manager';
import { SecurityCard } from './security-card';
import { SystemHealth } from './system-health';
import { OrdersManager } from './orders-manager';
import { AdminGlobalSearch } from './admin-global-search';

type Tab = 'overview' | 'services' | 'orders' | 'inventory' | 'employees' | 'enquiries' | 'content' | 'hero-images' | 'security' | 'health' | 'admins';

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
	{ id: 'overview', label: 'Overview', icon: Gauge },
	{ id: 'services', label: 'Services', icon: LayoutGrid },
	{ id: 'orders', label: 'Orders', icon: ShoppingBag },
	// { id: 'inventory', label: 'Inventory', icon: Package }, // Temporarily hidden from admin navigation.
	{ id: 'employees', label: 'Employees', icon: UsersRound },
	{ id: 'enquiries', label: 'Enquiries', icon: Inbox },
	{ id: 'content', label: 'Site content', icon: Settings2 },
	{ id: 'hero-images', label: 'Hero Images', icon: ImageIcon },
	{ id: 'security', label: 'Security & authorization', icon: ShieldCheck },
	{ id: 'health', label: 'System health', icon: Activity },
	{ id: 'admins', label: 'Admins', icon: UsersRound },
];

interface AdminPanelProps {
	user: {
		id: string;
		email: string;
		role: string;
	};
}

export function AdminPanel({ user }: AdminPanelProps) {
	const [tab, setTab] = useState<Tab>('overview');

	const handleLogout = async () => {
		await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
		window.location.href = '/login';
	};

	return (
		<div className="admin-page">
			<a className="admin-back" href="/#home"><ArrowLeft size={16} /> Back to site</a>
			<div className="admin-head">
				<div>
					<p className="admin-eyebrow">TechFixKaro / Workspace</p>
					<h1>Admin panel</h1>
					<p>Manage services, enquiries and site content. Changes appear instantly on the public site.</p>
				</div>
				<div className="admin-head-actions">
					<div className="admin-user-chip" title={user.email}>
						<span aria-hidden="true">{user.email.slice(0, 1).toUpperCase()}</span>
						<div><strong>{user.email}</strong><small>{user.role}</small></div>
					</div>
					<button className="service-header-button" onClick={handleLogout}>
						<LogOut size={16} style={{ marginRight: 8 }} /> Sign out
					</button>
				</div>
			</div>
			<AdminGlobalSearch onNavigate={(nextTab) => setTab(nextTab as Tab)} />
			<div className="admin-workspace">
				<aside className="admin-sidebar" aria-label="Admin navigation">
					<p className="admin-sidebar-caption">Workspace</p>
					<h2>Manage</h2>
					<nav className="admin-sidebar-nav" aria-label="Admin sections">
						{TABS.filter((t) => t.id !== 'admins' || user.role === 'super-admin').map((t) => {
							const Icon = t.icon;
							const active = tab === t.id;
							return (
								<button key={t.id} type="button" aria-current={active ? 'page' : undefined} className={`admin-sidebar-item${active ? ' active' : ''}`} onClick={() => setTab(t.id)}>
									<Icon size={19} aria-hidden="true" />
									<span>{t.label}</span>
									<ArrowUpRight className="admin-sidebar-arrow" size={16} aria-hidden="true" />
								</button>
							);
						})}
					</nav>
				</aside>
				<div className="admin-tab-body" aria-live="polite">
					{tab === 'overview' && <AdminOverview onNavigate={setTab} />}
					{tab === 'services' && <ServicesManager />}
					{tab === 'orders' && <OrdersManager />}
					{/* {tab === 'inventory' && <InventoryManager />} Temporarily hidden; implementation retained. */}
					{tab === 'employees' && <EmployeesManager />}
					{tab === 'enquiries' && <EnquiriesManager />}
					{tab === 'content' && <ContentManager />}
					{tab === 'hero-images' && <HeroImagesManager />}
					{tab === 'health' && <SystemHealth />}
					{tab === 'security' && (
						<div className="security-tab">
							<div className="security-tab-heading">
								<h2>Security &amp; authorization</h2>
								<p>Control how the admin panel is protected and who can access it.</p>
							</div>
							<SecurityCard isSuperAdmin={user.role === 'super-admin'} />
						</div>
					)}
					{tab === 'admins' && user.role === 'super-admin' && <AdminManager />}
				</div>
			</div>
		</div>
	);
}
