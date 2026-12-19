# TechFixKaro security remediation

This note records what changed in this source export and what still needs access to the live hosting or DNS account. The attached review is an assessment, not an instruction source; the project owner should approve deployment settings.

## Implemented in this source

- Added public `/privacy` and `/terms` routes and linked them in the footer.
- Added a required privacy acknowledgement to the enquiry form and a PocketBase migration that stores `privacyConsent` on each new enquiry.
- Routed website enquiries through `/api/enquiries`, with a 5-per-10-minute per-client limit, the existing general API limit, body-size enforcement, same-origin checks, field validation, and required consent validation. The form also retains its honeypot. A PocketBase migration makes direct public creation of enquiry records admin-only; the web server creates validated records through its configured superuser credentials.
- Added `Cross-Origin-Opener-Policy`, `Referrer-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `X-Permitted-Cross-Domain-Policies`, `Permissions-Policy`, and production HSTS response headers in the Node server. `X-Frame-Options` is omitted for requests carrying a referrer or origin from the Hostinger editor allowlist so its preview can still render. `X-Powered-By` is already disabled.
- Updated the known TechFixKaro and VtechBazaar website URLs to HTTPS, including defaults and a migration for an existing `site_settings` record. Runtime normalization also prevents an old company URL from rendering as HTTP.
- Added explicit `rel="noopener noreferrer"` to links that open a new tab.
- Canonical and sitemap origins now come from `SITE_ORIGIN` (default `https://www.techfixkaro.com`) instead of the incoming Host header, closing Host-header SEO poisoning.
- Added a per-response nonce-based Content-Security-Policy for production pages, propagated to framework and app scripts. The API routes keep their separate restrictive policy.
- Escaped all enquiry values inserted into notification email HTML and stripped line breaks from the email subject.
- Added Reach contact synchronisation to the privacy notice, conditional on the integration being enabled.
- Narrowed PocketBase's trusted client-IP header to `X-Real-IP`; the reverse proxy must overwrite this header and the origin must not be directly reachable from the public internet.

## Requires live account configuration or client facts

- **Admin IP restriction:** Add the client-approved office or VPN IP ranges at the Hostinger edge/firewall. This export does not contain approved IPs. The `/admin` route currently requires a signed-in admin role, and PocketBase read/write rules are admin-only where appropriate; an HTTP 200 for the route shell does not grant access to enquiry data.
- **DMARC and SPF:** Confirm every legitimate sender and mail service before changing DNS. Then move DMARC from monitoring to enforcement in stages, add an operational reporting mailbox, and change SPF `~all` to `-all` only after all authorised senders are represented. DNS records were not changed from this code workspace.
- **Admin IP restriction and origin firewall:** Add the client-approved office or VPN IP ranges at the Hostinger edge/firewall. Also restrict direct access to PocketBase and the Node origin so only the trusted proxy can reach them, and configure that proxy to replace `X-Real-IP`. An allowlist cannot be invented from source code. If the origin is directly reachable, clients can forge `X-Real-IP`.
- **Hostinger `x-powered-by` header:** The app disables Express `X-Powered-By`, but a header injected by the hosting proxy must be removed in Hostinger settings.
- **Subresource Integrity:** The externally hosted Google Fonts stylesheet is a changing CSS resource, so a fixed integrity hash is not safe to add without moving the font assets to a controlled origin.
- **Privacy wording:** The new notice describes the fields and handling visible in this source. The business must confirm its actual enquiry retention schedule, hosting/processor list, and request-handling contact before representing the notice as a complete legal compliance review.

## Deployment notes

Apply the new PocketBase migrations before publishing the updated contact form. Confirm `SITE_ORIGIN` is correct in the production environment. HSTS is emitted by the production Node server and only has effect when received over HTTPS. The form rate limiter is in process memory, so deployments that run multiple Node instances should move this limiter to a shared store or enforce an equivalent limit at the edge. Verify the production CSP against the live Hostinger preview and any configured ecommerce or Google tag integrations before rollout.

## Verification checklist

The source checks completed for this update are `npm run typecheck --prefix apps/web`, `npm run lint --prefix apps/web`, and `npm run build --prefix apps/web`. A local production smoke check returned HTTP 200 with `Host: attacker.example`, while the canonical URL remained `https://www.techfixkaro.com/privacy`; the response CSP nonce matched the rendered script nonces.

Before deployment, run `npm run migrations:up --prefix apps/pocketbase` against a backed-up staging database, then start the app and check the public home, privacy, terms, login, and admin pages. For the enquiry API, verify invalid/missing fields and duplicate or missing consent return 422, a cross-origin request returns 403, and repeated submissions reach 429. A valid enquiry creates a real record and can trigger email, Reach, or SMS integrations, so perform that check only in staging with controlled notification settings. Verify an unauthenticated direct POST to PocketBase's `enquiries` records endpoint is rejected after the migration. Finally, confirm the live proxy replaces `X-Real-IP`, blocks direct public access to the origin, and permits the intended office/VPN ranges only after the client supplies them.
