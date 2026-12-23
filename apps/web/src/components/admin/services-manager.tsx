import { useRef, useState, useEffect, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, ImagePlus, Pencil, Trash2, X } from 'lucide-react';
import { getServiceIcon, ICON_OPTIONS, type Service } from '@/lib/service-icons';
import { AdminDialog } from './admin-dialog';

const CATEGORIES = ['Security', 'Computer & IT', 'Networks', 'Data recovery', 'Business support', 'Other'];
const MAX_BYTES = 10 * 1024 * 1024;
const isServiceImage = (file: File) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
const extFor = (mime: string) => (mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg');

/** Read a server error message from a non-OK response (text or JSON). */
const errorFrom = async (res: Response): Promise<string> => {
	const contentType = res.headers.get('content-type') || '';
	if (contentType.includes('application/json')) {
		const data = await res.json().catch(() => ({}));
		return typeof data.error === 'string' ? data.error : 'Could not complete the request.';
	}
	const body = await res.text().catch(() => '');
	return body || 'Could not complete the request.';
};

const serviceImageUrl = (id: string) => `/api/admin/service-images/${id}`;

export function ServicesManager() {
	const [services, setServices] = useState<Service[]>([]);
	const [loading, setLoading] = useState(true);
	const emptyForm = { id: '', name: '', description: '', category: 'Security', category_summary: '', icon: 'camera', ordering: 0, is_active: true, price_amount: '', price_type: 'unlisted' as 'starting' | 'on_request' | 'unlisted' };
	const [form, setForm] = useState(emptyForm);
	const [editing, setEditing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [success, setSuccess] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [pendingDelete, setPendingDelete] = useState<Service | null>(null);
	const [deleteSaving, setDeleteSaving] = useState(false);

	// Service image (added / replaced / removed from this form)
	const [imageFile, setImageFile] = useState<File | null>(null);
	const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
	const [removeImage, setRemoveImage] = useState(false);
	const previewUrls = useRef<string[]>([]);

	const revoke = (url: string | null | undefined) => {
		if (url) {
			URL.revokeObjectURL(url);
			previewUrls.current = previewUrls.current.filter((u) => u !== url);
		}
	};

	const resetImageState = () => {
		revoke(imageObjectUrl);
		setImageFile(null);
		setImageObjectUrl(null);
		setRemoveImage(false);
	};

	const fetchServices = async () => {
		try {
			const res = await fetch('/api/admin/services');
			if (!res.ok) throw new Error('Could not load services.');
			const data = await res.json();
			setServices(data.items);
			setError(null);
		} catch {
			setError('Could not load services. Refresh the page to try again.');
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		fetchServices();
		return () => {
			previewUrls.current.forEach(revoke);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// The image currently stored for the service being edited, if any.
	const editingService = editing ? services.find((s) => s.id === form.id) : undefined;
	const currentImageSrc = editingService?.image_storage_key ? serviceImageUrl(form.id) : '';

	const onFileChange = (file: File | null) => {
		revoke(imageObjectUrl);
		setImageObjectUrl(null);
		setRemoveImage(false);
		if (!file) {
			setImageFile(null);
			return;
		}
		if (!isServiceImage(file)) {
			setImageFile(null);
			setError('Choose a JPG, PNG or WEBP image.');
			return;
		}
		if (file.size > MAX_BYTES) {
			setImageFile(null);
			setError('Image must be 10 MB or smaller.');
			return;
		}
		setError(null);
		setImageFile(file);
		const url = URL.createObjectURL(file);
		previewUrls.current.push(url);
		setImageObjectUrl(url);
	};

	const openEdit = (s: Service) => {
		setForm({ id: s.id, name: s.name, description: s.description, category: s.category || 'Other', category_summary: s.category_summary || '', icon: s.icon, ordering: s.ordering, is_active: s.is_active, price_amount: s.price_amount == null ? '' : String(s.price_amount), price_type: s.price_type || 'unlisted' });
		setEditing(true);
		resetImageState();
		setError(null);
		setSuccess(null);
	};

	const clearForm = () => {
		setForm(emptyForm);
		setEditing(false);
		resetImageState();
	};

	const onSubmit = async (e: FormEvent) => {
		e.preventDefault();
		setSaving(true);
		setError(null);
		setSuccess(null);
		try {
			// 1) Save the service fields (new or updated) — returns the id.
			const res = await fetch('/api/admin/services/upsert', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ ...form, price_amount: form.price_amount === '' ? null : Number(form.price_amount) }),
			});
			if (!res.ok) throw new Error((await res.text()) || 'Could not save service.');
			const data = await res.json().catch(() => ({}));
			const serviceId: string = data.id || form.id;

			// 2) Handle the image: upload a new/selected file, or remove the current one.
			if (imageFile) {
				const fd = new FormData();
				fd.append('id', serviceId);
				fd.append('file', imageFile, `${Date.now()}.${extFor(imageFile.type)}`);
				const imageRes = await fetch('/api/admin/services/image', { method: 'POST', body: fd });
				if (!imageRes.ok) throw new Error(await errorFrom(imageRes));
			} else if (removeImage && currentImageSrc) {
				const imageRes = await fetch('/api/admin/services/image/delete', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ id: serviceId }),
				});
				if (!imageRes.ok) throw new Error(await errorFrom(imageRes));
			}

			setSuccess(editing ? 'Service updated.' : 'Service added.');
			clearForm();
			await fetchServices();
		} catch (saveError) {
			setError(saveError instanceof Error ? saveError.message : 'Could not save service.');
		} finally {
			setSaving(false);
		}
	};

	const onDelete = async (id: string) => {
		setDeleteSaving(true);
		try {
			const res = await fetch('/api/admin/services/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
			if (!res.ok) throw new Error('Could not delete service. Try again.');
			setSuccess('Service deleted.'); setPendingDelete(null); await fetchServices();
		} catch (deleteError) { setError(deleteError instanceof Error ? deleteError.message : 'Could not delete service.'); }
		finally { setDeleteSaving(false); }
	};

	const visiblePreview = imageFile ? (imageObjectUrl ?? '') : (removeImage ? '' : currentImageSrc);

	return (
		<><div className="admin-grid services-admin">
			<div className="admin-card admin-create-card">
				<h2>{editing ? 'Edit service' : 'Add service'}</h2>
				<p className="admin-create-helper">Add a service customers can find and request on the website.</p>
				<form className="services-create-form" onSubmit={onSubmit}>
					<div className="admin-field">
						<label htmlFor="service-name">Name</label>
						<input id="service-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
					</div>
					<div className="admin-field">
						<label htmlFor="service-description">Description</label>
						<textarea id="service-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required />
					</div>
					<div className="admin-field">
						<label htmlFor="service-category">Category name</label>
						<select id="service-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
							{CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
						</select>
					</div>
					<div className="admin-field">
						<label htmlFor="service-category-summary">Category summary</label>
						<input id="service-category-summary" value={form.category_summary || ''} onChange={(e) => setForm({ ...form, category_summary: e.target.value })} placeholder="Brief summary of category" />
					</div>
					<div className="admin-field">
						<label htmlFor="service-icon">Icon</label>
						<select id="service-icon" value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })}>
							{ICON_OPTIONS.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
						</select>
					</div>

					<div className="admin-field service-image-field">
						<label htmlFor="service-image">Service image</label>
						<div className="service-image-body">
							<div className="service-image-preview" aria-hidden={visiblePreview ? false : true}>
								{visiblePreview
									? <img src={visiblePreview} alt="Service image preview" />
									: <ImagePlus size={22} />}
								{visiblePreview && <button type="button" className="service-image-remove-preview" aria-label="Remove selected image" onClick={() => { onFileChange(null); if (currentImageSrc) setRemoveImage(true); }}><X size={13} /></button>}
							</div>
							<div className="service-image-actions">
								<input
									id="service-image"
									type="file"
									accept="image/jpeg,image/png,image/webp"
									disabled={saving}
									onChange={(e) => onFileChange(e.currentTarget.files?.[0] ?? null)}
								/>
								<small>JPG, PNG or WEBP · up to 10 MB. Leave blank to keep the current image.</small>
								{currentImageSrc && !imageFile && !removeImage && (
									<button type="button" className="button secondary service-image-remove" disabled={saving} onClick={() => { onFileChange(null); setRemoveImage(true); }}>Remove current image</button>
								)}
							</div>
						</div>
					</div>

					<div className="admin-field"><label htmlFor="service-price-type">Price display</label><select id="service-price-type" value={form.price_type} onChange={(e) => setForm({ ...form, price_type: e.target.value as typeof form.price_type })}><option value="starting">Starting price</option><option value="on_request">Contact for pricing</option><option value="unlisted">Not listed</option></select></div>
					{form.price_type === 'starting' && <div className="admin-field"><label htmlFor="service-price">Starting price (INR)</label><input id="service-price" type="number" min="1" step="1" value={form.price_amount} onChange={(e) => setForm({ ...form, price_amount: e.target.value })} required/><small>Customer pays cash after the service is completed.</small></div>}
					<div className="admin-field">
						<label htmlFor="service-ordering">Ordering</label>
						<input id="service-ordering" type="number" value={form.ordering} onChange={(e) => setForm({ ...form, ordering: Number(e.target.value) })} />
					</div>
					<div className="admin-field">
						<label className="admin-check">
							<input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
							Active
						</label>
					</div>
					<div className="services-form-actions">
						<button className="button primary" type="submit" disabled={saving}>
							{saving ? 'Saving…' : editing ? 'Save changes' : 'Add service'} <ArrowRight size={18} />
						</button>
						{editing && (
							<button type="button" className="button secondary" onClick={() => { clearForm(); setError(null); setSuccess(null); }} disabled={saving}>
								Cancel
							</button>
						)}
					</div>
					{error && <p className="admin-error" role="alert">{error}</p>}
					{success && <p className="form-success" role="status" aria-live="polite"><CheckCircle2 size={18} /> {success}</p>}
				</form>
			</div>
			<div className="admin-card">
				<h2>Services ({services.length})</h2>
				{loading && <p className="admin-loading" role="status">Loading services…</p>}
				{!loading && error && <p className="admin-error" role="alert">{error}</p>}
				{!loading && !error && services.length === 0 && <p className="admin-empty">No services yet. Add the first one using the form.</p>}
				<div className="admin-list">
					{services.map((s) => {
						const Icon = getServiceIcon(s.icon);
						const thumb = s.image_storage_key ? serviceImageUrl(s.id) : '';
						return (
							<div className="admin-row" key={s.id} data-admin-search-id={s.id}>
								<div className="service-icon" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
									{thumb
										? <img className="service-icon-thumb" src={thumb} alt="" width={48} height={48} loading="lazy" decoding="async" />
										: <Icon size={24} strokeWidth={1.5} />}
								</div>
								<div className="admin-row-info">
									<h3>{s.name}</h3>
									<p>{s.description}</p>
									<div className="admin-row-meta"><span>{s.category || 'Other'}</span><span>{s.price_type === 'starting' && Number(s.price_amount) > 0 ? `Starts at ₹${Number(s.price_amount).toLocaleString('en-IN')}` : s.price_type === 'on_request' ? 'Contact for pricing' : 'Price not listed'}</span></div>
									<div className="admin-row-meta">
										<span>Order: {s.ordering ?? 0}</span>
										<span className={`admin-badge${s.is_active ? '' : ' inactive'}`}>{s.is_active ? 'Active' : 'Hidden'}</span>
									</div>
								</div>
								<div className="admin-row-actions">
						<button type="button" aria-label={`Edit ${s.name}`} className="icon-btn" onClick={() => openEdit(s)}><Pencil size={16} /></button>
									<button type="button" aria-label={`Delete ${s.name}`} className="icon-btn danger" onClick={() => setPendingDelete(s)}><Trash2 size={16} /></button>
								</div>
							</div>
						);
					})}
				</div>
			</div>
		</div><AdminDialog open={Boolean(pendingDelete)} title="Delete service?" description={pendingDelete ? `"${pendingDelete.name}" will be removed from the service list.` : undefined} onClose={() => setPendingDelete(null)} footer={<><button type="button" className="button secondary" onClick={() => setPendingDelete(null)}>Cancel</button><button type="button" className="button primary admin-danger-action" disabled={deleteSaving || !pendingDelete} onClick={() => pendingDelete && void onDelete(pendingDelete.id)}>{deleteSaving ? 'Deleting…' : 'Delete service'}</button></>} /></>
	);
}
