import { useEffect, useState } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';

type Section = 'services' | 'orders' | 'employees' | 'enquiries' | 'admins' | 'hero-images' | 'content';
type Result = { section: Section; id: string; title: string; detail: string };
const labels: Record<Section, string> = { services: 'Services', orders: 'Orders', employees: 'Employees', enquiries: 'Enquiries', admins: 'Admins', 'hero-images': 'Hero images', content: 'Site content' };

export function AdminGlobalSearch({ onNavigate }: { onNavigate: (section: Section) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const value = query.trim();
    if (value.length < 2) { setResults([]); setLoading(false); setError(''); return; }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch(`/api/admin/search?q=${encodeURIComponent(value)}`, { credentials: 'include' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Search is unavailable.');
        if (!cancelled) { setResults(Array.isArray(data.items) ? data.items : []); setError(''); }
      } catch (cause) {
        if (!cancelled) { setResults([]); setError(cause instanceof Error ? cause.message : 'Search is unavailable.'); }
      } finally { if (!cancelled) setLoading(false); }
    }, 180);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query]);

  const select = (result: Result) => {
    setOpen(false);
    onNavigate(result.section);
    window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(`[data-admin-search-id="${CSS.escape(result.id)}"]`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target?.classList.add('admin-search-target');
      window.setTimeout(() => target?.classList.remove('admin-search-target'), 1800);
    }, 300);
  };

  return <div className="admin-global-search" onKeyDown={(event) => { if (event.key === 'Escape') { setOpen(false); (event.target as HTMLElement).blur(); } }}>
    <label className="admin-global-search-field">
      <Search size={18} aria-hidden="true" />
      <input type="search" value={query} onFocus={() => setOpen(true)} onChange={(event) => { setQuery(event.target.value); setOpen(true); }} placeholder="Search anything in admin…" aria-label="Search across admin panel" aria-expanded={open} aria-controls="admin-global-search-results" />
      {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); setOpen(false); }}><X size={16}/></button>}
      <kbd>Esc</kbd>
    </label>
    {open && query.trim().length >= 2 && <div className="admin-global-search-results" id="admin-global-search-results" role="listbox" aria-label="Admin search results">
      {loading && <p className="admin-global-search-state">Searching all admin sections…</p>}
      {!loading && error && <p className="admin-global-search-state" role="alert">{error}</p>}
      {!loading && !error && results.length === 0 && <p className="admin-global-search-state">No matching admin records found.</p>}
      {!loading && results.map((result) => <button type="button" role="option" aria-selected="false" className="admin-global-search-result" key={`${result.section}-${result.id}`} onClick={() => select(result)}>
        <span className="admin-global-search-result-copy"><small>{labels[result.section]}</small><strong>{result.title}</strong><span>{result.detail}</span></span><ArrowUpRight size={16} aria-hidden="true" />
      </button>)}
      {!loading && results.length > 0 && <p className="admin-global-search-hint">Showing up to 60 matches · Select a result to open its section</p>}
    </div>}
  </div>;
}

