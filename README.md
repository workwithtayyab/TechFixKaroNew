# TechFixKaro Security & Migration Guide

TechFixKaro has been successfully migrated from PocketBase to **PostgreSQL**.

## Implemented Security Fixes
- **Authentication**: Argon2id password hashing, secure HttpOnly SameSite=Strict cookies, server-side sessions stored as SHA-256 hashes with an 8-hour expiry.
- **Rate Limiting**: Strict rate limiting on login attempts (5 attempts / 15 min per IP) and public enquiries (5 attempts / 10 min).
- **CSRF & Security Headers**: Enforced secure response headers (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security`, etc.) and `Cache-Control: no-store` on admin/auth routes.
- **Parameterized SQL**: All database queries are parameterized using `pg` to prevent SQL injection.

## Local Setup & Deployment

1. **Environment Variables**:
   Copy `apps/web/.env.example` to `apps/web/.env` and fill in:
   - `DATABASE_URL=postgres://user:password@localhost:5432/techfixkaro`
   - `SESSION_SECRET=your-secure-random-secret`
   - `SITE_ORIGIN=https://www.techfixkaro.com`

2. **Database Migration**:
   Run the database migration script:
   ```bash
   npm run db:migrate --prefix apps/web
   ```

3. **Create Admin User**:
   Run the CLI tool to provision an administrator:
   ```bash
   npm run admin:create --prefix apps/web
   ```

4. **Build & Run**:
   ```bash
   npm run build --prefix apps/web
   npm start --prefix apps/web
   ```

## Inventory and employee data

Run `npm run db:migrate --prefix apps/web` after updating. The admin Inventory tab supports stock adjustments with reasons, movement history, suppliers, purchase orders and receipts, low stock filtering, CSV export, valuation, cost, and selling price. The Employees tab supports managed job titles and departments, optional government IDs by job title, mandatory phone and address, audited ID reveal, change history, secure ID clearing, and admin-only profile photo/document uploads.

Employee Aadhaar, PAN, and address are encrypted before storage. In local development, the first employee-data operation creates `apps/web/.employee-key`; this file is ignored by Git. Keep a protected backup. Every machine that needs to read the same employee records must use the same key. Transfer it to a collaborator through a secure secret-sharing channel, never commit it or put it in chat. For production, set `EMPLOYEE_DATA_KEY` to the same 64-character hexadecimal key through the deployment secret manager. Losing or replacing this key makes existing encrypted employee data unreadable. Keep it stable and restrict access to administrators.

Employee uploads are limited to JPEG, PNG, and PDF files up to 5 MB. Local development stores them in the ignored `apps/web/.employee-files/` directory. On Vercel, connect a **private** Blob store to the project; the storage adapter uses private Blob objects in Vercel and the local directory outside Vercel. Existing local documents must be uploaded before switching the production app to Blob storage. Keep the source files available, point `DATABASE_URL` at the database containing their `employee_documents` rows, connect the Blob store, provide a Blob read/write token for the one-time local migration, then run `npm run employee-files:migrate-to-blob --prefix apps/web`. The script preserves each stored filename, so the database does not need to be changed. Keep local files backed up until you verify the migration.


## Local development

1. Install Node.js 24 and npm.
2. Copy `apps/web/.env.example` to `apps/web/.env`, then set `DATABASE_URL`, `SESSION_SECRET`, and `EMPLOYEE_DATA_KEY`. Keep the existing employee data key if the database contains encrypted employee records.
3. From the project root, run `npm install`, then `npm run dev`.
4. Open `http://localhost:3000`.

The project uses the existing PostgreSQL schema and migrations. Run `npm run db:migrate` only when the database needs a migration that has not already been applied.
