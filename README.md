# SOKO Tanzania

SOKO Tanzania is a Tanzania-focused business marketplace and Trader Studio. The production application runs as a Node.js/Express service on Render and uses Neon PostgreSQL as its durable relational database.

## Stack

- Node.js 22.5+ and Express 4 (CommonJS).
- Neon PostgreSQL on the `production` branch in AWS Singapore.
- `pg` connection pool using the Neon pooled connection string.
- Neon Object Storage (private `uploads` bucket) for trader media.
- Neon AI Gateway for the trader assistant API.
- Neon Managed Better Auth provisioned for a future deliberate authentication cutover.
- Neon Realtime enabled for the production branch and the SOKO website origin.
- Neon Function `sokohealth` (Node.js 24) for an authenticated-service-free, non-sensitive function status response.
- Render hosts the public website and Express API.

## Run locally

1. Install Node.js 22.5 or newer.
2. Install packages with `npm install`.
3. Copy `.env.example` to `.env` and configure the values listed below.
4. Run `npm run build`.
5. Run `npm start` and open `http://localhost:3000`.

The server requires `DATABASE_URL` and a `SESSION_SECRET` of at least 32 random characters. Do not commit either value.

## Neon services

The root `neon.ts` declares the services used by SOKO. The production project is:

- Project: `nameless-sky-15640910`
- Organization: `org-silent-haze-26723027`
- Branch: `production`
- Region: `aws-ap-southeast-1` (Singapore)

The production branch has PostgreSQL, Managed Auth, AI Gateway, the private Object Storage bucket `uploads`, Realtime and the `sokohealth` Neon Function. Realtime is enabled with the production Render origin and local development origin.

### Database connection

The Render service must use the pooled connection string for the `soko_app` database role. The role is limited to read/write access to the `public` schema; the application does not use the Neon owner role.

The app uses `lib/db.js` with `pg.Pool` because Render runs a long-lived Node.js process. The pool is configured for a modest connection count. SSL certificate verification is enabled; use `sslmode=verify-full` in the connection string.

### Database schema

- The repeatable SQL source is `migrations/001_neon_backend.sql`.
- Core tables include traders, OTP challenges, sessions, marketplace posts, comments, orders, order events, likes, payments, Snippe webhook events, advertising subscriptions, organizations, business profiles, conversations, messages, notifications, audit logs and file assets.
- The same initial schema has been applied to the Neon production branch.
- Check the connection using `npm run test:db` where the Neon `DATABASE_URL` and SOKO app role are available.

No SQLite database file was available in the repository workspace for a data import. The Neon schema has been created; existing SQLite rows should be exported and imported separately if there is a database file containing user records that must be preserved. Do not assume schema creation itself migrates old user data.

## Authentication and account security

SOKO registration requires a business name, unique business email, Tanzanian phone number and password. The business handle is generated automatically from the business name. Email is used for the signup OTP; traders can sign in later using either their email address or phone number. Passwords use Node.js scrypt; session signatures use `SESSION_SECRET`; session and OTP state is stored in Neon PostgreSQL.

Neon Managed Better Auth is provisioned and its production origin is trusted, but the current website's login forms have not yet been switched to the Managed Auth SDK. This avoids silently invalidating existing SOKO passwords while the current email-and-phone account flow remains in use. A separate identity migration is required before cutting over.

Signup OTP delivery uses the email provider configured by `EMAIL_API_URL`, `EMAIL_API_KEY`, and optionally `EMAIL_FROM` in Render. The provider must accept the API key; HTTP 401/403 responses are returned as a clear configuration message instead of an unexplained server error. No provider secrets are committed.

## Marketplace API

The Express API includes:
- Register using both a unique business email and Tanzanian phone number; verify signup by email OTP; sign in using email or phone.
- Public marketplace feed and trader post publishing.
- Image/video subscription checks and one-month subscription expiry.
- Customer order creation and status updates for the involved customer/trader.
- Conversation and message endpoints with membership checks.
- Post likes and comments.
- Business profile read/update.
- Payment initiation, payment status and signed Snippe webhooks.
- AI assistant requests through the Neon AI Gateway.
- `/health`, which queries PostgreSQL and reports the database role and enabled service configuration.

The current HTML/JavaScript still has some browser-side presentation and state features; not every old localStorage feature has been migrated to an API. The backend routes are now available for the next frontend integration pass.

## Media storage

The `uploads` bucket is private. When a trader submits a supported data-URL image or video, the backend validates MIME type and size, uploads it to Neon Object Storage, and stores only the object key (as `s3://uploads/...`) in PostgreSQL. Media is delivered to the website through short-lived signed GET URLs. External HTTPS media links remain supported.

