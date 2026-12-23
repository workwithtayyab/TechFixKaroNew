# TechFixKaro New — Hostinger Deployment Readiness Audit

**Project:** workwithtayyab/TechFixKaroNew  
**Repository:** `/Users/tayyabsalmani/Documents/Codex/TechFixKaroNew`  
**Audit Date:** 2026-12-21  
**Current Deployment:** Vercel  
**Target Deployment:** Hostinger Node.js Web App Hosting

---

## Executive Summary

**Status:** ✅ **MOSTLY READY** — The application is production-ready on Vercel with a PostgreSQL (Neon) database. Migration to Hostinger requires **configuration changes** but **no major code rewrites**.

**Key Finding:** The app is a **monorepo React Router v8 + Express 5 SSR application** that uses:
- **Vercel Blob** for private file storage (employee documents, hero/service images)
- **Neon PostgreSQL** for database
- **Resend** for email notifications
- **@vercel/react-router** preset for SSR builds
- **Vercel-specific environment variables** (VERCEL_OIDC_TOKEN, VERCEL env var)

**Hostinger Compatibility:** Hostinger Node.js Web App Hosting supports **Node.js 24**, **Express**, **PostgreSQL**, and **environment variables** — all requirements are met.

---

## A. Deployment-Ready Features (No Changes Needed)

| Feature | Status | Details |
|---------|--------|---------|
| **Frontend Build** | ✅ | React Router v8 + Vite 8 + Rolldown builds to `dist/apps/web` |
| **SSR Architecture** | ✅ | Custom Express 5 server (`server.ts`) handles React Router hydration |
| **Database** | ✅ | Neon PostgreSQL (managed) — `DATABASE_URL` works anywhere |
| **Authentication** | ✅ | Server-side sessions (`__session`, `__customer`) — cookies work on any domain |
| **API Routes** | ✅ | All `/api/*` endpoints use parameterized queries, CORS headers, rate limiting |
| **File Uploads** | ⚠️ | Uses **Vercel Blob** — requires migration to Hostinger-compatible storage |
| **Environment Variables** | ✅ | All loaded from `.env`/`process.env` — no Vercel-specific dependencies |
| **Security Headers** | ✅ | CSP, HSTS, X-Frame-Options, etc. — implemented in server.ts |
| **Rate Limiting** | ✅ | In-memory fixed-window limiters — work on single instance |
| **MFA** | ✅ | TOTP via `otpauth` — no external dependencies |
| **Password Reset** | ✅ | Token-based with single-use + expiry |

---

## B. Features Requiring Code Modifications

| Feature | Modification Required | Effort |
|---------|----------------------|--------|
| **Vercel Blob Storage** | Replace `@vercel/blob` with local filesystem or S3-compatible storage | **Medium** — 3 files: `hero-files.js`, `service-images.js`, `employee-files.js` |
| **Vercel Environment Variables** | Remove `VERCEL` checks in `blob*` files and `react-router.config.ts` | **Low** — 4 files total |
| **Vercel Preset** | Remove `@vercel/react-router` from `vite.config.ts` and `react-router.config.ts` | **Low** — 2 files |
| **Build Directory Logic** | Update `buildDirectory` in `react-router.config.ts` to local `dist/apps/web` | **Low** |
| **Flatten Bundle Step** | Keep `flatten-server-bundle.mjs` — required for local builds | **None** |
| **Vercel OIDC Token** | Remove `VERCEL_OIDC_TOKEN` usage (only used in `.env.local` for local dev) | **None** |

---

## C. Features Requiring Hosting Configuration

| Configuration | Details | Hostinger Action |
|---------------|---------|------------------|
| **Node.js Version** | `engines.node: "24.x"` in `apps/web/package.json` | Set Node.js 24 in Hostinger dashboard |
| **Build Command** | `npm run build --prefix apps/web` | Hostinger build command |
| **Start Command** | `npm run start --prefix apps/web` | Hostinger start command |
| **Output Directory** | `dist/apps/web/client` (static) + `dist/apps/web/server` (SSR) | Serve from `apps/web` monorepo root |
| **Port Binding** | Listens on `process.env.PORT || 3000` | Hostinger sets PORT env var |
| **Database Connection** | `DATABASE_URL` (Neon) — works remotely | Add Neon connection string to env vars |
| **Blob Storage** | Local fallback: `.hero-files`, `.service-images`, `.employee-files` | Ensure write permissions on disk |
| **CSP Frame Ancestors** | Allowlist includes Hostinger editor origins | Add Hostinger preview domains to `HORIZONS_EDITOR_ORIGINS` |
| **Environment Variables** | 11+ variables required (see Section D) | Configure in Hostinger dashboard |

---

## D. Environment Variables Required in Hostinger

