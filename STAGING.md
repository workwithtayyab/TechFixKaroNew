# Staging setup

The selected setup uses the current database for staging. Preview and production will share customer data, orders, admin accounts and schema. Changes made in Preview can appear on the live site immediately. Use read-only checks on Preview unless you intend to change live records.

## Local setup

1. Copy `apps/web/env.example` to `apps/web/.env` if you do not already have an environment file. Fill in the current database URL and the other required values. Keep the file out of Git. For a shared database, use the existing employee encryption key so stored records remain readable.
2. Start the app from the repository root with `npm run dev`.
3. Migration 028 adds order and appointment columns and deactivates the exact service name Washing Machine Cleaning once. Migration 029 adds technician assignments. Both change the shared database. Take a current backup and review the migrations before running them against the live database.
4. The migration runner loads `apps/web/.env` if present. For a new empty database, run `npm run db:migrate`. For an existing database without a migration ledger, first verify which migrations have already been applied. If all migrations through `027_company_contact_details.sql` were applied, run `npm run db:migrate -- --baseline-through=027_company_contact_details.sql`. This records the baseline and immediately applies migrations 028 and 029. If the database is behind, use the actual last applied filename. Later runs use `npm run db:migrate`.

## Vercel Preview

In project Settings → Environment Variables, add the current database URL and employee encryption key to Preview and configure the other required values. Set `SITE_ORIGIN` to the Preview URL. Use a separate session secret and avoid sending real customer emails from Preview. Redeploy Preview after changing variables. The repository cannot configure dashboard secrets automatically.

## Review

Check the catalog and payment wording, checkout amounts, admin access and appointment screens. Because the database is shared, use a separate database branch before submitting test orders, approving changes or exercising destructive actions. The application supports a separate branch by changing Preview's `DATABASE_URL`.
