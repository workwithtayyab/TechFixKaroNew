import { PasswordInput } from '@/components/password-input';
import { useState, type FormEvent } from 'react';
import { redirect, useNavigate } from 'react-router';
import type { Route } from './+types/login';
import { seo } from '@/lib/seo';
import { ArrowRight } from 'lucide-react';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, { title: 'Admin Sign In · TechFixKaro', description: 'Sign in to the TechFixKaro admin panel to manage service listings.', noindex: true });
}

export async function loader({ request }: Route.LoaderArgs) {
	const origin = new URL(request.url).origin;
	const res = await fetch(`${origin}/api/auth`, { headers: request.headers });
	if (res.ok) {
		const { user } = await res.json();
		throw redirect(user?.role === 'technician' ? '/staff' : '/admin');
	}
	return null;
}

export default function LoginPage() {
	const navigate = useNavigate();
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [code, setCode] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [mfaNeeded, setMfaNeeded] = useState(false);

	// Forgot-password: request a reset link for the email. In dev (no mail
	// provider) the response carries the link so the flow can be tested.
	const [resetSent, setResetSent] = useState(false);
	const [devReset, setDevReset] = useState<{ token: string; resetUrl: string } | null>(null);
	const [resetBusy, setResetBusy] = useState(false);

	const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setLoading(true);
		setError(null);
		setResetSent(false);
		setDevReset(null);
		try {
			const res = await fetch('/api/auth/login', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email, password, code }),
				credentials: 'same-origin',
			});
			if (res.ok) {
				const data = await res.json();
				navigate(data.user?.role === 'technician' ? '/staff' : '/admin');
			} else if (res.status === 401) {
				const data = await res.json().catch(() => ({}));
				const msg = typeof data.error === 'string' ? data.error : 'Invalid email or password.';
				if (msg === 'Enter the authentication code.') {
					setMfaNeeded(true);
					setError('Enter the authentication code from your authenticator app.');
				} else if (msg === 'Authentication code is invalid.') {
					setMfaNeeded(true);
					setError('Authentication code is invalid. Use the current code from your app.');
				} else {
					setMfaNeeded(false);
					setError(msg);
				}
			} else if (res.status === 400) {
				setMfaNeeded(false);
				setError('Invalid email or password.');
			} else if (res.status === 429) {
				setError('Too many sign-in attempts. Please wait before trying again.');
			} else {
				setError('Sign-in is temporarily unavailable. Check that the server is running and try again.');
			}
		} catch {
			setError('Could not reach the sign-in service. Check that the server is running and try again.');
		} finally {
			setLoading(false);
		}
	};

	const onForgotPassword = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setResetBusy(true);
		setError(null);
		setDevReset(null);
		try {
			const res = await fetch('/api/auth/password-reset', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email }),
				credentials: 'same-origin',
			});
			const data = await res.json().catch(() => ({}));
			if (res.status === 429) {
				setError('Too many reset requests. Please wait an hour and try again.');
			} else if (res.ok) {
				setResetSent(true);
				if (data.dev?.token && data.dev?.resetUrl) {
					setDevReset({ token: data.dev.token, resetUrl: data.dev.resetUrl });
				}
			} else {
				setError(typeof data.error === 'string' ? data.error : 'Could not start a password reset. Try again.');
			}
		} catch {
			setError('Could not reach the sign-in service. Check that the server is running and try again.');
		} finally {
			setResetBusy(false);
		}
	};

	return (
		<main className="login-page">
			<div className="login-card">
				<h1>Admin sign in</h1>
				<p className="form-intro">Sign in to manage TechFixKaro services.</p>
				<form onSubmit={onSubmit}>
					<div className="admin-field">
						<label htmlFor="login-email">Email address</label>
						<input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
					</div>
					<div className="admin-field">
						<label htmlFor="login-password">Password</label>
						<PasswordInput id="login-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
					</div>
					{(mfaNeeded || code !== '') && (
						<div className="admin-field">
							<label htmlFor="login-code">Authentication code</label>
							<input
								id="login-code"
								type="text"
								inputMode="numeric"
								pattern="[0-9]*"
								maxLength={6}
								value={code}
								onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
								autoComplete="one-time-code"
								aria-label="6-digit authentication code"
							/>
						</div>
					)}
					<button className="button primary" type="submit" disabled={loading}>
						{loading ? 'Signing in…' : 'Sign in'} <ArrowRight size={18} />
					</button>
				</form>
				{error && <p className="admin-error" role="alert">{error}</p>}
				<form onSubmit={onForgotPassword} className="login-forgot">
					<div className="admin-field">
						<label htmlFor="forgot-email">Forgot your password?</label>
						<input
							id="forgot-email"
							type="email"
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							autoComplete="email"
							required
						/>
						<small className="admin-field-note">
							We'll send a reset link to this address. The link is valid for 30 minutes and can be used once.
						</small>
					</div>
					<button className="button secondary" type="submit" disabled={resetBusy}>
						{resetBusy ? 'Sending…' : 'Send reset link'}
					</button>
				</form>
				{resetSent && !devReset && (
					<p className="admin-success" role="status">
						Reset link sent. Check your inbox for an email from TechFixKaro (and spam, just in case).
					</p>
				)}
				{devReset && (
					<p className="admin-success" role="status">
						<span>
							Dev reset link: <a href={devReset.resetUrl}>{devReset.resetUrl}</a>
						</span>
					</p>
				)}
				<a className="login-link" href="/#home">Back to site</a>
			</div>
		</main>
	);
}
