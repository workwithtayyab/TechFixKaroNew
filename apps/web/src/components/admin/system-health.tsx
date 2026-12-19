import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, RefreshCw, Trash2 } from 'lucide-react';
import { clearReliabilitySnapshot, readReliabilitySnapshot, reliabilityChangeEventName, type ReliabilitySnapshot } from '@/lib/reliability.client';

type HealthStatus = 'loading' | 'available' | 'unavailable';
const metricLabel = (value: number | null, unit: string) => value === null ? 'Collecting…' : `${value}${unit}`;

export function SystemHealth() {
	const [snapshot, setSnapshot] = useState<ReliabilitySnapshot>(() => typeof window === 'undefined' ? { vitals: { lcp: null, cls: null, inp: null, ttfb: null, load: null }, requests: [] } : readReliabilitySnapshot());
	const [healthStatus, setHealthStatus] = useState<HealthStatus>('loading');
	const [healthDuration, setHealthDuration] = useState<number | null>(null);
	const [healthError, setHealthError] = useState('');
	const [checking, setChecking] = useState(false);

	const syncSnapshot = useCallback(() => setSnapshot(readReliabilitySnapshot()), []);
	const checkHealth = useCallback(async () => {
		setChecking(true); setHealthError(''); setHealthStatus('loading');
		const started = performance.now();
		try {
			const response = await fetch('/api/health', { cache: 'no-store' });
			if (!response.ok) throw new Error('The application health endpoint returned an error.');
			setHealthDuration(Math.round(performance.now() - started));
			setHealthStatus('available');
		} catch {
			setHealthStatus('unavailable'); setHealthError('The application health endpoint could not be reached. Check the deployment logs and try again.');
		} finally { setChecking(false); }
	}, []);

	useEffect(() => {
		const eventName = reliabilityChangeEventName();
		window.addEventListener(eventName, syncSnapshot);
		void checkHealth();
		return () => window.removeEventListener(eventName, syncSnapshot);
	}, [checkHealth, syncSnapshot]);

	const failedRequests = snapshot.requests.filter((request) => request.status === 0 || request.status >= 500).slice().reverse();
	const vitals = [
		{ label: 'Largest contentful paint', value: metricLabel(snapshot.vitals.lcp, ' ms'), hint: 'Good: 2,500 ms or less' },
		{ label: 'Interaction to next paint', value: metricLabel(snapshot.vitals.inp, ' ms'), hint: 'Estimated from interactions in this tab · good: 200 ms or less' },
		{ label: 'Cumulative layout shift', value: metricLabel(snapshot.vitals.cls, ''), hint: 'Good: 0.10 or less' },
		{ label: 'Time to first byte', value: metricLabel(snapshot.vitals.ttfb, ' ms'), hint: 'Good: 800 ms or less' },
	];

	return <div className="admin-system-health">
		<header className="system-health-heading"><div><p className="admin-eyebrow">DIAGNOSTICS</p><h2>System health</h2><p>Performance and API diagnostics collected in this browser tab. No customer details or request contents are stored or sent.</p></div><button type="button" className="button secondary" onClick={() => void checkHealth()} disabled={checking}><RefreshCw size={15} aria-hidden="true"/>{checking ? 'Checking…' : 'Check now'}</button></header>
		{healthError && <p className="admin-error system-health-error" role="alert">{healthError}</p>}
		<section className="admin-card system-health-endpoint" aria-labelledby="system-health-endpoint-title"><div className="system-health-endpoint-copy"><span className="system-health-icon"><Activity size={19}/></span><div><h3 id="system-health-endpoint-title">Application endpoint</h3><p>{healthStatus === 'loading' ? 'Checking application availability…' : healthStatus === 'available' ? 'The application health endpoint responded successfully.' : 'The application health endpoint is unavailable.'}</p></div></div><div className={`system-health-status system-health-status-${healthStatus}`} role="status">{healthStatus === 'loading' ? <RefreshCw size={15}/> : healthStatus === 'available' ? <CheckCircle2 size={15}/> : <AlertTriangle size={15}/>}<span>{healthStatus === 'loading' ? 'Checking' : healthStatus === 'available' ? `Available · ${healthDuration} ms` : 'Unavailable'}</span></div></section>
		<section aria-labelledby="system-health-vitals-title"><div className="system-health-section-heading"><div><h3 id="system-health-vitals-title">Page performance</h3><p>Core Web Vitals and navigation timing for the page load that started this tab.</p></div></div><div className="system-health-metrics">{vitals.map((metric) => <article className="system-health-metric" key={metric.label}><span>{metric.label}</span><strong>{metric.value}</strong><small>{metric.hint}</small></article>)}<article className="system-health-metric"><span>API calls recorded</span><strong>{snapshot.requests.length}</strong><small>Same-origin API requests in this tab</small></article><article className="system-health-metric"><span>Server or network failures</span><strong>{failedRequests.length}</strong><small>HTTP 5xx and network failures</small></article></div></section>
		<section className="admin-card system-health-failures" aria-labelledby="system-health-failures-title"><div className="system-health-section-heading"><div><h3 id="system-health-failures-title">Recent failed requests</h3><p>Only endpoint path, status, and duration are kept in this tab.</p></div><button type="button" className="button secondary" onClick={() => { clearReliabilitySnapshot(); sessionStorage.removeItem('techfixkaro-reliability-cls'); }} disabled={!snapshot.requests.length && Object.values(snapshot.vitals).every((value) => value === null)}><Trash2 size={15} aria-hidden="true"/>Clear diagnostics</button></div>{failedRequests.length ? <ul className="system-health-failure-list">{failedRequests.slice(0, 10).map((request, index) => <li key={`${request.at}-${index}`}><strong>{request.path}</strong><span>{request.status || 'Network error'}</span><small>{request.durationMs} ms · {new Intl.DateTimeFormat('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(request.at))}</small></li>)}</ul> : <p className="admin-empty" role="status">No server or network failures recorded in this browser tab.</p>}</section>
		<p className="system-health-note">This dashboard is a local diagnostic aid, not persistent uptime monitoring. Measurements reset when the browser tab session ends.</p>
	</div>;
}
