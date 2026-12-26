# TechFixKaro Functionality Gap Report

**Review basis:** `TechFixKaro-Audit.xlsx` and a read-only review of the project source and database migrations.  
**Scope:** Website (W), Security (S), Automation (X), and Admin (A) checklist items.

## Executive summary

The project has a customer storefront, service search and pricing, a cart, account-gated checkout with cash-on-completion orders, callback/enquiry forms, admin-managed services and employees, quotes, visit windows, MFA setup, and basic admin reporting.

The most substantial functionality absent or incomplete in code is technician dispatch and shift/skill scheduling, operational booking reschedule/cancel workflows, durable customer-support ticket/chat history, automated callback SLA monitoring, payment receipts and discount handling in order records, and a full blog CMS. Security review items that depend on production settings, access testing, backups, or monitoring records cannot be confirmed from this source-only review.

## Website checklist

| ID | Finding | Status | Notes |
|---|---|---|---|
| W1 | City selection updates homepage banner and callback form immediately. | Implemented in source | Header emits a location-change event; the hero and contact form subscribe to it. Four city choices are present. Browser verification across all four cities is still advisable. |
| W2 | Advance discount and cash payment rules are consistent. | Implemented in source; migration pending | Copy, checkout, and terms now use a fixed 10% advance discount and no discount for cash after service. Checkout records the preference and an estimated amount for staff follow-up; the site does not collect advance payments. |
| W3 | Cart button gives cart-specific progress feedback. | Implemented in source | Animation progress text is “Adding to cart…” and completion says the item was added. |
| W4 | Empty cart does not show a missing-price warning. | Implemented in source | The warning is conditional on a non-empty cart. Non-priced items remain ineligible for checkout and receive a separate notice. |
| W5 | Only business-approved services appear in customer lists. | Implemented in migration; apply and verify on staging | Public loaders filter on `services.is_active`. Migration 028 deactivates the exact “Washing Machine Cleaning” catalogue row until operations confirms approval. |
| W6 | HTTP/www redirect and TLS certificate renewal. | Partially verifiable | Source contains canonical origin handling. Live redirect and certificate renewal/expiry monitoring need a production check; no renewal record was supplied. |
| W7 | Laptop search result and starting price agree. | Present in code | Search uses the active service records and renders their stored prices; service detail pages use the same service data. |
| W8 | Cart quantity/count updates and test item removal. | Present in code | Cart state is browser-backed and publishes change events. No order is submitted by removing an item. |
| W9 | Guest checkout offers sign-in/account creation. | Present; post-login flow not verified | Checkout gates order creation behind customer authentication. Workbook notes that the signed-in continuation still needs a separate test. |
| W10 | Callback form collects name, phone, city, and consent. | Present; submission not verified by workbook test | The form and server-side consent/field validation exist. The workbook only records that the form opened, not a submitted test request. |

## Security checklist

| ID | Finding | Status | Gap / evidence |
|---|---|---|---|
| S1 | Admin MFA and access removal. | Partial; policy decision remains | TOTP MFA and admin/super-admin roles exist, but MFA remains optional per admin. Deactivation/session-generation checks exist. Mandatory MFA was not enabled because a safe pre-login enrollment and recovery policy still needs to be defined. |
| S2 | Customers see only their own orders; staff see only assigned work. | Implemented in source; migration pending | Customer orders are scoped to the signed-in customer. Technician accounts have a separate workspace limited to assigned orders and permitted status changes. Live authorization checks remain pending. |
| S3 | Session cookie security, expiration, and logout. | Implemented in source; production check required | Admin sessions use a four-hour max age, HttpOnly, SameSite Strict, and Secure in production. Customer sessions use 30 days, HttpOnly, SameSite Lax, and Secure in production. Logout/revocation code exists. Verify actual deployed cookie flags and expiry. |
| S4 | Password hash and reset-link security. | Implemented in source; delivery check required | Passwords use Argon2; reset tokens are hashed, single-use, and expire after 30 minutes. Successful email delivery depends on production provider configuration. |
| S5 | Server validation for consent, services, and prices. | Mostly implemented | Enquiry API validates required fields, consent, and active service names. Order API reads active service prices from the database rather than trusting browser prices. Full negative-path tests are not recorded. |
| S6 | Avoid private data in logs. | Partial / requires log review | Source includes email addresses in some password-reset and chat log messages. A review of deployed log samples and retention/access settings is still needed; avoid logging contact identifiers where unnecessary. |
| S7 | Backup and restore test. | Not present in project evidence | No backup schedule, restore procedure, or successful restore record is represented in the repository. Verify this in the database/hosting provider and run a restore rehearsal. |
| S8 | Dependency update process and records. | Partial / external evidence required | Dependency manifests/lockfiles exist, but no recorded approval/update cadence or hosting update record was found. |
| S9 | TLS expiry and service-error alerting. | Partial / external evidence required | An application health endpoint and admin system-health view exist. No evidence of certificate-expiry alert delivery or production outage alert routing was found. |
| S10 | Admin action audit history. | Partial | Append-only admin audit logging exists for sensitive admin-account actions; employee sensitive-data access and enquiry activity also have logs. Order status/payment changes and some other admin mutations are not shown as covered by one comprehensive immutable audit trail. |

## Booking and service automation checklist

