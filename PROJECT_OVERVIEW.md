# TechFixKaroNew — Project Overview

*Last updated: 2026-12-15*

## 1. What this project is

TechFixKaro (by Tecelix Solutions) is a marketing + booking website for an IT and security
services business (CCTV installation, computer/laptop repair, networking, door access,
biometric attendance, data recovery). Visitors browse services, add priced ones to a
local cart, create a customer account, place an order with a visit address, and the
admin panel quotes/schedules follow-up. The backend is a PostgreSQL (Neon) database;
the frontend is a server-rendered React Router app.

## 2. Tech stack

| Layer | Technology |
|---|---|
| Language / runtime | TypeScript, Node.js 24 (native type-stripping, erasable-TS only) |
| Framework | React 19 + React Router v8 (SSR, single-fetch hydration, Vite 8 / Rolldown) |
| Server | Custom Express 5 + `node:http` server (`apps/web/server.ts`): built-asset serving, React Router request handler, WebSocket realtime on `/ws` |
| Database | PostgreSQL via `pg` — hosted on **Neon**; 22 SQL migrations in `apps/web/db/migrations/` |
| Styling / UI | Tailwind CSS 3.4, Radix UI primitives, Lucide icons, cmdk, vaul, sonner, recharts |
| Auth (admin) | Server-side session cookie (`__session`), Argon2id password hashing, optional TOTP MFA (`otpauth` + QR) |
| Auth (customer) | HttpOnly `__customer` cookie + token-hash rows in `customer_sessions` (SHA-256, 30-day expiry) |
| Password reset | Token-based flow (`password_reset_tokens` table, single-use, bounded attempts) |
| Realtime | WebSocket rooms (`ws`) with per-visitor rate limiting, used for admin live dashboards |
| File storage | Local `.employee-files/` in dev; **Vercel Blob** (private) in production |
| Employee PII | AES-encrypted at rest (`EMPLOYEE_DATA_KEY`), lookup-hashed, admin-only reveal with audit log |
| Rate limiting | In-process fixed-window limiters (per-IP + per-account), 429 responses |
| Email | Resend (optional; `RESEND_API_KEY`) |
| Lint / types | oxlint, `react-router typegen` + `tsc --noEmit`, knip |
| Monorepo | npm workspaces (`apps/*`), Vercel React Router preset (`@vercel/react-router`) |

## 3. Project structure

```
TechFixKaroNew/
├── apps/web/                 # the whole app
│   ├── server.ts             # process entry: Express + Vite (dev) or built assets (prod) + /ws
│   ├── server/app.ts         # Express app + realtime server (reloads in dev)
│   ├── src/
│   │   ├── routes.ts         # route table (pages + api/*)
│   │   ├── routes/           # home, services, cart, checkout, account, login,
│   │   │                     # admin, contact, lead, about, privacy, terms,
│   │   │                     # sitemap.xml, robots.txt, api.* (health/enquiries/
│   │   │                     # orders/auth/admin)
│   │   ├── entry.client.tsx / entry.server.tsx   # SSR handoff
│   │   ├── components/       # UI kit, home sections, admin managers
│   │   └── lib/              # db, auth, customer-auth, mfa, rate-limit,
│   │                         # realtime, employee-crypto, api.server, seo…
│   ├── db/migrations/        # 001_init … 022_catalog_pricing_orders (22 files)
│   ├── migrate.js            # `npm run db:migrate` — applies all .sql files
│   ├── create-admin.js       # `npm run admin:create` — provisions an admin
│   ├── flatten-server-bundle.mjs  # post-build fix (see §6)
│   ├── vite.config.ts        # Vercel preset + local overrides
│   └── react-router.config.ts
├── package.json              # workspaces; build/dev/start delegate to apps/web
└── dist/apps/web/            # build output (client + server/index.js)
```

## 4. Manual — local setup & running

```bash
# 1. Install (Node 24)
cd TechFixKaroNew && npm install

# 2. Env file
cd apps/web
cp .env.example .env
#   edit: DATABASE_URL (Neon connection string), SESSION_SECRET (32+ random chars),
#         EMPLOYEE_DATA_KEY (64-hex; REUSE the existing key if the DB already has
#         encrypted employee data — new key = old data unreadable)
#         SITE_ORIGIN=https://your-domain

# 3. Database (only when schema changed)
npm run db:migrate            # applies all SQL migrations in order

# 4. Admin account (one-time / per new DB)
npm run admin:create

# 5. Run
npm run dev                   # http://localhost:3000 (Vite HMR, no CSP)
npm run build && npm start    # production mode, strict CSP + HSTS
npm run typecheck && npm run lint
```

Production extras:
- `BLOB_STORE_ID` + `BLOB_READ_WRITE_TOKEN` → Vercel private Blob for employee uploads
- `RESEND_API_KEY`, `NOTIFICATION_EMAIL(_FROM)` → enquiry notification emails
- `EMPLOYEE_FILES_DIR` (default `.employee-files`) → local upload store in dev

