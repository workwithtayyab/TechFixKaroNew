export type ApiRequestSample = { path: string; status: number; durationMs: number; at: string };
export type ReliabilitySnapshot = {
	vitals: { lcp: number | null; cls: number | null; inp: number | null; ttfb: number | null; load: number | null };
	requests: ApiRequestSample[];
};

const STORAGE_KEY = 'techfixkaro-reliability-v1';
const CHANGE_EVENT = 'techfixkaro:reliability-change';
const emptySnapshot = (): ReliabilitySnapshot => ({ vitals: { lcp: null, cls: null, inp: null, ttfb: null, load: null }, requests: [] });

export function readReliabilitySnapshot(): ReliabilitySnapshot {
	try {
		const parsed = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || 'null') as Partial<ReliabilitySnapshot> | null;
		if (!parsed || typeof parsed !== 'object') return emptySnapshot();
		return {
			vitals: { ...emptySnapshot().vitals, ...(parsed.vitals || {}) },
			requests: Array.isArray(parsed.requests) ? parsed.requests.slice(-100) : [],
		};
	} catch {
		return emptySnapshot();
	}
}

function writeSnapshot(snapshot: ReliabilitySnapshot) {
	try {
		window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
		window.dispatchEvent(new Event(CHANGE_EVENT));
	} catch {
		// Diagnostics are optional; private browsing or a full session store must not affect the app.
	}
}

export function updateReliabilityVitals(update: Partial<ReliabilitySnapshot['vitals']>) {
	const snapshot = readReliabilitySnapshot();
	writeSnapshot({ ...snapshot, vitals: { ...snapshot.vitals, ...update } });
}

export function recordApiRequest(path: string, status: number, durationMs: number) {
	const snapshot = readReliabilitySnapshot();
	const safePath = path.split('/').map((segment) => (/^\d+$/.test(segment) || /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(segment) || segment.length > 32 ? ':id' : segment)).join('/');
	writeSnapshot({
		...snapshot,
		requests: [...snapshot.requests, { path: safePath, status, durationMs: Math.round(durationMs), at: new Date().toISOString() }].slice(-100),
	});
}

export function clearReliabilitySnapshot() {
	writeSnapshot(emptySnapshot());
}

export function reliabilityChangeEventName() {
	return CHANGE_EVENT;
}
