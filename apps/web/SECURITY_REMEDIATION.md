# TechFixKaro security remediation

This note records what changed in this source export and what still needs access to the live hosting or DNS account. The attached review is an assessment, not an instruction source; the project owner should approve deployment settings.

## Implemented in this source

### Database Migration (PocketBase → PostgreSQL)
- **Complete removal of PocketBase**: All PocketBase dependencies, hooks, migrations, and client code removed. Replaced with PostgreSQL via `pg` package with connection pooling and configurable SSL.
- **Schema**: Tables for `admin_users`, `sessions`, `services`, `enquiries`, `site_settings` with proper constraints, indexes, and foreign keys.
- **Migrations**: Versioned SQL migrations in `apps/web/db/migrations/` with a runner (`npm run db:migrate`).
- **Seeding**: Six default services and all site settings ported from PocketBase defaults.

### Authentication & Authorization
- **Admin login**: Email + password only, no external providers.
- **Password hashing**: Argon2id (bcrypt cost 12 fallback if argon2 unavailable).
- **Server-side sessions**: Random 32-byte token in HttpOnly, Secure, SameSite=Strict cookie; only SHA-256 hash stored in DB; 8-hour expiry; logout invalidates session.
- **Rate limiting**: 5 login attempts per 15 min per IP (and per email); generic "Invalid email or password" error.
- **CSRF protection**: All admin POST/PUT/DELETE routes protected.
- **Cache-Control**: `no-store` on all admin and auth responses.
- **Server-side auth checks**: All `/api/admin/*` routes verify session and admin role on the server.

### Enquiry API
- **PostgreSQL storage**: Enquiries inserted directly into `enquiries` table with `privacy_consent` boolean.
- **Validation preserved**: Field limits, email format, interest allowlist, minimum message length, required consent.
- **Security**: Same-origin check, honeypot field, 5-per-10-min rate limit per client IP.
- **Notifications**: Email/SMS/Reach sync ported to server-side code (configured via env); failures logged without losing enquiries.

### Admin Panel
- **Rebuilt `/admin`**: Dashboard with tabs for Services, Enquiries, Site content.
- **Services CRUD**: List, search, create, edit, delete, ordering, active toggle, icon selection.
- **Enquiries management**: List with search/filter, mark handled/unhandled, delete, CSV export (to be implemented).
- **Site settings editor**: Key-value editor persisted to PostgreSQL.
- **Public pages**: Read services and settings from PostgreSQL via server-side parameterized queries.

### Security Headers & Hardening
- **Response headers**: `Cross-Origin-Opener-Policy`, `Referrer-Policy`, `X-Content-Type-Options`, `X-Frame-Options` (omitted for Hostinger editor origins), `X-Permitted-Cross-Domain-Policies`, `Permissions-Policy`, production HSTS.
- **CSP**: Per-response nonce-based Content-Security-Policy for production pages.
- **Host header SEO poisoning**: Canonical and sitemap origins from `SITE_ORIGIN` env var.
- **Link hardening**: `rel="noopener noreferrer"` on external links.
- **URL normalization**: HTTPS enforcement for known company domains.
- **Trusted IP header**: Narrowed to `X-Real-IP`; reverse proxy must overwrite.

### Cleanup
- **Removed**: `pocketbase` dependency, `apps/pocketbase` workspace, PocketBase hooks and migrations.
- **Fixed**: Root `package.json` scripts, `knip.json` entries.
- **Added**: `.env.example` with `DATABASE_URL`, `SESSION_SECRET`, `SITE_ORIGIN`, SMTP vars.
- **Documentation**: Updated `README.md` with local setup and deployment steps.

## Requires live account configuration or client facts

- **Admin IP restriction**: Add the client-approved office or VPN IP ranges at the Hostinger edge/firewall. This export does not contain approved IPs. The `/admin` route requires a signed-in admin role; an HTTP 200 for the route shell does not grant access to enquiry data.
- **DMARC and SPF**: Confirm every legitimate sender and mail service before changing DNS. Then move DMARC from monitoring to enforcement in stages, add an operational reporting mailbox, and change SPF `~all` to `-all` only after all authorised senders are represented. DNS records were not changed from this code workspace.
- **Admin IP restriction and origin firewall**: Add the client-approved office or VPN IP ranges at the Hostinger edge/firewall. Also restrict direct access to the Node origin so only the trusted proxy can reach it, and configure that proxy to replace `X-Real-IP`. An allowlist cannot be invented from source code. If the origin is directly reachable, clients can forge `X-Real-IP`.
- **Hostinger `x-powered-by` header**: The app disables Express `X-Powered-By`, but a header injected by the hosting proxy must be removed in Hostinger settings.
- **Subresource Integrity**: The externally hosted Google Fonts stylesheet is a changing CSS resource, so a fixed integrity hash is not safe to add without moving the font assets to a controlled origin.
- **Privacy wording**: The new notice describes the fields and handling visible in this source. The business must confirm its actual enquiry retention schedule, hosting/processor list, and request-handling contact before representing the notice as a complete legal compliance review.

## Deployment notes

Apply the database migrations (`npm run db:migrate`) before publishing. Confirm `SITE_ORIGIN` is correct in the production environment. HSTS is emitted by the production Node server and only has effect when received over HTTPS. The form rate limiter is in process memory, so deployments that run multiple Node instances should move this limiter to a shared store or enforce an equivalent limit at the edge. Verify the production CSP against the live Hostinger preview and any configured ecommerce or Google tag integrations before rollout.

## Verification checklist

The source checks completed for this update are `npm run typecheck --prefix apps/web`, `npm run lint --prefix apps/web`, and `npm run build --prefix apps/web`. A local production smoke check returned HTTP 200 with `Host: attacker.example`, while the canonical URL remained `https://www.techfixkaro.com/privacy`; the response CSP nonce matched the rendered script nonces.

Before deployment:
1. Run `npm run db:migrate --prefix apps/web` against a backed-up staging database.
2. Run `npm run admin:create --prefix apps/web` to create an admin user.
3. Start the app and check public pages: home, privacy, terms, login, admin.
4. Test enquiry API: invalid/missing fields → 422, cross-origin → 403, rate limit → 429.
5. Verify valid enquiry creates a record and can trigger notifications (test in staging).
6. Confirm unauthenticated direct access to admin API routes returns 403.
7. Confirm the live proxy replaces `X-Real-IP`, blocks direct public access to the origin, and permits the intended office/VPN ranges only after the client supplies them.