| Variable | Source | Required? | Notes |
|----------|--------|-----------|-------|
| **DATABASE_URL** | Neon PostgreSQL | ✅ | Format: `postgresql://user:pass@host/db?sslmode=require` |
| **SESSION_SECRET** | Random 32+ chars | ✅ | Must be same across deploys to validate existing sessions |
| **SESSION_SECRET_PREVIOUS** | Optional rotation | ⚠️ | For session rotation only |
| **SITE_ORIGIN** | `https://your-hostinger-domain` | ✅ | Must match deployed domain |
| **EMPLOYEE_DATA_KEY** | 64-hex chars | ✅ | **Critical:** Must match existing encrypted employee PII |
| **EMPLOYEE_FILES_DIR** | Default: `.employee-files` | ⚠️ | Local storage fallback |
| **BLOB_STORE_ID** | **REQUIRED if using Vercel Blob** | ❌ | **Replace with local storage** |
| **BLOB_READ_WRITE_TOKEN** | **REQUIRED if using Vercel Blob** | ❌ | **Remove entirely** |
| **RESEND_API_KEY** | Resend email API | ⚠️ | Optional — enq |
| **NOTIFICATION_EMAIL** | Target email for enquiries | ⚠️ | Optional |
| **NOTIFICATION_EMAIL_FROM** | Sender email (verified domain) | ⚠️ | Optional |
| **ANTHROPIC_API_KEY** | Claude API for chat | ⚠️ | Optional — falls back to deterministic matcher |
| **CHAT_MODEL** | `claude-haiku-5-5` | ⚠️ | Default if API key set |
| **VERCEL** | **REMOVE** | ❌ | Not needed on Hostinger |
| **VERCEL_OIDC_TOKEN** | **REMOVE** | ❌ | Local dev only |

**🚨 Critical:** `EMPLOYEE_DATA_KEY` **must not change** — changing it renders encrypted employee Aadhaar/PAN/address unreadable.

---

## E. Database Migration & Configuration Requirements

| Item | Status | Action |
|------|--------|--------|
| **Database Provider** | Neon PostgreSQL (managed) | ✅ **No migration needed** — keeps same DB |
| **Schema Migrations** | 25 migrations (`001_init.sql` → `025_service_images.sql`) | ✅ Run `npm run db:migrate --prefix apps/web` on fresh DB |
| **Local DB Dependencies** | None | ✅ All queries use `pool` |
| **Production DB Config** | `ssl: { rejectUnauthorized: true }` in `db.ts` | ✅ Works with Neon |
| **Backup Strategy** | `dump-db-to-file.cjs` available | ✅ Use before migration |
| **Employee PII Encryption** | AES via `employee-crypto.js` | ✅ Key must match `EMPLOYEE_DATA_KEY` |

**No database changes required** — the app connects to existing Neon database.

---

## F. Exact Hostinger Deployment Settings

### 1. Project Root Directory
```
 / (monorepo root)
```

### 2. Monorepo Structure
```
TechFixKaroNew/
├── apps/web/          # Main app
├── package.json       # Workspace root
├── node_modules/      # Shared deps
└── dist/apps/web/     # Build output
```

### 3. Build Settings
- **Build Command:** `npm run build --prefix apps/web`
- **Output Directory:** `dist/apps/web`
- **Start Command:** `npm run start --prefix apps/web`

### 4. Node.js Version
- **Version:** `24.x` (matches `engines.node` in `apps/web/package.json`)

### 5. Environment Variables (Hostinger Dashboard)
```bash
# Required
DATABASE_URL=postgresql://neondb_owner:...@ep-purple-cake-bbkpwr8s-pooler.c-15.us-east-1.aws.neon.tech/neondb?sslmode=require
SESSION_SECRET=<32+-char-random-secret>
SESSION_SECRET_PREVIOUS= # optional
SITE_ORIGIN=https://your-domain.com
EMPLOYEE_DATA_KEY=<64-hex-chars>

# Optional (for email)
RESEND_API_KEY=
NOTIFICATION_EMAIL=
NOTIFICATION_EMAIL_FROM=

# Optional (for AI chat)
ANTHROPIC_API_KEY=
CHAT_MODEL=claude-haiku-5-5

# File storage (local fallback)
EMPLOYEE_FILES_DIR=.employee-files
```

### 6. Domain Configuration
- **Primary Domain:** Your Hostinger domain
- **SSL:** Enable Let's Encrypt (HTTPS enforced by `siteOrigin` function)
- **CSP Frame Ancestors:** Add Hostinger editor domains if using visual editor

### 7. Vercel Configuration Cleanup
Remove these from `.env`/environment:
```bash
VERCEL=1
VERCEL_OIDC_TOKEN=...
BLOB_STORE_ID=
BLOB_READ_WRITE_TOKEN=
TECHFIXKARO_BLOB_READ_WRITE_TOKEN01_* # if present
```

---

## G. Potential Deployment Risks

