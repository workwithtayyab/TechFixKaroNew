import { useEffect, useMemo, useState } from 'react';

type User = {
	id: string;
	email: string;
	role: string;
};

export function useAuth() {
	const [user, setUser] = useState<User | null>(null);
	const [isLoading, setIsLoading] = useState(true);

	useEffect(() => {
		const checkSession = async () => {
			try {
				const res = await fetch('/api/auth/session', {
					credentials: 'include',
				});
				if (res.ok) {
					const data = await res.json();
					setUser(data.user);
				} else {
					setUser(null);
				}
			} catch {
				setUser(null);
			} finally {
				setIsLoading(false);
			}
		};

		checkSession();
	}, []);

	const login = async (email: string, password: string) => {
		const res = await fetch('/api/auth/login', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email, password }),
			credentials: 'include',
		});
		if (res.ok) {
			const data = await res.json();
			setUser(data.user);
			return { record: data.user };
		}
		const data = await res.json().catch(() => ({}));
		throw new Error(typeof data.error === 'string' ? data.error : 'Could not sign in. Please try again.');
	};

	const logout = async () => {
		await fetch('/api/auth/logout', {
			method: 'POST',
			credentials: 'include',
		});
		setUser(null);
	};

	return useMemo(
		() => ({
			user,
			isAuthed: Boolean(user),
			isLoading,
			login,
			logout,
		}),
		[user, isLoading],
	);
}
