import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { seo } from '@/lib/seo';
import type { Route } from './+types/staff';

type Job = { id: string; customer_name: string; phone: string; service_area: string; preferred_date: string | null; notes: string; status: string; items: { name: string }[] };
export function meta({ matches, location }: Route.MetaArgs) { return seo({ matches, location }, { title: 'Technician workspace · TechFixKaro', description: 'Your assigned service jobs.', noindex: true }); }
export default function StaffPage() {
	const [jobs, setJobs] = useState<Job[]>([]);
	const [error, setError] = useState('');
	const [message, setMessage] = useState('');
	const [busy, setBusy] = useState(false);
	const [authorized, setAuthorized] = useState<boolean | null>(null);
	const [mfa, setMfa] = useState(false);
	const [qr, setQr] = useState('');
	const [secret, setSecret] = useState('');
	const [code, setCode] = useState('');
	const load = useCallback(async () => {
		try {
			const [jobsResponse, mfaResponse] = await Promise.all([fetch('/api/staff/orders'), fetch('/api/staff/mfa')]);
			if (jobsResponse.status === 403) { setAuthorized(false); return; }
			if (!jobsResponse.ok || !mfaResponse.ok) throw new Error('Could not load your workspace.');
			const [jobData, mfaData] = await Promise.all([jobsResponse.json(), mfaResponse.json()]);
			setJobs(jobData.orders ?? []); setMfa(Boolean(mfaData.enabled)); setAuthorized(true);
		} catch (err) { setError(err instanceof Error ? err.message : 'Could not load your workspace.'); }
	}, []);
	useEffect(() => { void load(); }, [load]);
	const post = async (path: string, body: object) => {
		setBusy(true); setError(''); setMessage('');
		try {
			const response = await fetch(`/api/staff/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not save the change.');
			if (path === 'mfa/setup') { setQr(data.qr); setSecret(data.secret); }
			else { setQr(''); setSecret(''); setCode(''); setMessage('Change saved.'); await load(); }
		} catch (err) { setError(err instanceof Error ? err.message : 'Could not save the change.'); }
		finally { setBusy(false); }
	};
	return <main className="market-page account-page"><section className="account-card"><p className="market-eyebrow">TECHNICIAN WORKSPACE</p><h1>Assigned jobs</h1>
		{authorized === null && !error && <p>Loading workspace…</p>}
		{authorized === false && <p>Technician sign-in required. <Link to="/login">Sign in</Link></p>}
		{error && <p className="market-error" role="alert">{error} <button type="button" onClick={() => void load()}>Retry</button></p>}
		{message && <p className="market-success" role="status">{message}</p>}
		{authorized && <><button type="button" className="market-text-button" disabled={busy} onClick={() => void fetch('/api/auth/logout', { method: 'POST' }).then(() => { window.location.href = '/login'; })}>Sign out</button>
			{jobs.length === 0 && <p>No jobs are assigned to you.</p>}
			{jobs.map(job => <article className="customer-order" key={job.id}><h2>Job {job.id.slice(0, 8).toUpperCase()}</h2><p>{job.customer_name} · {job.phone}</p><p>{job.service_area}</p><p>{job.items.map(item => item.name).join(', ')}</p><p>Status: {job.status.replace('_', ' ')}</p>{job.notes && <p>{job.notes}</p>}{['confirmed', 'in_progress'].includes(job.status) && <button className="market-primary-link" disabled={busy} type="button" onClick={() => void post('orders/update', { id: job.id, status: job.status === 'confirmed' ? 'in_progress' : 'completed' })}>{job.status === 'confirmed' ? 'Start job' : 'Complete job'}</button>}</article>)}
			<section className="account-appointment"><h2>Authenticator security</h2><p>{mfa ? 'MFA is enabled.' : 'MFA is not enabled.'}</p>{!mfa && !qr && <button type="button" className="market-primary-link" disabled={busy} onClick={() => void post('mfa/setup', {})}>Set up authenticator</button>}{qr && <><img src={qr} alt="Scan this QR code in your authenticator" width={220} height={220}/><p>Manual key: <code>{secret}</code></p></>}{(mfa || qr) && <><label>Current 6-digit code<input inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6} onChange={e => setCode(e.target.value.replace(/\D/g, ''))}/></label><button type="button" className="market-primary-link" disabled={busy || code.length !== 6} onClick={() => void post(mfa ? 'mfa/disable' : 'mfa/verify', { code })}>{mfa ? 'Turn off MFA' : 'Verify and enable'}</button></>}</section>
		</>}
	</section></main>;
}
