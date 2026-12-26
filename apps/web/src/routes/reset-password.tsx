import { PasswordInput } from '@/components/password-input';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams, redirect } from 'react-router';
import type { Route } from './+types/reset-password';
import { seo } from '@/lib/seo';
import { ShieldCheck, Loader2 } from 'lucide-react';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, { title: 'Reset Password · TechFixKaro', description: 'Set a new password for your TechFixKaro admin account.', noindex: true });
}

// Server-side guard: if the admin already has a live session, send them to the
// panel — a reset link is only useful to the unauthenticated account owner.
export async function loader({ request }: Route.LoaderArgs) {
	const origin = new URL(request.url).origin;
	const res = await fetch(`${origin}/api/auth`, { headers: request.headers });
	if (res.ok) {
		throw redirect('/admin');
	}
	return null;
}

const STRENGTH_RULES = [
	{ label: 'At least 12 characters', test: (p: string) => p.length >= 12 },
	{ label: 'Uppercase and lowercase letters', test: (p: string) => /[a-z]/.test(p) && /[A-Z]/.test(p) },
	{ label: 'At least one number', test: (p: string) => /\d/.test(p) },
	{ label: 'At least one symbol', test: (p: string) => /[^A-Za-z0-9]/.test(p) },
];

export default function ResetPasswordPage() {
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const token = searchParams.get('token') ?? '';

	const [password, setPassword] = useState('');
	const [confirm, setConfirm] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [done, setDone] = useState(false);

	const rulesPassed = STRENGTH_RULES.filter((r) => r.test(password));
	const strong = rulesPassed.length === STRENGTH_RULES.length;

	const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!strong) return;
		setBusy(true);
		setError(null);
		try {
			const res = await fetch('/api/auth/password-reset/confirm', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ token, password, confirmPassword: confirm }),
				credentials: 'same-origin',
			});
			const data = await res.json().catch(() => ({}));
			if (res.ok) {
				setDone(true);
				// Short beat, then straight to the sign-in page.
				setTimeout(() => navigate('/login'), 2500);
			} else if (res.status === 429) {
				setError('Too many attempts. Please wait before trying again.');
			} else {
				setError(typeof data.error === 'string' ? data.error : 'Could not set the new password. Try again.');
			}
		} catch {
			setError('Could not reach the sign-in service. Check that the server is running and try again.');
		} finally {
			setBusy(false);
		}
	};

	if (done) {
		return (
			<main className="login-page">
				<div className="login-card">
					<h1>
						<ShieldCheck size={28} /> Password updated
					</h1>
					<p className="form-intro">
						Your password has been changed and all other sessions were signed out. You'll be taken to
						sign in in a moment.
					</p>
					<a className="button primary" href="/login" onClick={() => navigate('/login')}>
						Sign in now
					</a>
				</div>
			</main>
		);
	}

	return (
		<main className="login-page">
			<div className="login-card">
				<h1>Reset your password</h1>
				<p className="form-intro">
					{token
						? 'Choose a strong new password. The old one stops working immediately.'
						: 'This link is missing its token. Use the reset link from the email we sent you.'}
				</p>
				<form onSubmit={onSubmit}>
					<div className="admin-field">
						<label htmlFor="reset-password">New password</label>
						<PasswordInput
							id="reset-password"
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							autoComplete="new-password"
							required
							minLength={12}
						/>
						<ul className="password-rules" aria-label="Password requirements">
							{STRENGTH_RULES.map((rule, i) => (
								<li key={rule.label} className={rulesPassed[i] ? 'ok' : 'pending'}>
									{rulesPassed[i] ? '✓' : '○'} {rule.label}
								</li>
							))}
						</ul>
					</div>
					<div className="admin-field">
						<label htmlFor="reset-confirm">Confirm new password</label>
						<PasswordInput
							id="reset-confirm"
							value={confirm}
							onChange={(e) => setConfirm(e.target.value)}
							autoComplete="new-password"
							required
							minLength={12}
						/>
						{confirm && password !== confirm && (
							<p className="admin-error" role="alert">Passwords do not match.</p>
						)}
					</div>
					<button className="button primary" type="submit" disabled={busy || !strong || password !== confirm}>
						{busy ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />}
						Set new password
					</button>
					{error && <p className="admin-error" role="alert">{error}</p>}
				</form>
				<a className="login-link" href="/login">Back to sign in</a>
			</div>
		</main>
	);
}
