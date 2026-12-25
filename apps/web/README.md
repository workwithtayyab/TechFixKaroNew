# TechFixKaro

Technology services platform for CCTV installation, computer/laptop repair, network setup, and IT support. Part of Tecelix Solutions Pvt. Ltd.

## Tech Stack

- **Framework**: React Router 8 (SSR)
- **Database**: PostgreSQL via `pg` package
- **Authentication**: Argon2id password hashing, server-side sessions with HttpOnly cookies
- **Styling**: Tailwind CSS + Radix UI
- **Language**: TypeScript
- **Build**: Vite + Rolldown

## Security Features

- Argon2id password hashing (cost 12 bcrypt fallback)
- Server-side session management with SHA-256 token hashes
- HttpOnly, Secure, SameSite=Strict cookies (8-hour expiry)
- Rate limiting: 5 login attempts per 15 min per IP, 5 enquiries per 10 min per IP
- CSRF protection on all admin POST/PUT/DELETE routes
- `Cache-Control: no-store` on all admin/auth responses
- Parameterized SQL queries (no injection risk)
- Security headers: CSP, HSTS, X-Frame-Options, etc.

## Local Setup

1. **Prerequisites**:
   - Node.js 20+
   - PostgreSQL 14+
   - Bun or npm

2. **Environment Variables**:
   ```bash
   cp apps/web/.env.example apps/web/.env
   # Edit .env with your database credentials and secrets
   ```

3. **Database Setup**:
   ```bash
   # Run migrations
   npm run db:migrate --prefix apps/web
   ```

4. **Create Admin User**:
   ```bash
   npm run admin:create --prefix apps/web
   # Enter email and password when prompted
   ```

5. **Development**:
   ```bash
   npm run dev --prefix apps/web
   ```

6. **Build & Production**:
   ```bash
   npm run build --prefix apps/web
   npm run start --prefix apps/web
   ```

## Deployment

1. **Environment Variables Required**:
   - `DATABASE_URL` - PostgreSQL connection string
   - `SESSION_SECRET` - Random 32+ character string
   - `SITE_ORIGIN` - Production URL (e.g., `https://www.techfixkaro.com`)
   - `GOOGLE_SITE_VERIFICATION` - Optional token from Search Console's HTML-tag verification method
   - `ECOMMERCE_GA_ID` - Optional GA4 Measurement ID; analytics respects the site's consent settings
   - Optional service-request email notification settings: `RESEND_API_KEY`, `NOTIFICATION_EMAIL`, and `NOTIFICATION_EMAIL_FROM`. Configure secrets in Vercel, never commit them. After submitting the request form, customers can choose to open WhatsApp with their details prefilled; the customer reviews and sends that message themselves.

2. **Database**:
   - Run migrations against production database: `npm run db:migrate`
   - Create admin user: `npm run admin:create`

3. **Proxy Configuration**:
   - Set `X-Real-IP` header at the reverse proxy
   - Block direct access to origin (only allow proxy)
   - Configure admin IP allowlist at edge/firewall

4. **DNS & TLS**:
   - Configure DMARC/SPF for email delivery
   - Ensure HSTS works (HTTPS only)

## Search Visibility Setup

The application publishes canonical URLs, page metadata, Organization and Service JSON-LD, `robots.txt`, and `/sitemap.xml`. After the production domain is connected:

1. Add `https://www.techfixkaro.com` as a URL-prefix property in Google Search Console.
2. Choose HTML-tag verification, copy only the verification token into Vercel's Production environment variable `GOOGLE_SITE_VERIFICATION`, and redeploy. Complete verification in Search Console.
3. Submit `https://www.techfixkaro.com/sitemap.xml` in Search Console and inspect the homepage and service URLs for crawl/indexing issues.
4. Set `ECOMMERCE_GA_ID` in Vercel only after creating the GA4 property. The existing tracking runtime waits for analytics consent.
5. Claim or verify the matching Google Business Profile separately. Keep the public business name, contact details, hours, and service areas consistent with the site; only publish hours or an address that customers can verify.

## Project Structure

```
apps/web/
├── db/migrations/        # SQL migrations
├── src/
│   ├── components/       # React components
│   ├── hooks/            # Custom React hooks
│   ├── lib/              # Server utilities (db, auth, rate-limit)
│   └── routes/           # React Router routes (pages + APIs)
├── migrate.js            # Migration runner
├── create-admin.js       # Admin user CLI
└── package.json
```

## API Endpoints

- `POST /api/enquiries` - Submit contact form (rate limited, validated)
- `GET /api/admin/enquiries` - List enquiries (admin only)
- `POST /api/admin/enquiries/handled` - Toggle handled status
- `POST /api/admin/enquiries/delete` - Delete enquiry
- `GET /api/admin/services` - List services
- `POST /api/admin/services/upsert` - Create/update service
- `POST /api/admin/services/delete` - Delete service
- `GET /api/admin/settings` - Get site settings
- `POST /api/admin/settings/save` - Save site setting
- `POST /api/auth/login` - Admin login
- `POST /api/auth/logout` - Admin logout
- `GET /api/auth/session` - Check session

## License

Private - Tecelix Solutions Pvt. Ltd.
