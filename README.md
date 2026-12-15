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

## Snippe subscription payment links

SOKO uses three Snippe fixed payment links, one for each subscription button. It does not create new Snippe API sessions for every trader, and no Snippe API key is required for this flow.

### Three subscription packages

| Package | Quantity included | Amount |
|---|---|---:|
| Image | 1 image | TZS 500 |
| Video | 1 video, maximum 60 seconds | TZS 1,000 |
| Combo | 1 image + 1 video, maximum 60 seconds | TZS 1,500 |

These are separate one-unit subscriptions. A trader who needs another image or video makes another subscription payment. The checkout buttons do not expose raw payment URLs; after the trader confirms a package, SOKO creates a local payment reference and redirects to the corresponding Snippe link.

The corresponding initial Snippe links are stored server-side:
- Image package: the image payment link.
- Video package: the one-minute video payment link.
- Combo package: the image + one-minute video payment link.

SOKO attaches a unique random payment reference and the package ID using Snippe's documented `?meta=` URL metadata feature. The value is Base64-encoded, not encrypted, and contains no personal data. Snippe returns URL metadata to the webhook as `data.metadata.url_metadata`.

### Subscription period is independent of link validity

Each verified `payment.completed` event creates a separate subscription:
1. SOKO checks the signed webhook, its unique payment reference, exact package amount and TZS currency.
2. The subscription starts at the payment-completion timestamp supplied by Snippe (or the signed event timestamp if the completion timestamp is absent).
3. Its expiry is one calendar month after that start time.
4. An image package creates one image slot; a video package creates one video slot; a combo creates one image slot and one video slot. Publishing a post consumes one matching slot.
5. The public Shop returns only posts whose slot and subscription have not expired. Once their expiry date is reached, those posts are no longer returned to the Shop and are removed from an open Shop view on its next expiry refresh.

The Snippe payment links themselves expire after 7 days. That expiry only prevents new payments through an outdated link. It never changes the start date, expiry date, or active status of an already-paid subscription.

### Replace the three links each week

The owner-only link manager is:

`https://soko-tanzania.onrender.com/admin/payment-link`

Enter the administrator password, load the current links, paste each replacement into its matching package field, and save all three. SOKO then starts a fresh seven-day validity window for those payment links. The replacement becomes active immediately without code edits or redeployment. Existing paid subscriptions and their media expiry dates are not modified.

The manager accepts HTTPS Snippe URLs in the `https://snippe.me/p/...` or `https://snippe.me/pay/...` formats. It is protected by `SOKO_PAYMENT_LINK_ADMIN_PASSWORD`.

### Configure Snippe and Render

Set these two values in Render:

```env
SNIPPE_WEBHOOK_SECRET=your_snippe_webhook_signing_secret
SOKO_PAYMENT_LINK_ADMIN_PASSWORD=a_unique_random_password_at_least_24_characters
```

- Get the webhook signing secret from Snippe Dashboard → Settings → Webhook Secret.
- Register `https://soko-tanzania.onrender.com/webhooks/snippe` in Snippe's webhook settings for the payment links/account and enable `payment.completed`, `payment.failed`, `payment.voided`, and `payment.expired`.
- Confirm with Snippe that fixed payment links forward the URL `?meta=` metadata to the signed webhook as `data.metadata.url_metadata`. This is required to match each payment to the trader and package.
- Ensure the three Snippe link amounts are exactly TZS 500, TZS 1,000, and TZS 1,500, respectively. A wrong amount is logged for review and does not activate a subscription.
- No `SNIPPE_API_KEY` or `SNIPPE_API_BASE_URL` is used. Payment confirmation comes from the signed webhook, not a browser redirect.

This is not an automatic recurring debit. A trader returns to SOKO each time they need another image/video unit or want to renew an expired subscription.

No live Snippe transaction has been tested yet. Before public launch, test all three links and confirm the webhook includes the expected transaction metadata, amount, and TZS currency.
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