| ID | Finding | Status | Gap / evidence |
|---|---|---|---|
| X1 | 15-minute callback SLA escalation. | Not present | Callback requests can be submitted and emailed, but no timer, SLA breach detection, or supervisor escalation workflow was found. The “15-min callback” wording is not backed by automation in code. |
| X2 | Duplicate-proof booking/order confirmation. | Partial | Authenticated checkout creates orders transactionally and has a busy state, but there is no server idempotency key or duplicate-submission record. A retry could create another order. |
| X3 | Technician assignment by city, shift, and approved skill. | Not present | Employee records exist, but the project has no dispatch assignment, shift/availability model, skill matching, or no-slot escalation flow. |
| X4 | Customer/staff notifications with retry records. | Partial | New enquiry and quote emails can be sent through Resend when configured. Failures are logged, but durable delivery state, automatic retry, and recipient routing to assigned staff were not found. |
| X5 | Reschedule visit and sync customer/staff views. | Implemented in source; migration pending | Customers can request a replacement window for an already confirmed visit. The original stays booked until staff approves; approval moves the booking and both views read the same appointment record. |
| X6 | Cancel booking, free slot, and stop reminders. | Implemented in source; migration pending | Customers can request cancellation; staff approval clears the appointment window and marks it cancelled. No reminder system exists, so there are no reminders to stop. |
| X7 | Customer approval for extra parts/work before billing. | Partial | Admin can draft/send a quote with work scope and amount; customers can accept or ask a question. No separate extra-work/parts approval and bill adjustment workflow was found. |
| X8 | Cash receipt and one-time payment reconciliation. | Partial | Admin can mark order payment status unpaid/paid. Orders now record payment preference and a fixed 10% estimate, with idempotent submission. Receipt generation and receipt numbering remain absent. |
| X9 | Warranty period tied to an order and service. | Not present | Warranty terms appear in customer-facing copy, but there is no warranty record, expiry calculation, claim flow, or link to the original order. |
| X10 | Scheduled job monitoring and safe retries. | Not present in project evidence | No recurring job scheduler, stalled-job monitor, retry ledger, or idempotent rerun flow was found. Hosting-side scheduled jobs would need separate verification. |

## Admin checklist

| ID | Finding | Status | Gap / evidence |
|---|---|---|---|
| A1 | Staff profiles, status, and role management. | Partial | Admin can create/edit/deactivate employee profiles and maintain job titles/departments. Employees are not linked to staff login roles or work assignment permissions. |
| A2 | Shifts, cities, working hours, and leave. | Not present | No employee shift, service-city assignment, working-hours, or leave model/UI was found. |
| A3 | Skill catalogue linked to services. | Partial | Job titles and departments are managed. A technician skill catalogue and service-to-skill mapping are absent. |
| A4 | Skill verification and approval. | Not present | No skill level, evidence expiry, supervisor approval, or dispatch eligibility control was found. |
| A5 | Service management for city, price, discounts, tax, and warranty. | Partial | Service name, description, category, active status, and starting/on-request pricing are managed. City-specific prices, discount rules, tax configuration, and warranty administration are absent. |
| A6 | Order status, reassignment, and cancellation reason. | Partial | Admin can update order status and cash payment status. Technician assignment/reassignment and a required cancellation reason are not represented. |
| A7 | Human support handoff and bot pause. | Partial | Chat includes WhatsApp/contact handoff and callback options. There is no support ticket/agent session, consent-based assignment, or automatic bot pause when an agent joins. |
| A8 | Agent availability, appointment queue, and supervisor alerts. | Not present | No agent presence/availability, waitlist, ticket assignment queue, or delay escalation was found. |
| A9 | Searchable/reassignable chat history. | Not present | Chat messages live in browser state and are sent as short request context. No durable conversation table or admin chat-history UI was found. |
| A10 | Blog drafts, photos, tags, categories, service links, preview. | Not present | No blog content model, editor, or preview workflow was found. |
| A11 | Blog approval, SEO, and scheduled publishing. | Not present | No editorial review, publish scheduling, or blog SEO publishing workflow was found. |
| A12 | Unpublish and restore blog versions. | Not present | No blog version history, restore, or unpublish workflow was found. |
| A13 | City/date reports for bookings, tickets, and cash. | Partial | Overview shows operational counts such as open orders, active employees, enquiries, follow-ups, and low stock. City/date-filtered booking, ticket, and cash collection reports with source reconciliation were not found. |

## Recommended implementation order

1. **Security/authorization:** verify deployed MFA policy and permissions, then add staff/technician identities and assigned-work access before dispatch features.
2. **Booking integrity:** add server idempotency, cancellation/reschedule behavior, and durable notification retry status.
3. **Dispatch operations:** add city/shift/leave, skill approval, technician assignment, and no-capacity escalation.
4. **Payments and records:** decide whether advance payments are handled outside the site or integrated; record the selected payment option/discount and issue receipts for cash collected.
5. **Support operations:** persist chat/tickets and add human-agent availability, assignment, and callback SLA monitoring.
6. **Admin reporting and content:** add reconciled reports and the blog CMS if those are business priorities.
7. **Production-only checks:** verify certificate renewal/alerts, actual email configuration, backups, restore rehearsal, and deployed session/access behavior.

## Implementation update

The first five implementation tasks added the staging guide (`STAGING.md`), migrations 028 and 029, fixed 10% payment preference handling, idempotent order creation, service hiding pending approval, and staff-approved appointment cancellation/rescheduling. Admin account changes require a super administrator. Technicians can access assigned orders in a separate workspace and update permitted job statuses. Order updates are recorded in the admin audit log. The selected Preview setup shares the current database, so migrations have not been applied to live data. The migration runner now tracks applied files and requires an explicit baseline for an existing database without a ledger. Mandatory MFA and live authorization checks remain open security work.

## Evidence and limits

The review used `apps/web/src/routes`, `apps/web/src/components/admin`, `apps/web/src/lib`, and `apps/web/db/migrations`. Database contents, production logs, Vercel/Hostinger settings, email-provider events, backup/restore records, and live customer/staff authorization tests were not available. “Not present” means not found in the reviewed project source/schema; “requires external verification” is not a confirmed defect.
