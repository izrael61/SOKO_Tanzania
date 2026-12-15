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

## Snippe reusable custom-amount payment link

SOKO uses one reusable Snippe **custom-amount payment link** for all traders. It does not call Snippe's API to create a new checkout session for each trader/payment attempt, and it does not require a Snippe API key for this payment-link flow.

### Trader payment flow

1. SOKO calculates the expected advertising total on the server:
   `imageCount × 5,000 + videoCount × videoMinutes × 30,000`.
2. SOKO creates its own internal payment reference and appends it to the shared Snippe URL using Snippe's documented `?meta=` URL metadata feature.
3. The trader opens the same Snippe custom-amount payment page used by all traders and manually enters the exact TZS amount displayed by SOKO.
4. Snippe sends the payment event to `/webhooks/snippe`. SOKO verifies the webhook signature, reads the unique reference from `data.metadata.url_metadata.soko_payment_ref`, and checks the paid amount and currency.
5. Only an exact, verified payment activates advertising for 30 days. A payment with the wrong amount is recorded for review and does not activate advertising.

The metadata blob is Base64-encoded, not encrypted. It contains only a random SOKO payment reference, not a trader's phone number, name, password, or other personal data. Snippe documents the `?meta=` parameter and returning it to the webhook in `data.metadata.url_metadata`.

**Important:** A custom-amount page lets the payer enter the amount. SOKO cannot force a different prefilled fixed amount for every trader through one static page. The checkout instructions therefore tell each trader to enter the exact server-calculated total. Snippe's configured minimum and maximum must cover the campaign totals SOKO accepts.

### Replace an expiring link each week

The owner-only link manager is available at:

`https://soko-tanzania.onrender.com/admin/payment-link`

Enter the administrator password and use **Load current payment link** to see the saved URL and validity mode, or paste a replacement Snippe **reusable custom-amount** link and save it. Choose **Permanent / reusable** if Snippe confirms that the link does not expire; SOKO will not apply a local expiry cutoff. Choose **Weekly refresh** if the provider link expires after seven days; SOKO then stops issuing it after seven days and requires a fresh link. In either mode, a replacement becomes active immediately, without changing code, committing to GitHub, or redeploying.

The link manager accepts HTTPS Snippe reusable links in the `https://snippe.me/p/...` or `https://snippe.me/pay/...` format. When saved, any existing `meta` query parameter is removed; SOKO adds a unique transaction reference for each trader.

### Configure Snippe and Render

Add these environment variables in Render:

```env
SNIPPE_WEBHOOK_SECRET=your_snippe_webhook_signing_secret
SOKO_PAYMENT_LINK_ADMIN_PASSWORD=a_unique_random_password_at_least_24_characters
```

- Get the webhook signing secret from Snippe Dashboard → Settings → Webhook Secret.
- Register `https://soko-tanzania.onrender.com/webhooks/snippe` as the webhook destination for the reusable payment link/account and enable `payment.completed`, `payment.failed`, `payment.voided`, and `payment.expired` events. Confirm with Snippe that dashboard-created custom-amount links deliver the `?meta=` data and signed webhook events to that endpoint before accepting live payments.
- Set a unique `SOKO_PAYMENT_LINK_ADMIN_PASSWORD` once in Render. Do not commit it to Git or share it in chat.
- Open the link manager page and paste the custom-amount URL created in Snippe.
- No `SNIPPE_API_KEY` or `SNIPPE_API_BASE_URL` is used by this reusable-link flow. The server's own SOKO endpoints create local payment records and verify signed webhooks; they do not create Snippe checkout sessions.

Payment redirects alone never prove payment. Only a valid, signed `payment.completed` webhook with the matching internal reference, exact amount, and TZS currency activates advertising. Duplicate webhook deliveries are deduplicated. A wrong-amount payment is retained as a payment exception for manual review.

This is **not an automatic monthly debit**. Each month the trader returns to SOKO and manually authorizes another payment through the shared link.

No live Snippe transaction has been tested yet. Before launch, test one low-value payment and verify that the webhook contains `data.metadata.url_metadata.soko_payment_ref`, `data.amount.value`, and `data.amount.currency` as expected.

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
