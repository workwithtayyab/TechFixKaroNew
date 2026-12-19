import { useEffect } from 'react';
import { readReliabilitySnapshot, recordApiRequest, updateReliabilityVitals } from '@/lib/reliability.client';

/** In-tab diagnostics only. Captures timings and endpoint/status, never request data or response bodies. */
export function ReliabilityTelemetry() {
	useEffect(() => {
		const originalFetch = window.fetch;
		const trackedFetch: typeof window.fetch = (input, init) => {
			let url: URL | null = null;
			try { url = new URL(input instanceof Request ? input.url : String(input), window.location.href); } catch { /* Ignore malformed URLs. */ }
			const shouldTrack = url?.origin === window.location.origin && url.pathname.startsWith('/api/') && url.pathname !== '/api/health';
			const endpointPath = shouldTrack && url ? url.pathname : null;
			const startedAt = performance.now();
			return originalFetch.call(window, input, init).then((response) => {
				if (endpointPath) recordApiRequest(endpointPath, response.status, performance.now() - startedAt);
				return response;
			}).catch((error: unknown) => {
				if (endpointPath) recordApiRequest(endpointPath, 0, performance.now() - startedAt);
				throw error;
			});
		};
		window.fetch = trackedFetch;

		const observers: PerformanceObserver[] = [];
		const interactions = new Map<number, number>();
		const observe = (type: string, onEntry: (entry: PerformanceEntry) => void, options?: PerformanceObserverInit & { durationThreshold?: number }) => {
			if (!PerformanceObserver.supportedEntryTypes?.includes(type)) return;
			try {
				const observer = new PerformanceObserver((list) => list.getEntries().forEach(onEntry));
				observer.observe({ type, buffered: true, ...options } as PerformanceObserverInit);
				observers.push(observer);
			} catch { /* Web Vitals are progressive enhancement. */ }
		};

		observe('largest-contentful-paint', (entry) => updateReliabilityVitals({ lcp: Math.round(entry.startTime) }));
		observe('layout-shift', (entry) => {
			if (!(entry as PerformanceEntry & { hadRecentInput?: boolean }).hadRecentInput) {
				const current = (readReliabilitySnapshot().vitals.cls ?? 0) + ((entry as PerformanceEntry & { value?: number }).value ?? 0);
				updateReliabilityVitals({ cls: Number(current.toFixed(3)) });
			}
		});
		observe('event', (entry) => {
			const interactionId = (entry as PerformanceEntry & { interactionId?: number }).interactionId;
			if (!interactionId) return;
			interactions.set(interactionId, Math.max(interactions.get(interactionId) ?? 0, entry.duration));
			const durations = [...interactions.values()].sort((a, b) => a - b);
			const p98Index = Math.min(durations.length - 1, Math.floor(durations.length * 0.98));
			updateReliabilityVitals({ inp: Math.round(durations[p98Index]) });
		}, { durationThreshold: 40 });

		const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
		if (navigation) {
			updateReliabilityVitals({ ttfb: Math.round(navigation.responseStart - navigation.startTime) });
			const recordLoad = () => updateReliabilityVitals({ load: Math.round(navigation.loadEventEnd - navigation.startTime) });
			if (navigation.loadEventEnd > 0) recordLoad();
			else window.addEventListener('load', recordLoad, { once: true });
		}

		return () => {
			observers.forEach((observer) => observer.disconnect());
			if (window.fetch === trackedFetch) window.fetch = originalFetch;
		};
	}, []);

	return null;
}
