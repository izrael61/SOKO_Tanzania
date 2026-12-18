-- SOKO Tanzania SQLite schema (Node.js 22.5+ / node:sqlite)
-- New installs. Existing databases are migrated additively by server.js.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS traders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  handle TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  login_identifier TEXT UNIQUE,
  login_method TEXT NOT NULL DEFAULT 'email' CHECK (login_method IN ('email','phone')),
  password_hash TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Dar es Salaam',
  city TEXT NOT NULL DEFAULT 'Dar es Salaam',
  industry TEXT NOT NULL,
  whatsapp TEXT NOT NULL DEFAULT '',
  logo_url TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  email_verified INTEGER NOT NULL DEFAULT 0,
  phone_verified INTEGER NOT NULL DEFAULT 0,
  ad_access_paid INTEGER NOT NULL DEFAULT 0,
  ad_plan_name TEXT DEFAULT '',
  ad_expires_at TEXT,
  followers INTEGER NOT NULL DEFAULT 0,
  shipping TEXT DEFAULT 'Usafirishaji Mikoa Yote Tanzania',
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS otp_verifications (
  challenge_id TEXT PRIMARY KEY,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email_otp_hash TEXT NOT NULL DEFAULT '',
  phone_otp_hash TEXT NOT NULL DEFAULT '',
  identifier_type TEXT NOT NULL DEFAULT 'email' CHECK (identifier_type IN ('email','phone')),
  identifier TEXT NOT NULL DEFAULT '',
  otp_hash TEXT NOT NULL DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  product_title TEXT NOT NULL,
  category TEXT NOT NULL,
  price_tzs INTEGER NOT NULL,
  caption TEXT NOT NULL,
  unit TEXT DEFAULT 'Kipande 1 / Seti',
  media_type TEXT NOT NULL DEFAULT 'image',
  image_url TEXT,
  video_url TEXT,
  sponsored INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  subscription_item_id TEXT,
  expires_at TEXT,
  FOREIGN KEY (business_id) REFERENCES traders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id TEXT NOT NULL,
  author TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  shop_name TEXT NOT NULL,
  title TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1,
  total_tzs INTEGER NOT NULL,
  destination TEXT NOT NULL,
  buyer_name TEXT NOT NULL,
  buyer_phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Oda Imetumwa Dukani',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (business_id) REFERENCES traders(id)
);

CREATE TABLE IF NOT EXISTS soko_payments (
  ref_code TEXT PRIMARY KEY,
  trader_id TEXT NOT NULL,
  image_count INTEGER NOT NULL DEFAULT 0,
  video_count INTEGER NOT NULL DEFAULT 0,
  video_minutes INTEGER NOT NULL DEFAULT 0,
  amount_tzs INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'TZS',
  payment_phone TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'snippe',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SUCCESS','FAILED','CANCELLED')),
  provider_reference TEXT,
  provider_payment_reference TEXT,
  payment_link_url TEXT,
  checkout_url TEXT,
  payment_session_expires_at TEXT,
  package_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  confirmed_at TEXT,
  FOREIGN KEY (trader_id) REFERENCES traders(id)
);

CREATE TABLE IF NOT EXISTS snippe_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  payment_ref TEXT,
  payload_sha256 TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_soko_payment_provider_ref ON soko_payments(provider_reference);
CREATE INDEX IF NOT EXISTS idx_soko_payment_provider_payment_ref ON soko_payments(provider_payment_reference);
CREATE TABLE IF NOT EXISTS soko_app_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS snippe_payment_exceptions (
  event_id TEXT PRIMARY KEY,
  payment_ref TEXT NOT NULL,
  expected_amount_tzs INTEGER NOT NULL,
  received_amount_tzs INTEGER,
  received_currency TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (payment_ref) REFERENCES soko_payments(ref_code)
);

CREATE TABLE IF NOT EXISTS ad_subscriptions (
  subscription_id TEXT PRIMARY KEY,
  payment_ref TEXT NOT NULL UNIQUE,
  trader_id TEXT NOT NULL,
  package_id TEXT NOT NULL CHECK (package_id IN ('IMAGE_MONTHLY','VIDEO_MONTHLY','COMBO_MONTHLY')),
  amount_tzs INTEGER NOT NULL,
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','EXPIRED','CANCELLED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (payment_ref) REFERENCES soko_payments(ref_code),
  FOREIGN KEY (trader_id) REFERENCES traders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ad_subscription_items (
  item_id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL,
  trader_id TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('image','video')),
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','ASSIGNED','EXPIRED','CANCELLED')),
  post_id TEXT UNIQUE,
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (subscription_id) REFERENCES ad_subscriptions(subscription_id) ON DELETE CASCADE,
  FOREIGN KEY (trader_id) REFERENCES traders(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_ad_subscriptions_trader_expiry ON ad_subscriptions(trader_id,status,expires_at);
CREATE INDEX IF NOT EXISTS idx_ad_subscription_items_available ON ad_subscription_items(trader_id,media_type,status,expires_at);

CREATE TABLE IF NOT EXISTS soko_sessions (
  session_id TEXT PRIMARY KEY,
  trader_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (trader_id) REFERENCES traders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_traders_login_identifier
  ON traders(login_identifier) WHERE login_identifier IS NOT NULL AND login_identifier <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_traders_phone_unique ON traders(phone) WHERE phone <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_traders_email_unique ON traders(lower(email)) WHERE email <> '';
CREATE INDEX IF NOT EXISTS idx_soko_payments_trader
  ON soko_payments(trader_id, created_at);
CREATE INDEX IF NOT EXISTS idx_otp_expiry ON otp_verifications(expires_at);

-- Legacy azampesa_payments rows are renamed to legacy_payment_records_unverified
-- by server.js and any old SUCCESS status is changed to UNVERIFIED_LEGACY.
-- This prevents historical placeholder payments being treated as proof of payment.
