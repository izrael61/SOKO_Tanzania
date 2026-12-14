-- ============================================================================
-- SOKO TANZANIA — COMPLETE RELATIONAL DATABASE SCHEMA
-- Supports Traders, Products/Video Ads, Customer Orders, and AzamPesa Auto-Pay
-- ============================================================================

-- 1. TRADERS / MERCHANTS TABLE
CREATE TABLE IF NOT EXISTS traders (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    handle TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    country TEXT NOT NULL DEFAULT 'Dar es Salaam',
    city TEXT NOT NULL DEFAULT 'Dar es Salaam',
    industry TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    logo_url TEXT,
    verified INTEGER NOT NULL DEFAULT 1,
    ad_access_paid INTEGER NOT NULL DEFAULT 0,
    ad_plan_name TEXT DEFAULT '',
    ad_expires_at DATETIME,
    followers INTEGER NOT NULL DEFAULT 0,
    shipping TEXT DEFAULT 'Usafirishaji Mikoa Yote Tanzania',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. PRODUCTS & VIDEO/IMAGE ADS TABLE
CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL,
    product_title TEXT NOT NULL,
    category TEXT NOT NULL,
    price_tzs INTEGER NOT NULL,
    caption TEXT NOT NULL,
    unit TEXT DEFAULT 'Kipande 1 / Seti',
    media_type TEXT NOT NULL DEFAULT 'image', -- 'image' or 'video'
    image_url TEXT,
    video_url TEXT,
    sponsored INTEGER NOT NULL DEFAULT 0,
    likes INTEGER NOT NULL DEFAULT 0,
    impressions INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (business_id) REFERENCES traders(id) ON DELETE CASCADE
);

-- 3. PRODUCT COMMENTS / BUYER QUESTIONS
CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id TEXT NOT NULL,
    author TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
);

-- 4. CUSTOMER ORDERS TABLE (DIRECT BUYER ORDERS IN TZS)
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
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (business_id) REFERENCES traders(id)
);

-- 5. AZAMPESA AUTO-PAY TRANSACTIONS TABLE (TRADER AD SUBSCRIPTIONS ONLY)
CREATE TABLE IF NOT EXISTS azampesa_payments (
    ref_code TEXT PRIMARY KEY,
    trader_id TEXT NOT NULL,
    package_id TEXT NOT NULL,
    plan_name TEXT NOT NULL,
    amount_tzs INTEGER NOT NULL,
    trader_phone TEXT NOT NULL,
    lipa_namba TEXT NOT NULL DEFAULT '5511990',
    external_tx_id TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'SUCCESS', 'FAILED'
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    confirmed_at DATETIME,
    FOREIGN KEY (trader_id) REFERENCES traders(id)
);