# SOKO Tanzania

A Tanzania-focused business marketplace and Trader Studio. This update preserves the existing emerald/orange visual design, joined-S logo, typography, Tailwind styling, and the image URLs already used in the catalogue. No replacement theme or new external product-image library has been introduced.

## Runtime

- Node.js **22.5.0 or newer** (the server uses the built-in `node:sqlite` module).
- npm
- SQLite database file: `soko_tanzania.db` (created automatically beside `server.js`).

## Run locally

```bash
npm install
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env`.

Set a strong secret in `.env` (for example, generate one with `openssl rand -hex 48`):

```env
NODE_ENV=development
PORT=3000
SESSION_SECRET=replace-with-a-random-secret-at-least-32-characters
SEED_DEMO_ACCOUNTS=false
```

Run the syntax checks, then start:

```bash
npm run check
npm start
```

Open `http://localhost:3000`.

Never commit `.env`. It is excluded by `.gitignore`; `.env.example` contains placeholders only. The previously committed `.env` file has been removed from this branch. Removing it from the latest branch does not erase earlier Git history; rotate any real credential that was ever committed.

## Authentication changes

- Registration chooses **one** login identifier: email **or** Tanzanian mobile number.
- Phone identifiers accept national `06XXXXXXXX` / `07XXXXXXXX` and international `+2556XXXXXXXX` / `+2557XXXXXXXX` formats.
- The chosen identifier receives one OTP; the other identifier is not required for login.
- Passwords are hashed with Node.js scrypt.
- Sessions are signed, stored in SQLite, use HttpOnly/SameSite cookies, and can be revoked on logout.
- Login attempts and OTP endpoints use a SQLite-backed rate limiter.
- Legacy accounts are migrated to email login identifiers from their existing email address. Existing phone contacts remain business contact details, not an additional login requirement.

### OTP delivery

Configure the email or SMS gateway in `.env.example` / `.env`. The current delivery adapter sends a generic JSON POST request; adapt its request body to the exact API contract of your chosen provider. Production registration returns an error if the chosen channel is not configured. Development mode may return a preview OTP for local testing only.

Demo accounts are **off by default**. To seed them, set `SEED_DEMO_ACCOUNTS=true` and configure a unique `DEMO_ACCOUNT_PASSWORD` of at least 12 characters. Do not use a shared or public password. Demo accounts are inserted without an OTP challenge; no demo login buttons or credentials are shown in the login interface.

## Product categories

The shop filter and business-sector selectors cover:

1. Phones & Electronics
2. Fashion & Footwear
3. Vehicles & Motors
4. Food & Agribusiness
5. Home & Living
6. Beauty & Cosmetics
7. Education & Books
8. Health & Medical
9. Construction & Hardware
10. Services & Real Estate
11. Sports & Kids

Categories remain in the Shop filters and are not displayed as primary navigation links. Existing catalogue image URLs are reused.

## Advertising subscriptions

Each successful payment buys one specific media subscription for **one calendar month from the verified payment completion date**.

- Image subscription: **TZS 5,000 for one image**.
- Video subscription: **TZS 30,000 for one video up to 60 seconds (one minute)**.
- Combo subscription: **TZS 35,000 for one image plus one video up to 60 seconds**.

Each additional image or video requires another subscription. A combo creates two independent media slots that share that subscription's one-month expiry. The publishing screen checks that uploaded or linked videos do not exceed 60 seconds. Server-side subscription slots determine which media may be published, and public Shop results exclude posts after their slot expiry.

The expiry is one calendar month, not a link-based period and not a rolling 30-day extension. Replacing a Snippe payment link does not alter existing subscriptions.

## Snippe payment sessions

SOKO creates a new hosted Snippe payment session whenever a trader chooses an advertising package. It uses a Snippe **Link Key** (plk_...), not a general-purpose API key. Link Keys support hosted payment links and sessions; they cannot trigger a direct mobile-money USSD push. The customer completes payment on Snippe's hosted checkout page.

### Advertising packages

| Package | Quantity included | Amount |
|---|---|---:|
| Image | 1 image | TZS 5,000 |
| Video | 1 video, maximum 60 seconds | TZS 30,000 |
| Combo | 1 image + 1 video, maximum 60 seconds | TZS 35,000 |

Each purchase is for one package. Additional image/video units require another payment. A combo creates two separate media slots with the same subscription start and expiry.

