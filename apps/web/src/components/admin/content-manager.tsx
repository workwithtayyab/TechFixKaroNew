import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';

const FIELD_LABELS: Record<string, string> = {
	contactEmail: 'TechFixKaro contact email', vtechBazaarEmail: 'VtechBazaar contact email', website: 'Website URL', locationCity: 'Location',
	registeredName: 'Registered business name', headOffice: 'Head office',
	serviceCoverage: 'Service coverage', aboutHeroHeadline: 'About page headline',
	aboutHeroIntro: 'About page introduction', aboutOverview: 'Company overview',
	visionText: 'Vision statement', missionText: 'Mission statement', contactPhone: 'Contact phone',
};
const FIELD_GROUPS = [
	{ id: 'contact', title: 'Contact and location', keys: ['contactEmail', 'vtechBazaarEmail', 'contactPhone', 'website', 'locationCity', 'headOffice', 'serviceCoverage'] },
	{ id: 'company', title: 'Company details', keys: ['registeredName', 'visionText', 'missionText'] },
	{ id: 'about', title: 'About page', keys: ['aboutHeroHeadline', 'aboutHeroIntro', 'aboutOverview'] },
];
const MULTILINE_FIELDS = new Set(['serviceCoverage', 'visionText', 'missionText', 'aboutHeroHeadline', 'aboutHeroIntro', 'aboutOverview']);

export function ContentManager() {
	const [savedSettings, setSavedSettings] = useState<Record<string, string>>({});
	const [settings, setSettings] = useState<Record<string, string>>({});
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [loadError, setLoadError] = useState('');
	const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
	const [savedMessage, setSavedMessage] = useState('');
	const dirtyKeys = useMemo(() => Object.keys(settings).filter((key) => settings[key] !== savedSettings[key]), [settings, savedSettings]);

	useEffect(() => {
		let mounted = true;
		fetch('/api/admin/settings')
			.then(async (response) => {
				if (!response.ok) throw new Error('Could not load site content. Refresh the page to try again.');
				return response.json();
			})
			.then((data) => {
				if (!mounted) return;
				const values = (data.items || {}) as Record<string, string>;
				setSettings(values);
				setSavedSettings(values);
			})
			.catch((error: unknown) => { if (mounted) setLoadError(error instanceof Error ? error.message : 'Could not load site content.'); })
			.finally(() => { if (mounted) setLoading(false); });
		return () => { mounted = false; };
	}, []);

	const save = async () => {
		if (!dirtyKeys.length || saving) return;
		setSaving(true);
		setSavedMessage('');
		setFieldErrors({});
		const results = await Promise.all(dirtyKeys.map(async (key) => {
			try {
				const response = await fetch('/api/admin/settings/save', {
					method: 'POST', headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ key, value: settings[key] }),
				});
				if (!response.ok) throw new Error('Could not save this field. Try again.');
				return { key, ok: true as const };
			} catch (error) {
				return { key, ok: false as const, message: error instanceof Error ? error.message : 'Could not save this field. Try again.' };
			}
		}));
		const nextSaved = { ...savedSettings };
		const nextErrors: Record<string, string> = {};
		for (const result of results) {
			if (result.ok) nextSaved[result.key] = settings[result.key];
			else nextErrors[result.key] = result.message;
		}
		setSavedSettings(nextSaved);
		setFieldErrors(nextErrors);
		setSaving(false);
		if (results.every((result) => result.ok)) setSavedMessage('All changes saved.');
		else if (results.some((result) => result.ok)) setSavedMessage('Some changes were saved. Review the fields with errors and try again.');
	};

	if (loading) return <section className="admin-card" role="status">Loading site content…</section>;
	if (loadError) return <section className="admin-card"><p className="admin-error" role="alert">{loadError}</p></section>;

	return (
		<section className="admin-card content-manager">
			<div className="content-manager-heading"><div><h2>Site content</h2><p>Edit the text and contact details shown on your public site.</p></div>
				<button type="button" className="button primary content-save-button" disabled={!dirtyKeys.length || saving} onClick={() => void save()}><Save size={16}/>{saving ? 'Saving…' : 'Save changes'}</button>
			</div>
			{dirtyKeys.length > 0 && <p className="content-unsaved" role="status">You have {dirtyKeys.length} unsaved {dirtyKeys.length === 1 ? 'change' : 'changes'}.</p>}
			{savedMessage && <p className={Object.keys(fieldErrors).length ? 'admin-error' : 'form-success'} role={Object.keys(fieldErrors).length ? 'alert' : 'status'}>{!Object.keys(fieldErrors).length && <CheckCircle2 size={18}/>} {savedMessage}</p>}
			{FIELD_GROUPS.map((group) => {
				const keys = group.keys.filter((key) => key in settings);
				if (!keys.length) return null;
				return <section className="content-settings-group" key={group.id} aria-labelledby={`content-group-${group.id}`}><h3 id={`content-group-${group.id}`}>{group.title}</h3>
					{keys.map((key) => <div className="admin-field" key={key} data-admin-search-id={key}>
						<label htmlFor={`site-content-${key}`}>{FIELD_LABELS[key] || key}</label>
						{MULTILINE_FIELDS.has(key)
							? <textarea id={`site-content-${key}`} value={settings[key] ?? ''} aria-invalid={Boolean(fieldErrors[key])} aria-describedby={fieldErrors[key] ? `site-content-error-${key}` : undefined} onChange={(event) => { setSettings({ ...settings, [key]: event.target.value }); setFieldErrors((current) => { const next = { ...current }; delete next[key]; return next; }); setSavedMessage(''); }}/>
							: <input id={`site-content-${key}`} type={key === 'contactEmail' ? 'email' : key === 'website' ? 'url' : 'text'} value={settings[key] ?? ''} aria-invalid={Boolean(fieldErrors[key])} aria-describedby={fieldErrors[key] ? `site-content-error-${key}` : undefined} onChange={(event) => { setSettings({ ...settings, [key]: event.target.value }); setFieldErrors((current) => { const next = { ...current }; delete next[key]; return next; }); setSavedMessage(''); }}/>}
						{fieldErrors[key] && <small className="admin-error" id={`site-content-error-${key}`} role="alert">{fieldErrors[key]}</small>}
					</div>)}
				</section>;
			})}
		</section>
	);
}
