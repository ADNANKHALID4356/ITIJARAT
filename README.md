# International Tijarat

Multi-vendor e-commerce marketplace: customer storefront, vendor dashboard and admin panel.

| Part | Stack |
| --- | --- |
| `backend/` | Node 22, Express 4, Mongoose 9 (MongoDB), JWT auth, multer + sharp image pipeline |
| `frontend/` | React 18, Vite 6, Tailwind CSS 4, React Query, React Router 7 |

## Local development

Prerequisites: Node.js 22 and a MongoDB instance (local service or Atlas).

```bash
# 1. Install
cd backend  && npm install
cd ../frontend && npm install

# 2. Configure
cp backend/.env.example  backend/.env    # set MONGODB_URI, JWT_SECRET, mail settings
cp frontend/.env.example frontend/.env

# 3. (Optional) seed realistic demo data into an EMPTY local database
cd backend && npm run seed               # prints the demo admin login
#   npm run seed -- --reset              # wipe catalogue/homepage collections first
#   SEED_ADMIN_PASSWORD=... npm run seed # choose the admin password

# 4. Run (two terminals)
cd backend  && npm start                 # API on http://localhost:3001
cd frontend && npm run dev               # site on http://localhost:3000
```

The seed script refuses to run when `NODE_ENV=production`.

To see the review screens with content, add sample reviews (local database only):

```bash
cd backend && npm run seed:reviews               # add sample reviews and best-seller picks
cd backend && npm run seed:reviews -- --remove   # delete the sample reviews and accounts
```

### Reviews and best sellers

- Logged-in customers can review a product. A review stays private until an admin publishes it in **Admin → Reviews**; editing a published review sends it back for approval.
- **Best Sellers** ranks confirmed sales from the last 90 days first, then adds the products picked in **Admin → Homepage → Best Sellers**.

### Product suggestions

- The product page, the "Added to your cart" panel and the first checkout step suggest products from `/api/recommendations`.
- "Frequently bought together" uses confirmed orders from the last 180 days and needs at least two orders sharing the products. Other suggestions come from the same category, then best sellers and well-reviewed products.
- Checkout needs at least one active account in **Admin → Payment Accounts**.

## Production build

```bash
cd frontend && npm run build             # outputs frontend/dist, served by the backend
cd backend  && npm run prod              # NODE_ENV=production node api.js
```

Production topology: Cloudflare → nginx → Node (pm2). Reference nginx cache rules are in
[`nginx-cache-config.conf`](nginx-cache-config.conf).

### Required production environment

| Variable | Notes |
| --- | --- |
| `MONGODB_URI` | Atlas `mongodb+srv://` string |
| `JWT_SECRET` | **At least 32 characters.** The server refuses to start without it. |
| `CLIENT_URL`, `ADMIN_URL`, `SITE_URL` | Comma-separated origins added to the CORS allow-list |
| `CSP_REPORT_ONLY` | `true` to only report Content-Security-Policy violations (enforced by default) |
| `RATE_LIMIT_PER_MINUTE` | General `/api` limit per IP (default 300) |
| `LOG_LEVEL` | Production writes warnings and errors only; `info` or `debug` for more. Emails, phone numbers, tokens and passwords are masked in every log line |
| `ERROR_WEBHOOK_URL` | Optional Slack/Discord/Teams webhook: server errors, crashes and browser errors are posted there (repeats suppressed) |
| `ADMIN_2FA` | `email` sends a 6-digit code at admin sign-in. Turn it on once email delivery works |

All optional settings are listed in [`backend/.env.example`](backend/.env.example).

## Tests and CI

```bash
cd backend  && npm test        # unit tests + integration tests against a throwaway MongoDB database
cd frontend && npm run lint    # ESLint; existing problems are listed in eslint-suppressions.json
```

- Integration tests start the real API on a free port with a new database (`TEST_MONGODB_URL`,
  default `mongodb://127.0.0.1:27017`), switch off email, Cloudflare and alerts, and drop the database afterwards.
- [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the backend tests (with a MongoDB service) and the
  frontend lint and build on every pull request and push to `main`.
- Lint baseline: only new problems fail. After fixing old ones, run `npm run lint:prune` to shrink the list.

## Security model (summary)

- Helmet security headers, HSTS in production, enforced CSP: the shop pages get theirs from the build (`frontend/csp.config.js`) and nginx.
- CORS allow-list; unknown origins are rejected.
- Rate limits: general API, failed logins, email-sending endpoints and order creation.
- Request bodies are stripped of `$`/dotted keys (NoSQL-injection guard), and login inputs are type-checked.
- Uploads: extension + MIME allow-list on write; on read, only media/PDF types are served, with a sandboxing CSP.
- 5xx responses never expose internal error details in production.

Implementation: [`backend/middleware/security.js`](backend/middleware/security.js),
[`backend/middleware/uploadGuard.js`](backend/middleware/uploadGuard.js),
[`backend/config/jwt.js`](backend/config/jwt.js).

## Repository layout

```
backend/        Express API (routes, controllers, models, middleware, scripts/)
frontend/       React SPA (src/pages, src/components, public/sw.js service worker)
docs/archive/   Historical planning notes, deployment guides and one-off scripts
```
