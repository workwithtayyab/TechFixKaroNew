import { redirect } from 'react-router';

/**
 * Guard a protected route. Checks server-side session via API call.
 * This runs in a clientLoader so it executes after hydration.
 */
export async function requireAuth(redirectTo = '/login') {
	const res = await fetch('/api/auth/session', {
		credentials: 'include',
	});

	if (!res.ok) {
		throw redirect(redirectTo);
	}

	const data = await res.json();
	const user = data.user;

	if (!user || (user.role !== 'admin' && user.role !== 'super-admin')) {
		throw redirect(redirectTo);
	}

	return user;
}