| Risk | Severity | Mitigation |
|------|----------|------------|
| **Vercel Blob → Local Storage** | 🔴 **High** | Migrate existing files to local filesystem or S3-compatible storage before deploy |
| **EMPLOYEE_DATA_KEY Rotation** | 🔴 **Critical** | **DO NOT CHANGE** — existing encrypted employee data becomes unreadable |
| **Node.js Version Mismatch** | 🟡 **Medium** | Hostinger must support Node.js 24 (current LTS) |
| **Rate Limiting Multi-Instance** | 🟡 **Medium** | In-memory limiters don't scale across multiple instances |
| **File Permissions** | 🟡 **Medium** | Ensure `.hero-files`, `.service-images`, `.employee-files` writable |
| **CSP Frame Ancestors** | 🟢 **Low** | Add Hostinger preview domains to `HORIZONS_EDITOR_ORIGINS` |
| **Port Binding** | 🟢 **Low** | `process.env.PORT` already handled |
| **Database SSL** | 🟢 **Low** | `rejectUnauthorized: true` works with Neon |

---

## H. Migration Plan

### Phase 1: Preparation (Local)
```bash
# 1. Backup database
node apps/web/dump-db-to-file.cjs backup-20261221.sql

# 2. Test local build with Hostinger-like env
cd apps/web
cp .env.example .env
# Fill DATABASE_URL, SESSION_SECRET, EMPLOYEE_DATA_KEY, SITE_ORIGIN
# Remove VERCEL=1 and all BLOB_* vars
npm run build
npm start
# Verify: Home, Admin login, Enquiry form, File uploads
```

### Phase 2: Storage Migration
**Option A: Local Filesystem (Simplest)**
1. Remove `BLOB_STORE_ID`, `BLOB_READ_WRITE_TOKEN` from env
2. Ensure `.hero-files`, `.service-images`, `.employee-files` directories exist with `0o700` permissions
3. Existing Vercel Blob files remain on Vercel — new uploads go local

**Option B: S3-Compatible Storage (Recommended)**
1. Set up MinIO, Wasabi, or Cloudflare R2
2. Replace `blob*` files with S3 client
3. Update `isVercelBlobEnabled()` to check S3 credentials

### Phase 3: Hostinger Deployment
1. Create Node.js Web App on Hostinger
2. Set Node.js version to 24.x
3. Set build/start commands
4. Configure environment variables
5. Deploy from git or zip
6. Verify HTTPS, CSP, DB connection

### Phase 4: Verification Checklist
```bash
# Post-deploy checks
curl -I https://your-domain.com          # 200 OK, HSTS, CSP headers
curl -I https://your-domain.com/api/health # 200 OK
curl -X POST https://your-domain.com/api/enquiries # 422 (missing fields)
curl -X POST https://your-domain.com/api/auth/login # 401 (invalid creds)
# Browser: Test admin login, enquiry form, cart/checkout flow
```

---

## I. Files Modified During Audit (Read-Only)

All files inspected were **read-only**. No code was modified during this audit. The following files were examined for Vercel-specific dependencies:

- `apps/web/react-router.config.ts` — Vercel preset
- `apps/web/vite.config.ts` — Vercel build guard, env checks
- `apps/web/server.ts` — VERCEL env check, CSP, HSTS
- `apps/web/hero-files.js` — `@vercel/blob`, VERCEL env check
- `apps/web/service-images.js` — `@vercel/blob`, VERCEL env check
- `apps/web/employee-files.js` — `@vercel/blob`, VERCEL env check
- `apps/web/src/lib/db.ts` — SSL config for production
- `apps/web/src/lib/auth.server.ts` — Cookie secure flag
- `apps/web/src/lib/customer-auth.server.ts` — Cookie secure flag
- `apps/web/flatten-server-bundle.mjs` — Local build post-process
- `apps/web/.vercel/` — Vercel project config
- `apps/web/check_db.sql` — DB inspection script
- `apps/web/migrate.js` — Migration runner
- `apps/web/create-admin.js` — Admin creation script

---

## J. Final Recommendation

**Proceed with migration** — the application is **architecturally sound** for Hostinger deployment. The **only blocking item** is the **Vercel Blob storage dependency**, which requires:

1. **Either** migration to local filesystem (simplest, keep `BLOB_*` vars unset)
2. **Or** migration to S3-compatible storage (recommended for production scale)

All other Vercel-specific configurations are **removable without functional impact**.

---

## K. Next Steps

1. **Decide on storage strategy** (local filesystem vs S3-compatible)
2. **Update the 3 blob files** to use your chosen storage
3. **Remove Vercel-specific env vars** from `.env`
4. **Test locally** with `npm run build && npm start`
5. **Deploy to Hostinger** with the exact settings above
6. **Run verification checklist** post-deploy

**Estimated effort:** 2-4 hours for storage migration + 1 hour for deployment.

---

> **Prepared by:** Claude Code Assistant  
> **Audit Scope:** Complete HOSTINGER DEPLOYMENT READINESS AUDIT  
> **Date:** 2026-12-21