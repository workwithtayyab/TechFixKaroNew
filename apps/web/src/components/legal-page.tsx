import type { ReactNode } from 'react';

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
	return (
		<main className="legal-page">
			<header className="legal-header">
				<p className="legal-eyebrow">TECELIX SOLUTIONS PVT. LTD. · TECHFIXKARO</p>
				<h1>{title}</h1>
				<p>Last updated: {updated}</p>
			</header>
			<div className="legal-content">{children}</div>
		</main>
	);
}
