import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

type AdminDialogProps = {
	open: boolean;
	title: string;
	description?: string;
	children?: ReactNode;
	onClose: () => void;
	footer?: ReactNode;
};

export function AdminDialog({ open, title, description, children, onClose, footer }: AdminDialogProps) {
	const ref = useRef<HTMLDialogElement>(null);
	const titleId = useId();
	const descriptionId = useId();

	useEffect(() => {
		const dialog = ref.current;
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	}, [open]);

	return (
		<dialog
			ref={ref}
			className="admin-dialog"
			aria-labelledby={titleId}
			aria-describedby={description ? descriptionId : undefined}
			onClose={onClose}
			onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
		>
			<header className="admin-dialog-header">
				<div><h2 id={titleId}>{title}</h2>{description && <p id={descriptionId}>{description}</p>}</div>
				<button type="button" className="icon-btn" aria-label="Close dialog" onClick={onClose}><X size={18}/></button>
			</header>
			<div className="admin-dialog-content">{children}</div>
			{footer && <footer className="admin-dialog-footer">{footer}</footer>}
		</dialog>
	);
}
