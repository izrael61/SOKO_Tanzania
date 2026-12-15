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

## Advertising prices

Campaign period: **30 days**.

- Image: **TZS 5,000 per image per month**
- Video: **TZS 30,000 per video per campaign minute per month**

The browser displays a calculator, but the server independently calculates and validates the amount:

`imageCount × 5,000 + videoCount × videoMinutes × 30,000`

For example, five images and two one-minute videos total TZS 85,000 for one month.

## Snippe hosted checkout

SOKO creates a new Snippe Payment Session for each campaign using the documented POST /api/v1/sessions endpoint at https://api.snippe.sh. Snippe returns a unique hosted payment_link_url. The trader opens that link and completes payment on Snippe. SOKO calculates the total server-side.

### Monthly renewal is not an unattended debit

This is an automated hosted-checkout and renewal flow, not an automatic recurring deduction. Each month the trader opens a new payment link and authorizes payment. After Snippe verifies the payment with a signed webhook, SOKO activates or extends the advertising campaign for 30 days.

The supplied URL https://snippe.me/p/AosMkH6DHN is a Snippe short payment-link URL. Snippe documents short links as shareable URLs generated for payment sessions. URL metadata can attach an internal transaction reference, but it does not change the amount configured for the link. SOKO therefore creates a fresh amount-specific session rather than reusing the supplied link for variable campaign totals. I could not verify whether that individual link is fixed-amount or custom-amount configured.

### Configure Snippe

Set these values in the deployment environment, not in Git:

APP_BASE_URL=https://soko-tanzania.onrender.com
SNIPPE_API_BASE_URL=https://api.snippe.sh
SNIPPE_API_KEY=your_real_snippe_api_key
SNIPPE_WEBHOOK_URL=https://soko-tanzania.onrender.com/webhooks/snippe
SNIPPE_WEBHOOK_SECRET=your_snippe_webhook_signing_secret

Snippe API requests use Authorization: Bearer with the API key. The webhook signing secret is available in Snippe Dashboard > Settings > Webhook Secret. The webhook handler verifies HMAC-SHA256 over timestamp plus the exact raw request body, enforces a five-minute timestamp window, validates the transaction reference, exact amount and TZS currency, and deduplicates event IDs.

The current session requests mobile money. Snippe lists M-Pesa, Airtel Money, Mixx by Yas and Halotel as mobile-money methods in its hosted checkout documentation; actual availability depends on the merchant account. Confirm merchant approval and marketplace collection terms with Snippe before enabling vendor payouts.

Payment records start as PENDING. A browser redirect never proves payment. Only a verified payment.completed webhook activates advertising. Duplicate webhook deliveries do not extend the campaign twice. Failed, voided or expired payment events do not activate advertising. Each successful new campaign extends advertising expiry by 30 days.

No API key or webhook signing secret has been supplied yet, so real Snippe transactions have not been tested.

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
