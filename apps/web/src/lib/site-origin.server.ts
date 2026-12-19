const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '0.0.0.0', '[::1]']);
const DEFAULT_SITE_ORIGIN = 'https://www.techfixkaro.com';

/**
 * The public origin of this site, e.g. `https://example.com`. Use it for
 * absolute URLs that leave the app — sitemap `<loc>`, canonical links, `og:url`.
 *
 * The scheme comes from the hostname because the request cannot report it: TLS
 * terminates at the proxy, so `request.url` and `X-Forwarded-Proto` both say
 * `http` even for a visitor who arrived over HTTPS. Trusting either publishes
 * `http://` URLs that only redirect, which search engines index as a second,
 * duplicate site. Every host this app is reachable on serves HTTPS except a
 * local `npm run start`, which is where the `curl` checks in the SEO skill run.
 *
 * `Host` carries the public domain, and only the origin is read, so the `.data`
 * suffix React Router adds to `request.url` on client navigations does not
 * matter.
 */
export const siteOrigin = (request: Request): string => {
	const { origin, hostname } = new URL(request.url);
	const configuredOrigin = process.env.SITE_ORIGIN ?? DEFAULT_SITE_ORIGIN;
	let canonicalOrigin: URL;

	try {
		canonicalOrigin = new URL(configuredOrigin);
	} catch {
		throw new Error('SITE_ORIGIN must be an absolute URL');
	}

	if (canonicalOrigin.protocol !== 'https:' && !LOCAL_HOSTNAMES.has(canonicalOrigin.hostname)) {
		throw new Error('SITE_ORIGIN must use HTTPS outside local development');
	}

	// Local development keeps local canonical links. Published output always uses
	// the configured canonical origin instead of the untrusted request Host.
	if (process.env.NODE_ENV !== 'production' && LOCAL_HOSTNAMES.has(hostname)) {
		return origin;
	}

	return canonicalOrigin.origin;
};
