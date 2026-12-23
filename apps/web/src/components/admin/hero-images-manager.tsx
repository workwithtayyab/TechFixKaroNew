import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, ImagePlus, Pencil, Trash2, Upload, X, ArrowUp, ArrowDown } from 'lucide-react';
import { AdminDialog } from './admin-dialog';

type HeroImage = {
	id: string;
	title: string;
	alt_text: string;
	storage_key: string;
	mime_type: string;
	byte_size: number;
	is_active: boolean;
	display_order: number;
	created_at: string;
};

type Summary = { total: number; active: number; inactive: number };

const MAX_BYTES = 10 * 1024 * 1024;
const isImage = (file: File) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
const prettyDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;
const validMime = (file: File) => (['image/jpeg', 'image/png', 'image/webp'] as string[]).includes(file.type);
const extFor = (mime: string) => (mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg');

/** Read a server error message from a non-OK response (text or JSON). */
const errorFrom = async (res: Response): Promise<string | null> => {
	const contentType = res.headers.get('content-type') || '';
	if (contentType.includes('application/json')) {
		const data = await res.json().catch(() => ({}));
		return typeof data.error === 'string' ? data.error : null;
	}
	const body = await res.text().catch(() => '');
	return body || null;
};

export function HeroImagesManager() {
	const [images, setImages] = useState<HeroImage[]>([]);
	const [summary, setSummary] = useState<Summary>({ total: 0, active: 0, inactive: 0 });
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	// Upload new
	const [upload, setUpload] = useState<{ file: File | null; title: string; alt_text: string; preview: string | null }>({ file: null, title: '', alt_text: '', preview: null });
	const [uploading, setUploading] = useState(false);

	// Edit / replace (one at a time)
	const [editing, setEditing] = useState<HeroImage | null>(null);
	const [edit, setEdit] = useState<{ title: string; alt_text: string; file: File | null; preview: string | null }>({ title: '', alt_text: '', file: null, preview: null });
	const [saving, setSaving] = useState(false);

	// Delete confirmation
	const [pendingDelete, setPendingDelete] = useState<HeroImage | null>(null);
	const [deleteSaving, setDeleteSaving] = useState(false);

	const previewUrls = useRef<string[]>([]);

	const revoke = (url: string | null | undefined) => {
		if (url) {
			URL.revokeObjectURL(url);
			previewUrls.current = previewUrls.current.filter((u) => u !== url);
		}
	};

	const load = async () => {
		try {
			const res = await fetch('/api/admin/hero-images');
			if (!res.ok) throw new Error('Could not load hero images.');
			const data = await res.json();
			setImages(data.items ?? []);
			setSummary(data.summary ?? { total: 0, active: 0, inactive: 0 });
			setError(null);
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Could not load hero images.');
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		load();
		return () => {
			previewUrls.current.forEach(revoke);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const setUploadPreview = (file: File | null) => {
		revoke(upload.preview);
		setUpload((prev) => ({
			...prev,
			file,
			preview: file ? URL.createObjectURL(file) : null,
		}));
	};

	// ── Upload new image ──
	const onSubmitUpload = async (e: FormEvent) => {
		e.preventDefault();
		if (!upload.file || !upload.file.size) return;
		setUploading(true);
		setError(null);
		setNotice(null);
		try {
			const form = new FormData();
			form.append('file', upload.file, `${Date.now()}.${extFor(upload.file.type)}`);
			form.append('title', upload.title.trim() || 'Technician');
			form.append('alt_text', upload.alt_text.trim());
			const res = await fetch('/api/admin/hero-images/upload', { method: 'POST', body: form });
			if (!res.ok) {
				const msg = await errorFrom(res);
				throw new Error(msg || 'Could not upload image.');
			}
			setUpload({ file: null, title: '', alt_text: '', preview: null });
			revoke(upload.preview);
			setNotice('Image uploaded and added to the rotation.');
			await load();
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Could not upload image.');
		} finally {
			setUploading(false);
		}
	};

	// ── Toggle active ──
	const toggleActive = async (image: HeroImage) => {
		setBusy(true);
		setError(null);
		setNotice(null);
		try {
			const res = await fetch('/api/admin/hero-images/update', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ id: image.id, is_active: !image.is_active }),
			});
			if (!res.ok) {
				const msg = await errorFrom(res);
				throw new Error(msg || 'Could not update image.');
			}
			setNotice(image.is_active ? 'Image deactivated — removed from the rotation.' : 'Image activated — now in the rotation.');
			await load();
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Could not update image.');
		} finally {
			setBusy(false);
		}
	};

	// ── Move / reorder ──
	const move = async (image: HeroImage, direction: -1 | 1) => {
		const ordered = [...images].sort((a, b) => a.display_order - b.display_order || new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
		const index = ordered.findIndex((i) => i.id === image.id);
		const swap = index + direction;
		if (swap < 0 || swap >= ordered.length) return;
		const [a, b] = [ordered[index], ordered[swap]];
		if (a === b) return;
		// Swap their order values so the admin-defined sequence persists.
		await persistOrder(ordered.map((i) => (i.id === a.id ? b.id : i.id === b.id ? a.id : i.id)));
		setNotice('Order updated.');
	};

	const persistOrder = async (orderedIds: string[]) => {
		try {
			const res = await fetch('/api/admin/hero-images/order', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ ids: orderedIds }),
			});
			if (!res.ok) {
				const msg = await errorFrom(res);
				throw new Error(msg || 'Could not save order.');
			}
			await load();
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Could not save order.');
		}
	};

	// ── Save edits + optional replace ──
	const openEdit = (image: HeroImage) => {
		setEditing(image);
		setEdit({ title: image.title, alt_text: image.alt_text, file: null, preview: null });
	};

	const setEditPreview = (file: File | null) => {
		revoke(edit.preview);
		setEdit((prev) => ({ ...prev, file, preview: file ? URL.createObjectURL(file) : null }));
	};

	const saveEdit = async () => {
		if (!editing) return;
		setSaving(true);
		setError(null);
		setNotice(null);
		try {
			const metaChanged = edit.title.trim() !== editing.title || edit.alt_text.trim() !== editing.alt_text;
			if (metaChanged) {
				const res = await fetch('/api/admin/hero-images/update', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ id: editing.id, title: edit.title.trim() || 'Technician', alt_text: edit.alt_text.trim() }),
				});
				if (!res.ok) {
					const msg = await errorFrom(res);
					throw new Error(msg || 'Could not save changes.');
				}
			}
			if (edit.file) {
				const form = new FormData();
				form.append('id', editing.id);
				form.append('file', edit.file, `${Date.now()}.${extFor(edit.file.type)}`);
				const res = await fetch('/api/admin/hero-images/replace', { method: 'POST', body: form });
				if (!res.ok) {
					const msg = await errorFrom(res);
					throw new Error(msg || 'Could not replace image.');
				}
			}
			setNotice(metaChanged && edit.file ? 'Details and image updated.' : metaChanged ? 'Details updated.' : 'Image replaced.');
			setEditing(null);
			revoke(edit.preview);
			setEdit({ title: '', alt_text: '', file: null, preview: null });
			await load();
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Could not save changes.');
		} finally {
			setSaving(false);
		}
	};

	const remove = async (id: string) => {
		setDeleteSaving(true);
		setError(null);
		setNotice(null);
		try {
			const res = await fetch('/api/admin/hero-images/delete', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ id }),
			});
			if (!res.ok) {
				const msg = await errorFrom(res);
				throw new Error(msg || 'Could not delete image.');
			}
			setNotice('Image deleted.');
			setPendingDelete(null);
			await load();
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Could not delete image.');
		} finally {
			setDeleteSaving(false);
		}
	};

	return <div className="admin-card hero-images-card">
		<div className="hero-admin-head">
			<div>
				<h2>Hero Images Management</h2>
				<p className="admin-create-helper">Manage the technician photos that rotate in the homepage hero. Only active images appear on the public site.</p>
			</div>
		</div>

		<div className="hero-admin-stats" aria-label="Hero image summary">
			<div className="hero-stat"><span>Total</span><strong>{summary.total}</strong></div>
			<div className="hero-stat"><span>Active</span><strong>{summary.active}</strong></div>
			<div className="hero-stat"><span>Inactive</span><strong>{summary.inactive}</strong></div>
			<div className="hero-stat"><span>In rotation</span><strong>{summary.active}</strong></div>
		</div>

		{error && <p className="admin-error" role="alert">{error}</p>}
		{notice && <p className="form-success" role="status" aria-live="polite"><CheckCircle2 size={16} /> {notice}</p>}

		<form className="hero-upload-form" onSubmit={onSubmitUpload}>
			<h3 className="hero-section-label">Upload new image</h3>
			<div className="hero-upload-body">
				<div className="hero-upload-preview" aria-hidden={upload.file ? false : true}>
					{upload.preview ? <img src={upload.preview} alt="Upload preview" /> : <ImagePlus size={26} />}
					{upload.preview && <button type="button" className="hero-preview-x" aria-label="Remove selected image" onClick={() => setUploadPreview(null)}><X size={14} /></button>}
				</div>
				<div className="hero-upload-fields">
					<div className="admin-field">
						<label htmlFor="hero-upload-file">Image file</label>
						<input
							id="hero-upload-file"
							type="file"
							accept="image/jpeg,image/png,image/webp"
							disabled={uploading}
							onChange={(e) => {
								const file = e.currentTarget.files?.[0] ?? null;
								if (file && !isImage(file)) { setError('Choose a JPG, PNG or WEBP image.'); setUploadPreview(null); return; }
								if (file && file.size > MAX_BYTES) { setError('Image must be 10 MB or smaller.'); setUploadPreview(null); return; }
								setError(null);
								setUploadPreview(file);
							}}
						/>
						<small>JPG, PNG or WEBP · up to 10 MB. The preview below is local only.</small>
					</div>
					<div className="admin-field">
						<label htmlFor="hero-upload-title">Title</label>
						<input id="hero-upload-title" value={upload.title} maxLength={120} disabled={uploading} onChange={(e) => setUpload((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. CCTV installation" />
					</div>
					<div className="admin-field">
						<label htmlFor="hero-upload-alt">Alt text</label>
						<input id="hero-upload-alt" value={upload.alt_text} maxLength={200} disabled={uploading} onChange={(e) => setUpload((p) => ({ ...p, alt_text: e.target.value }))} placeholder="Described for screen readers" />
					</div>
				</div>
			</div>
			<button type="submit" className="button primary" disabled={uploading || !upload.file}>
				{uploading ? 'Uploading…' : 'Upload image'} <Upload size={16} />
			</button>
		</form>

		<h3 className="hero-section-label">Images ({images.length})</h3>
		{loading && <p className="admin-loading" role="status">Loading images…</p>}
		{!loading && images.length === 0 && (
			<div className="admin-empty hero-empty">
				<ImagePlus size={28} />
				<p>No hero images yet. Upload the first one above — it will appear in the homepage rotation.</p>
			</div>
		)}
		{!loading && images.length > 0 && (
			<div className="hero-grid">
				{[...images].sort((a, b) => a.display_order - b.display_order || new Date(a.created_at).getTime() - new Date(b.created_at).getTime()).map((image, index) => (
					<div key={image.id} data-admin-search-id={image.id}>
					<HeroCard
						key={image.id}
						image={image}
						index={index}
						canMoveUp={index > 0}
						canMoveDown={index < images.length - 1}
						disabled={busy}
						onMove={async (dir) => move(image, dir)}
						onEdit={() => openEdit(image)}
						onToggleActive={() => void toggleActive(image)}
						onDelete={() => setPendingDelete(image)}
						previewSrc={`/api/admin/hero-images/${image.id}/preview`}
					/>
					</div>
				))}
			</div>
		)}

		<AdminDialog
			open={Boolean(editing)}
			title={editing ? `Edit “${editing.title}”` : ''}
			description="Update the details, swap the photo, or toggle availability."
			onClose={() => { setEditing(null); setEdit((p) => { revoke(p.preview); return { title: '', alt_text: '', file: null, preview: null }; }); }}
			footer={<>
				<button type="button" className="button secondary" onClick={() => { setEditing(null); setEdit((p) => { revoke(p.preview); return { title: '', alt_text: '', file: null, preview: null }; }); }} disabled={saving}>Cancel</button>
				<button type="button" className="button primary" onClick={() => void saveEdit()} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
			</>}
		>
			{editing && (
				<>
					<div className="hero-edit-media">
						<img src={`/api/admin/hero-images/${editing.id}/preview`} alt={editing.title} width={160} height={107} />
						{edit.preview && <div className="hero-edit-media-new"><img src={edit.preview} alt="New image preview" width={160} height={107} /><small>New</small></div>}
					</div>
					<div className="admin-field"><label htmlFor="hero-edit-title">Title</label><input id="hero-edit-title" value={edit.title} maxLength={120} onChange={(e) => setEdit((p) => ({ ...p, title: e.target.value }))} /></div>
					<div className="admin-field"><label htmlFor="hero-edit-alt">Alt text</label><input id="hero-edit-alt" value={edit.alt_text} maxLength={200} onChange={(e) => setEdit((p) => ({ ...p, alt_text: e.target.value }))} placeholder="Described for screen readers" /></div>
					<div className="admin-field">
						<label htmlFor="hero-replace">Replace image</label>
						<p className="admin-create-helper">JPG, PNG or WEBP · up to 10 MB. The new file replaces the current one.</p>
						<input
							id="hero-replace"
							type="file"
							accept="image/jpeg,image/png,image/webp"
							onChange={(e) => {
								const file = e.currentTarget.files?.[0] ?? null;
								if (file && !isImage(file)) { setError('Replacement must be a JPG, PNG or WEBP.'); setEditPreview(null); return; }
								if (file && file.size > MAX_BYTES) { setError('Replacement image must be 10 MB or smaller.'); setEditPreview(null); return; }
								setError(null);
								setEditPreview(file);
							}}
						/>
					</div>
					<label className="admin-check"><input type="checkbox" checked={editing.is_active} disabled onChange={() => toggleActive(editing)} /> {editing.is_active ? 'Active' : 'Inactive'}</label>
				</>
			)}
		</AdminDialog>

		<AdminDialog
			open={Boolean(pendingDelete)}
			title="Delete hero image?"
			description={pendingDelete ? `“${pendingDelete.title}” and its stored file will be permanently removed.` : undefined}
			onClose={() => setPendingDelete(null)}
			footer={<>
				<button type="button" className="button secondary" onClick={() => setPendingDelete(null)} disabled={deleteSaving}>Cancel</button>
				<button type="button" className="button primary admin-danger-action" onClick={() => pendingDelete && void remove(pendingDelete.id)} disabled={deleteSaving}>{deleteSaving ? 'Deleting…' : 'Delete image'}</button>
			</>}
		/>
	</div>;
}

type HeroCardProps = {
	image: HeroImage;
	index: number;
	canMoveUp: boolean;
	canMoveDown: boolean;
	disabled: boolean;
	previewSrc: string;
	onMove: (direction: -1 | 1) => Promise<void> | void;
	onEdit: () => void;
	onToggleActive: () => void;
	onDelete: () => void;
};

function HeroCard({ image, index, canMoveUp, canMoveDown, disabled, previewSrc, onMove, onEdit, onToggleActive, onDelete }: HeroCardProps) {
	const [previewBroken, setPreviewBroken] = useState(false);
	return (
		<figure className={`hero-card${image.is_active ? '' : ' is-inactive'}`}>
			<div className="hero-card-media">
				{!previewBroken
					? <img src={previewSrc} alt={image.alt_text || image.title} width={320} height={214} loading="lazy" decoding="async" onError={() => setPreviewBroken(true)} />
					: <div className="hero-card-media-missing" aria-hidden="true"><ImagePlus size={22} /><small>Preview unavailable</small></div>}
				<span className={`admin-badge${image.is_active ? '' : ' inactive'}`}>{image.is_active ? 'Active' : 'Inactive'}</span>
				<span className="hero-card-order" aria-label={`Display position ${index + 1}`}>{String(index + 1).padStart(2, '0')}</span>
			</div>
			<figcaption className="hero-card-info">
				<h3>{image.title}</h3>
				<p>{image.alt_text || 'No alt text'}</p>
				<div className="admin-row-meta"><span>{kb(image.byte_size)}</span><span>Uploaded {prettyDate(image.created_at)}</span></div>
			</figcaption>
			<div className="hero-card-actions">
				<button type="button" className="icon-btn" aria-label="Move up" disabled={!canMoveUp || disabled} onClick={() => onMove(-1)}><ArrowUp size={16} /></button>
				<button type="button" className="icon-btn" aria-label="Move down" disabled={!canMoveDown || disabled} onClick={() => onMove(1)}><ArrowDown size={16} /></button>
				<button type="button" className="icon-btn" aria-label={`Edit ${image.title}`} onClick={onEdit}><Pencil size={16} /></button>
				<button type="button" className="icon-btn" aria-label={image.is_active ? 'Deactivate image' : 'Activate image'} disabled={disabled} onClick={onToggleActive}><Eye size={16} /></button>
				<button type="button" className="icon-btn danger" aria-label={`Delete ${image.title}`} onClick={onDelete}><Trash2 size={16} /></button>
			</div>
		</figure>
	);
}