### Per-session webhook setup

The server calls POST https://api.snippe.sh/api/v1/sessions with the Link Key in the Authorization: Bearer header. Each session request contains:

- The fixed package amount in TZS and allowed_methods: ["mobile_money"].
- webhook_url: https://soko-tanzania.onrender.com/webhooks/snippe.
- A redirect back to SOKO's Trader Studio.
- Metadata containing the internal SOKO payment reference and package ID.
- expires_in: 3600 (one hour).

Snippe sends payment events to the webhook_url specified on that individual session. You do not need to register a permanent webhook endpoint in a Snippe dashboard menu for this per-session setup. SOKO verifies the X-Webhook-Timestamp and X-Webhook-Signature headers with the separate Snippe webhook signing secret and the original raw request body. The signature is checked before any payment is trusted.

### Subscription activation and expiry

A verified payment.completed event must match the SOKO reference, exact package amount, and TZS currency before activation. A failed, voided, expired, duplicate, or amount-mismatched event cannot grant a new subscription.

- Each successful purchase creates a subscription for **one calendar month from the verified payment completion timestamp**.
- Image creates one image slot; video creates one video slot; combo creates one image slot and one video slot.
- Publishing consumes one matching slot. Public Shop results exclude posts whose subscription slots have expired.
- The session's one-hour expiry is only the payment checkout deadline. It does not shorten or extend the one-month subscription.
- This is not an automatic recurring debit. A trader initiates another payment when they need another unit or want to renew.

### Configure Render environment variables

Set the real values directly in Render → SOKO service → Environment. Never commit real credentials to GitHub or place them in frontend code.

~~~env
SNIPPE_LINK_KEY=plk_your_rotated_link_key
SNIPPE_WEBHOOK_SECRET=whsec_your_rotated_webhook_signing_secret
SOKO_PUBLIC_URL=https://soko-tanzania.onrender.com
~~~

- Generate or rotate a Snippe Link Key and set it as SNIPPE_LINK_KEY. The Link Key shared in chat must be rotated before use.
- Get the separate webhook signing secret from Snippe Settings → Webhook Secret and set it as SNIPPE_WEBHOOK_SECRET. If a real secret has ever been committed in .env.example or another tracked file, rotate it.
- SOKO_PUBLIC_URL must be the public HTTPS origin of the deployed SOKO website.
- Keep .env.example as placeholders only. Do not commit a real Link Key, webhook secret, or administrator password.

No production transaction has been verified by this code change. Before enabling subscriptions publicly, create a test session and confirm that Snippe calls the webhook with the expected event signature, SOKO reference, amount, and TZS currency.
## Database

- New-install schema: `schema.sql`.
- Existing SQLite databases are migrated additively by `server.js`.
- Back up `soko_tanzania.db` before deploying the update.
- Do not manually run the new-install schema over a live database without a backup.

## Search Console and SEO

The page includes standard title/description and Open Graph metadata, plus the Google verification token supplied for the HTML-tag method. This does **not** publish a DNS TXT record. If Search Console is still configured for DNS verification, add the TXT record at your DNS provider; if you select HTML-tag verification, use the HTML-tag method in Search Console and verify the deployed page.

Set the canonical production domain and generate a sitemap after the final domain is confirmed. Do not submit a placeholder sitemap URL.

## Security and production readiness

Implemented in this branch: server-side identifier validation, scrypt password hashing, signed/revocable sessions, secure cookie flag in production, bounded JSON request bodies, security headers, persistent rate limiting, OTP attempt limits, and payment-intent ownership checks.

Still required before a public production launch:
- Connect and test a real email/SMS OTP provider.
- Complete Snippe integration only after official documentation and credentials arrive.
- Add and test role-based permissions for customer, wholesaler, retailer, and administrator workflows if those account roles are enabled.
- Review all business/order/ledger data persistence and access controls; the current visual marketplace still has client-side state features that need API-backed authorization before multi-user production use.
- Add upload storage with server-side MIME/size validation and malware scanning before accepting production uploads.
- Add automated integration/security tests, backups, monitoring, MFA for privileged accounts, and a privacy/legal review under Tanzania's Personal Data Protection Act, 2022.
- Confirm that the deployment platform runs Node.js 22.5+ and persists the SQLite database across restarts/deploys.

Do not interpret this branch as a completed security certification or a production-ready payment integration.
