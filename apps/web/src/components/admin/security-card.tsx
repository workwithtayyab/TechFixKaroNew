import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, ShieldOff, QrCode, Eye, EyeOff, AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';

type MfaStatus = 'idle' | 'loading' | 'enabled' | 'disabled';
type SetupState = {
	secret: string;
	qr: string;
};

async function post(path: string, body: Record<string, unknown>) {
	const r = await fetch(`/api/admin/${path}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
	});
	const data = await r.json().catch(() => ({}));
	if (!r.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Something went wrong.');
	return data;
}

export function SecurityCard({ isSuperAdmin = false }: { isSuperAdmin?: boolean }) {
	const [status, setStatus] = useState<MfaStatus>('idle');
	const [setup, setSetup] = useState<SetupState | null>(null);
	const [code, setCode] = useState('');
	const [error, setError] = useState('');
	const [notice, setNotice] = useState('');
	const [busy, setBusy] = useState(false);
	const [showSecret, setShowSecret] = useState(false);
	const [disablingAll, setDisablingAll] = useState(false);

	useEffect(() => {
		let mounted = true;
		fetch('/api/admin/mfa')
			.then((r) => r.json())
			.then((data) => {
				if (!mounted) return;
				setStatus(data.enabled ? 'enabled' : 'disabled');
			})
			.catch(() => {
				if (mounted) setStatus('idle');
			});
		return () => {
			mounted = false;
		};
	}, []);

	const generate = useCallback(async () => {
		setBusy(true);
		setError('');
		setNotice('');
		try {
			const data = await post('mfa/setup', {});
			setSetup({ secret: data.secret, qr: data.qr });
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Could not start MFA setup.');
		} finally {
			setBusy(false);
		}
	}, []);

	const verify = useCallback(async () => {
		setBusy(true);
		setError('');
		try {
			await post('mfa/verify', { code });
			setStatus('enabled');
			setSetup(null);
			setCode('');
			setNotice('Multi-factor authentication is now active. The code will be required at sign-in.');
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Could not verify the code.');
		} finally {
			setBusy(false);
		}
	}, [code]);

	const disable = useCallback(async () => {
		setBusy(true);
		setError('');
		setNotice('');
		try {
			await post('mfa/disable', { code });
			setStatus('disabled');
			setCode('');
			setNotice('Multi-factor authentication has been turned off.');
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Could not disable MFA.');
		} finally {
			setBusy(false);
		}
	}, [code]);

	const disableAll = useCallback(async () => {
		if (!window.confirm('Turn off multi-factor authentication for every admin account, including your own?')) return;
		setDisablingAll(true);
		setError('');
		setNotice('');
		try {
			const result = await post('mfa/disable-all', {});
			if (status === 'enabled') setStatus('disabled');
			setSetup(null);
			setCode('');
			setNotice(`Multi-factor authentication was turned off for ${result.disabled} admin account${result.disabled === 1 ? '' : 's'}.`);
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Could not disable MFA for all admins.');
		} finally {
			setDisablingAll(false);
		}
	}, [status]);

	const codeDigits = code.replace(/\D/g, '').slice(0, 6);

	return (
		<section className="admin-card security-card">
			<div className="security-card-head">
				<div>
					<h2>Multi-factor authentication</h2>
					<p>Add a 6-digit authenticator code as a second step at sign-in, protecting the admin panel from stolen passwords.</p>
				</div>
				<span className={`admin-badge${status === 'enabled' ? '' : ' inactive'}`}>
					{status === 'enabled' ? 'Active' : status === 'disabled' ? 'Off' : 'Unknown'}
				</span>
			</div>

			{setup && status === 'disabled' && (
				<div className="security-setup">
					<div className="security-setup-grid">
						<div className="security-qr">
							{setup.qr ? <img src={setup.qr} alt="Authenticator QR code" width={220} height={220} /> : <QrCode size={40} />}
							<small>Scan with an authenticator app (1Password, Google Authenticator, Authy…)</small>
						</div>
						<div className="security-setup-side">
							<p className="security-setup-title">Confirm access to keep using it</p>
							<div className="admin-field">
								<label htmlFor="mfa-verify-code">6-digit code</label>
								<input
									id="mfa-verify-code"
									type="text"
									inputMode="numeric"
									pattern="[0-9]*"
									maxLength={6}
									value={codeDigits}
									onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
									autoComplete="one-time-code"
									aria-label="6-digit authenticator code"
								/>
								<p className="admin-field-note">Use the current code shown in your authenticator app.</p>
							</div>
						</div>
					</div>
					<div className="security-secret">
						<label htmlFor="mfa-secret">Manual entry secret</label>
						<div className="security-secret-row">
							<code id="mfa-secret">{showSecret ? setup.secret : '•'.repeat(Math.max(4, Math.min(32, setup.secret.length)))}</code>
							<button
								type="button"
								className="icon-btn"
								aria-label={showSecret ? 'Hide secret' : 'Show secret'}
								onClick={() => setShowSecret((v) => !v)}
							>
								{showSecret ? <EyeOff size={16} /> : <Eye size={16} />}
							</button>
						</div>
						<p className="admin-field-note">Save this in a password manager. If you lose your device, use it to re-add MFA.</p>
					</div>
					<div className="admin-actions">
						<button className="button primary" onClick={verify} disabled={busy || codeDigits.length !== 6}>
							{busy && code ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
							Confirm &amp; enable
						</button>
						<button className="button secondary" onClick={() => { setSetup(null); setCode(''); }} type="button">
							Cancel
						</button>
					</div>
				</div>
			)}

			{!setup && status === 'disabled' && (
				<div className="admin-actions">
					<button className="button primary" onClick={generate} disabled={busy}>
						{busy ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />}
						Generate authenticator
					</button>
				</div>
			)}

			{status === 'enabled' && (
				<div className="security-managed">
					<div className="security-status-line">
						<ShieldCheck size={20} aria-hidden="true" />
						<div>
							<strong>Second factor is active.</strong>
							<p className="admin-field-note">Every sign-in now requires the current 6-digit code from your authenticator.</p>
						</div>
					</div>
					<div className="admin-field security-disable-field">
						<label htmlFor="mfa-disable-code">To turn it off, enter the current code</label>
						<input
							id="mfa-disable-code"
							type="text"
							inputMode="numeric"
							pattern="[0-9]*"
							maxLength={6}
							value={codeDigits}
							onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
							autoComplete="one-time-code"
							aria-label="6-digit code to disable MFA"
						/>
					</div>
					<div className="admin-actions">
						<button className="button secondary" onClick={disable} disabled={busy || codeDigits.length !== 6}>
							{busy ? <Loader2 size={16} className="spin" /> : <AlertTriangle size={16} />}
							Turn off
						</button>
					</div>
				</div>
			)}

			{isSuperAdmin && (
				<div className="security-global-action">
					<div>
						<strong>Admin-wide control</strong>
						<p>Turn off MFA for every admin account. Only super admins can use this action.</p>
					</div>
					<button className="button secondary" type="button" onClick={disableAll} disabled={disablingAll || busy}>
						{disablingAll ? <Loader2 size={16} className="spin" /> : <ShieldOff size={16} />}
						Turn off for all admins
					</button>
				</div>
			)}

			{error && <p className="admin-error" role="alert">{error}</p>}
			{notice && !error && <p className="admin-success" role="status">{notice}</p>}
		</section>
	);
}