## 5. Security posture (what's implemented)

**Intrusion prevention**
- Parameterized `pg` queries everywhere — no raw string-concatenated SQL
- Strict per-request CSP with nonce + `strict-dynamic` in production; HSTS;
  `X-Frame-Options`/`frame-ancestors` (Hostinger editor allowlisted),
  `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `COOP`, `Permissions-Policy`
- Same-origin checks (`Origin` header must equal the site origin) on all
  state-changing API routes; foreign-origin requests → 403
- Honeypot + validation + field-length caps on the public enquiry form
- URL validation middleware: unparseable request URLs → 400 at the socket level

**Auth & access control**
- Argon2id password hashing (admin + customer)
- Sessions as HttpOnly, SameSite=Lax, Secure-in-production cookies; admin session
  tokens hashed (SHA-256) at rest, 8-hour expiry; customer tokens 30 days
- RBAC enforced in server code (admin routes 401/403 without admin session)
- BOLA/IDOR guarded: customer endpoints always re-scope queries to the
  authenticated `customer_id` server-side
- Optional TOTP MFA for admins; password-reset tokens are single-use and
  rate-limited on both request and confirm

**Abuse protection**
- Fixed-window in-memory rate limiters (global 100/5 min per IP, login
  10/15 min, customer auth 10/15 min, enquiries 5/10 min, resets 5/h)
- 20 MB body-size cap enforced byte-wise on all API bodies
- WebSocket: per-room caps, per-visitor message rate limit, payload size limits

**Data protection**
- Employee Aadhaar/PAN/address encrypted before storage; lookup hashes enable
  search without decrypting; admin reveal is audit-logged
- File uploads validated (JPEG/PNG/PDF, ≤5 MB) and stored privately (Blob in prod)
- No secrets in code; everything via `.env`; no `NEXT_PUBLIC_`-style exposure

**Known limitations**
- Rate limiters are in-process memory → with multiple Vercel instances the
  effective limit multiplies (move to a shared store or enforce at the edge)
- No DB-level RLS (single-tenant app; tenancy enforced in code)
- `npm audit` shows 3 moderate advisories (none critical/high at patch level)

## 6. Bugs found & fixed in this workspace (2026-12)

1. **Production CSP blocked React Router hydration** — `entry.server.tsx` set
   `routerContext.nonce` but never passed `nonce` to `<ServerRouter>`, so the two
   handoff stream scripts rendered without a nonce and were blocked by the strict
   `script-src` CSP → page never hydrated → every button (incl. "Add to cart")
   was dead in production. *Fix: pass `nonce={cspNonce}` to `<ServerRouter>`.*
   Verified in headless Chrome (prod server): add-to-cart → localStorage →
   cart page all work.
2. **`npm start` crashed with ERR_MODULE_NOT_FOUND** — the Vercel preset emits
   the SSR entry into `dist/apps/web/server/nodejs_<hash>/`, but `server.ts`
   loads `dist/apps/web/server/index.js`. *Fix: `flatten-server-bundle.mjs`
   post-build step wired into the `build` script (no-op for `VERCEL=1` builds).*
3. **`@vercel/blob` not resolvable from `dist/`** — npm nested it under
   `apps/web/node_modules` instead of hoisting; copied it to root
   `node_modules` (permanent fix: clean reinstall so npm re-hoists).
4. **Missing `.env`** — created from `.env.example` with fresh
   `SESSION_SECRET` / `EMPLOYEE_DATA_KEY`; Neon `DATABASE_URL` reused from the
   sibling test script (consider rotating that key).

## 7. Deployment (Vercel + Neon)

Frontend: Vercel project **techfixkaro**, build `npm run build`, output served
by the Vercel React Router preset from `dist/apps/web`.
Required env vars: `DATABASE_URL`, `SESSION_SECRET`, `EMPLOYEE_DATA_KEY`,
`SITE_ORIGIN`; optional: `BLOB_STORE_ID`, `BLOB_READ_WRITE_TOKEN`,
`RESEND_API_KEY`, `NOTIFICATION_EMAIL(_FROM)`.
Backend: same Neon database; keep schema current via `npm run db:migrate`
before each deploy that touched migrations (22 migration files, last one
`022_catalog_pricing_orders`).

## 8. Test suites used to verify this workspace

- `typecheck` (tsc): 0 errors · `oxlint`: 0 errors · `npm run build`: clean
- API suite (23 checks): health, security headers, 404s, enquiry validation,
  foreign-origin 403, customer register/login/me/logout round-trip, order
  placement + listing, admin 403s, `/ws` room requirement
- Browser E2E (headless Chrome via CDP): register → add 2 services to cart →
  badge → /cart → /checkout → place order → confirmation → visible in /account
  → cart emptied → sign out (all passing)
- All test data is deleted from the Neon DB after each run.