## Advertising subscriptions and Snippe

SOKO's current advertising packages remain:
- Image: TZS 5,000 for one image per calendar month.
- Video: TZS 30,000 for one video up to 60 seconds per calendar month.
- Combo: TZS 35,000 for one image and one video up to 60 seconds per calendar month.

Every payment creates a new hosted Snippe session. The webhook checks the timestamp and HMAC signature, matches the internal payment reference (including Snippe payment-link URL metadata), verifies the provider, amount and TZS currency, rejects duplicate events idempotently, then grants the exact image/video slots purchased for one calendar month. Payment-link/session expiry does not shorten an entitlement after a verified payment. A duplicate successful callback cannot create additional slots.

Configure these values in Render's Environment page before enabling paid advertising:
- `SNIPPE_LINK_KEY`: rotated Snippe Link Key beginning with `plk_`.
- `SNIPPE_WEBHOOK_SECRET`: separate Snippe webhook signing secret.
- `SOKO_PUBLIC_URL`: `https://soko-tanzania.onrender.com`.

No live Snippe transaction or provider webhook has been verified in this migration. Do not treat payment initiation as production-verified until a real test payment and signed webhook are received and checked.

## Required Render environment variables

The Neon connection and Neon service variables are stored privately in Render. Do not copy credentials into source control. Both `NEON_AI_GATEWAY_BASE_URL` and `NEON_AI_GATEWAY_TOKEN` are required for the assistant; the app discovers enabled text models at runtime and reports missing credits/model access without blocking marketplace or Trader Studio features.

Required application settings:
- `DATABASE_URL` — pooled Neon URL for `soko_app`, with `sslmode=verify-full`.
- `SESSION_SECRET` — random secret, at least 32 characters.
- `NODE_ENV=production`.
- `SOKO_PUBLIC_URL=https://soko-tanzania.onrender.com`.

Neon integration settings:
- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `S3_BUCKET_NAME`.
- `NEON_AI_GATEWAY_TOKEN`, `NEON_AI_GATEWAY_BASE_URL`.
- `NEON_REALTIME_URL`, `NEON_REALTIME_SECRET`.
- `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`.

Optional provider settings:
- Email: `EMAIL_API_URL`, `EMAIL_API_KEY`, `EMAIL_FROM`.
- SMS: `SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER_ID`.
- Snippe: `SNIPPE_LINK_KEY`, `SNIPPE_WEBHOOK_SECRET`.


## Wholesale RFQs and seller quotations

The public **Omba bei ya jumla** page uses the existing PostgreSQL `rfqs` and `rfq_quotes` tables; it does not create a parallel RFQ schema. Buyers can publish a product request with a category, quantity, destination region, budget, needed-by date, and expiry. Sellers can browse open requests and quote against one of their own active listings that has wholesale enabled.

For a wholesale listing, the seller sets a minimum order quantity and an allowed quantity increment. The server validates both values again when the quote is submitted and when it is accepted. Quotes have their own validity window, bounded by the request expiry. Only the request's buyer can view every quote or accept one; sellers can see only their own quote for another trader's request.

Accepting a live quote creates a normal SOKO marketplace order, links it to the RFQ and quote, records an order event, and notifies both parties. The order continues through the existing seller-ships / buyer-confirms-receipt flow. Inventory checks happen at dispatch, and Trader Studio sale/invoice records are created after receipt confirmation. This RFQ feature does not collect payment, escrow funds, or book a courier; those steps remain between the buyer and seller.

## Checks

- `npm run build` checks server, database helper, Neon Function and inline browser JavaScript syntax.
- `npm run test:db` performs a real PostgreSQL connection check and verifies the `neondb` database and `soko_app` role.
- Render `/health` performs a live PostgreSQL query.
- The Neon Function is deployed separately as `sokohealth`.

## Remaining production work

- Connect an approved SMS or email delivery provider and run real OTP delivery tests.
- Add the rotated Snippe credentials and complete a real test payment plus signed webhook verification.
- Perform an export/import if historical SQLite records exist and need preserving.
- Migrate the remaining browser-localized features to the new API and wire realtime subscriptions into the frontend.
- Complete the Managed Auth migration only after choosing a safe path for existing accounts and phone sign-in.
- Add scheduled backup/restore drills, monitoring, and a production privacy/security review.

## Google Search Console

The Google Search Console verification file `googleb34c66d679a0ac18.html` is stored at the repository root and served at `/googleb34c66d679a0ac18.html` by an explicit Express route in `server.js`. Keep the filename and file contents unchanged while this Search Console property is being verified.
