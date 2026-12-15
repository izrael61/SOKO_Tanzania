require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;
if (process.env.NODE_ENV === 'production' && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error('SESSION_SECRET must be configured with at least 32 random characters in production.');
}
const SERVER_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(48).toString('hex');

// ==================== 1. STRICT HTTP SECURITY HEADERS ====================
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self' https: data: blob:; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' https: data: blob:; media-src 'self' https: data: blob:; connect-src 'self' https:; frame-ancestors 'none'; base-uri 'self'; form-action 'self';"
  );
  next();
});

app.use(express.json({ limit: '16mb', verify: (req, res, buffer) => { req.rawBody = Buffer.from(buffer); } }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

// Block sensitive server/database files from public access
app.use((req, res, next) => {
  const blocked = /(\.env|\.db|\.db-wal|\.db-shm|\.sql|server\.js|package\.json|package-lock\.json|\.git)/i;
  if (blocked.test(req.path)) {
    return res.status(403).json({ ok: false, error: 'Access denied.' });
  }
  next();
});

// ==================== 2. SQLITE-BACKED RATE LIMITER ====================
function rateLimit({ windowMs, max, keyPrefix }) {
  return (req, res, next) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
    const key = keyPrefix + ':' + ip;
    const now = Date.now();
    try {
      const row = db.prepare('SELECT count, reset_at FROM rate_limit_buckets WHERE bucket_key = ?').get(key);
      if (!row || now > row.reset_at) {
        db.prepare('INSERT INTO rate_limit_buckets (bucket_key,count,reset_at) VALUES (?,1,?) ON CONFLICT(bucket_key) DO UPDATE SET count=1,reset_at=excluded.reset_at').run(key, now + windowMs);
        return next();
      }
      if (row.count >= max) {
        const retry = Math.max(1, Math.ceil((row.reset_at - now) / 1000));
        res.setHeader('Retry-After', String(retry));
        return res.status(429).json({ ok:false, error:'Maombi mengi. Subiri sekunde ' + retry + ' kabla ya kujaribu tena.' });
      }
      db.prepare('UPDATE rate_limit_buckets SET count=count+1 WHERE bucket_key=?').run(key);
      return next();
    } catch (error) {
      console.error('Rate limiter unavailable:', error.message);
      return res.status(503).json({ ok:false, error:'Huduma ya usalama haipatikani kwa sasa.' });
    }
  };
}
setInterval(() => {
  const now = Date.now();
  db.prepare('DELETE FROM rate_limit_buckets WHERE reset_at < ?').run(now);
  db.prepare('DELETE FROM otp_verifications WHERE expires_at < ?').run(now - 24 * 60 * 60 * 1000);
  db.prepare('DELETE FROM soko_sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)').run(now, now - 30 * 24 * 60 * 60 * 1000);
}, 60 * 60 * 1000).unref();

// ==================== 3. SQLITE DATABASE & SECURITY TABLES ====================
const db = new DatabaseSync(path.join(__dirname, 'soko_tanzania.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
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
    email_verified INTEGER NOT NULL DEFAULT 1,
    phone_verified INTEGER NOT NULL DEFAULT 1,
    ad_access_paid INTEGER NOT NULL DEFAULT 0,
    ad_plan_name TEXT DEFAULT '',
    ad_expires_at DATETIME,
    followers INTEGER NOT NULL DEFAULT 0,
    shipping TEXT DEFAULT 'Usafirishaji Mikoa Yote Tanzania',
    failed_logins INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS otp_verifications (
    challenge_id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    email_otp_hash TEXT NOT NULL,
    phone_otp_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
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
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (business_id) REFERENCES traders(id) ON DELETE CASCADE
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
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (business_id) REFERENCES traders(id)
);

`);


function ensureColumn(table, column, definition) {
  const columns = db.prepare('PRAGMA table_info(' + table + ')').all();
  if (!columns.some((columnInfo) => columnInfo.name === column)) {
    db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + definition);
  }
}

ensureColumn('traders', 'login_identifier', 'TEXT');
ensureColumn('traders', 'login_method', "TEXT NOT NULL DEFAULT 'email'");
ensureColumn('otp_verifications', 'identifier_type', "TEXT NOT NULL DEFAULT 'email'");
ensureColumn('otp_verifications', 'identifier', "TEXT NOT NULL DEFAULT ''");
ensureColumn('otp_verifications', 'otp_hash', "TEXT NOT NULL DEFAULT ''");
db.exec(`
  UPDATE traders
  SET login_identifier = COALESCE(NULLIF(login_identifier, ''), lower(email)),
      login_method = COALESCE(NULLIF(login_method, ''), 'email')
  WHERE login_identifier IS NULL OR login_identifier = '';

  CREATE UNIQUE INDEX IF NOT EXISTS idx_traders_login_identifier
    ON traders(login_identifier)
    WHERE login_identifier IS NOT NULL AND login_identifier <> '';

  CREATE TABLE IF NOT EXISTS soko_payments (
    ref_code TEXT PRIMARY KEY, trader_id TEXT NOT NULL,
    image_count INTEGER NOT NULL DEFAULT 0, video_count INTEGER NOT NULL DEFAULT 0,
    video_minutes INTEGER NOT NULL DEFAULT 0, amount_tzs INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'TZS', payment_phone TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'snippe', status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SUCCESS','FAILED','CANCELLED')),
    provider_reference TEXT, provider_payment_reference TEXT,
    payment_link_url TEXT, checkout_url TEXT, payment_session_expires_at TEXT,
    idempotency_key TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, confirmed_at TEXT,
    FOREIGN KEY (trader_id) REFERENCES traders(id)
  );
  CREATE TABLE IF NOT EXISTS soko_sessions (
    session_id TEXT PRIMARY KEY, trader_id TEXT NOT NULL, expires_at INTEGER NOT NULL,
    revoked_at INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (trader_id) REFERENCES traders(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS rate_limit_buckets (
    bucket_key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL
  );
`);

ensureColumn('soko_payments', 'provider_payment_reference', 'TEXT');
ensureColumn('soko_payments', 'payment_link_url', 'TEXT');
ensureColumn('soko_payments', 'checkout_url', 'TEXT');
ensureColumn('soko_payments', 'payment_session_expires_at', 'TEXT');
ensureColumn('soko_payments', 'package_id', 'TEXT');
ensureColumn('posts', 'subscription_item_id', 'TEXT');
ensureColumn('posts', 'expires_at', 'TEXT');
ensureColumn('traders', 'ad_expires_at', 'TEXT');
db.exec(`
  CREATE TABLE IF NOT EXISTS snippe_webhook_events (
    event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, payment_ref TEXT,
    payload_sha256 TEXT NOT NULL, received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_soko_payment_provider_ref ON soko_payments(provider_reference);
  CREATE INDEX IF NOT EXISTS idx_soko_payment_provider_payment_ref ON soko_payments(provider_payment_reference);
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
`);


const AD_SUBSCRIPTION_PACKAGES = Object.freeze({
  IMAGE_MONTHLY: { amountTzs:5000, imageCount:1, videoCount:0, videoMinutes:0, name:'Usajili wa Picha 1' },
  VIDEO_MONTHLY: { amountTzs:30000, imageCount:0, videoCount:1, videoMinutes:1, name:'Usajili wa Video 1 (Dakika 1)' },
  COMBO_MONTHLY: { amountTzs:35000, imageCount:1, videoCount:1, videoMinutes:1, name:'Usajili wa Picha 1 + Video 1 (Dakika 1)' }
});
const DEFAULT_SNIPPE_SUBSCRIPTION_LINKS = Object.freeze({
  IMAGE_MONTHLY: 'https://snippe.me/p/EhD5wlWZjl',
  VIDEO_MONTHLY: 'https://snippe.me/p/SxE0fEWWfR',
  COMBO_MONTHLY: 'https://snippe.me/p/5u9pTEweS7'
});
const settingWrite = db.prepare('INSERT INTO soko_app_settings(setting_key,setting_value,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO NOTHING');
for (const [packageId, link] of Object.entries(DEFAULT_SNIPPE_SUBSCRIPTION_LINKS)) {
  const urlKey = 'SNIPPE_LINK_' + packageId + '_URL';
  const expiryKey = 'SNIPPE_LINK_' + packageId + '_EXPIRES_AT';
  settingWrite.run(urlKey,link);
  settingWrite.run(expiryKey,new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString());
}

const legacyPayments = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='azampesa_payments'").get();
if (legacyPayments && !db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='legacy_payment_records_unverified'").get()) {
  db.exec('ALTER TABLE azampesa_payments RENAME TO legacy_payment_records_unverified');
  db.exec("UPDATE legacy_payment_records_unverified SET status='UNVERIFIED_LEGACY' WHERE status='SUCCESS'");
}

// ==================== 4. CRYPTOGRAPHIC & VALIDATION HELPERS ====================
function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(plain, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(String(plain), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

// ==================== 4B. DEMO ACCOUNTS (NO OTP REQUIRED) ====================
function seedInitialDemoAccounts() {
  if (String(process.env.SEED_DEMO_ACCOUNTS || 'false').toLowerCase() !== 'true') return;
  const demoPassword = process.env.DEMO_ACCOUNT_PASSWORD;
  if (!demoPassword || demoPassword.length < 12) {
    console.warn('[SOKO] Demo seeding skipped: configure DEMO_ACCOUNT_PASSWORD (12+ characters).');
    return;
  }
  const demos = [
    {id:'BIZ-101',name:'Kariakoo Smart Tech',handle:'kariakootech',identifier:'izraelkid@gmail.com',country:'Dar es Salaam',industry:'Phones & Electronics',whatsapp:'255784700984',logo:'https://images.unsplash.com/photo-1531297484001-80022131f5a1?auto=format&fit=crop&w=240&q=80',followers:1480},
    {id:'BIZ-102',name:'Dodoma Fashion & Leather',handle:'dodomafashion',identifier:'its.izzzy47@gmail.com',country:'Dodoma',industry:'Fashion & Footwear',whatsapp:'255759840867',logo:'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=240&q=80',followers:960},
    {id:'BIZ-103',name:'Arusha Auto & Motors',handle:'arushamotors',identifier:'israeleliastz@gmail.com',country:'Arusha',industry:'Vehicles & Motors',whatsapp:'255712505141',logo:'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=240&q=80',followers:2150}
  ];
  const insert = db.prepare(`INSERT OR IGNORE INTO traders
    (id,name,handle,email,login_identifier,login_method,password_hash,country,city,industry,whatsapp,logo_url,verified,email_verified,phone_verified,followers)
    VALUES (?,?,?,?,?,'email',?,?,?,?,?,?,1,1,0,?)`);
  for (const d of demos) {
    if (!db.prepare('SELECT id FROM traders WHERE id=? OR login_identifier=? OR handle=?').get(d.id,d.identifier,d.handle)) {
      insert.run(d.id,d.name,d.handle,d.identifier,d.identifier,hashPassword(demoPassword),d.country,d.country,d.industry,d.whatsapp,d.logo,d.followers);
    }
  }
}
seedInitialDemoAccounts();

function hashOtp(challengeId, code) {
  return crypto
    .createHmac('sha256', SERVER_SECRET)
    .update(`${challengeId}:${String(code).trim()}`)
    .digest('hex');
}

function safeCompareHex(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function normalizeTzPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (/^255[67]\d{8}$/.test(digits)) return digits;
  if (/^0[67]\d{8}$/.test(digits)) return '255' + digits.slice(1);
  return '';
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

const VALID_TZ_REGIONS = new Set([
  'Dar es Salaam','Dodoma','Arusha','Mwanza','Mbeya','Zanzibar','Morogoro','Kilimanjaro','Tanga',
  'Iringa','Kagera','Geita','Kigoma','Lindi','Manyara','Mara','Mtwara','Njombe','Pwani',
  'Rukwa','Ruvuma','Shinyanga','Simiyu','Singida','Songwe','Tabora'
]);

const VALID_INDUSTRIES = new Set([
  'Fashion & Footwear',
  'Phones & Electronics',
  'Vehicles & Motors',
  'Food & Agribusiness',
  'Home & Living',
  'Beauty & Cosmetics',
  'Education & Books',
  'Health & Medical',
  'Construction & Hardware',
  'Services & Real Estate',
  'Sports & Kids'
]);

function validateRegistrationFields({ name, handle, identifierType, identifier, email, phone, whatsapp, password, country, industry }) {
  const cleanName=String(name||'').trim();
  const cleanHandle=String(handle||'').trim().toLowerCase().replace(/^@/,'');
  const type=String(identifierType||'').toLowerCase();
  const rawIdentifier=String(identifier||'').trim();
  const cleanIdentifier=type==='email'?rawIdentifier.toLowerCase():type==='phone'?normalizeTzPhone(rawIdentifier):'';
  const cleanEmail=type==='email'?cleanIdentifier:cleanIdentifier+'@phone.soko.invalid';
  const contactInput=String(whatsapp||phone||'').trim();
  const cleanPhone=contactInput?normalizeTzPhone(contactInput):(type==='phone'?cleanIdentifier:'');
  const rawPassword=String(password||'');
  if(cleanName.length<3||cleanName.length>80)return {ok:false,error:'Jina la biashara lazima liwe na herufi 3 hadi 80.'};
  if(!/^[a-z0-9_]{3,30}$/.test(cleanHandle))return {ok:false,error:'Business @handle lazima iwe na herufi ndogo, namba au underscore (3–30).'};
  if(!['email','phone'].includes(type))return {ok:false,error:'Chagua njia moja tu ya kuingia: Email au Simu.'};
  if(type==='email'&&!isValidEmail(cleanIdentifier))return {ok:false,error:'Weka email sahihi.'};
  if(type==='phone'&&!cleanIdentifier)return {ok:false,error:'Namba ya Tanzania lazima ianze na 06 au 07, au +2556/+2557.'};
  if(contactInput&&!cleanPhone)return {ok:false,error:'Namba ya WhatsApp si sahihi.'};
  if(rawPassword.length<8||!/[A-Z]/.test(rawPassword)||!/[a-z]/.test(rawPassword)||!/[0-9]/.test(rawPassword))return {ok:false,error:'Nywila iwe na angalau herufi 8, herufi kubwa, herufi ndogo na namba.'};
  if(country&&!VALID_TZ_REGIONS.has(String(country)))return {ok:false,error:'Chagua mkoa sahihi wa Tanzania.'};
  if(industry&&!VALID_INDUSTRIES.has(String(industry)))return {ok:false,error:'Chagua sekta sahihi ya biashara.'};
  return {ok:true,cleanName,cleanHandle,cleanEmail,cleanPhone,cleanIdentifier,identifierType:type,rawPassword};
}
function issueSessionCookie(res, traderId) {
  const sessionId=crypto.randomBytes(32).toString('hex');
  const expiresAt=Date.now()+7*24*3600*1000;
  db.prepare('INSERT INTO soko_sessions(session_id,trader_id,expires_at) VALUES(?,?,?)').run(sessionId,traderId,expiresAt);
  const payload=Buffer.from(JSON.stringify({sid:sessionId,tid:traderId,exp:expiresAt})).toString('base64url');
  const sig=crypto.createHmac('sha256',SERVER_SECRET).update(payload).digest('base64url');
  res.setHeader('Set-Cookie',`soko_session=${payload}.${sig}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${process.env.NODE_ENV==='production'?'; Secure':''}`);
}
function getSessionTrader(req) {
  const item=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('soko_session='));
  if(!item)return null;
  const parts=item.slice('soko_session='.length).split('.');
  if(parts.length!==2)return null;
  const [payload,sig]=parts,expected=crypto.createHmac('sha256',SERVER_SECRET).update(payload).digest('base64url');
  if(sig.length!==expected.length||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))return null;
  let data;try{data=JSON.parse(Buffer.from(payload,'base64url').toString());}catch{return null;}
  if(!data.sid||!data.tid||Date.now()>data.exp)return null;
  const session=db.prepare('SELECT * FROM soko_sessions WHERE session_id=? AND trader_id=? AND revoked_at IS NULL AND expires_at>?').get(data.sid,data.tid,Date.now());
  return session?db.prepare('SELECT * FROM traders WHERE id=?').get(data.tid):null;
}
function addOneCalendarMonth(startValue) {
  const start = new Date(startValue);
  if (!Number.isFinite(start.getTime())) throw new Error('INVALID_SUBSCRIPTION_START_DATE');
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth() + 1;
  const day = start.getUTCDate();
  const maxDay = new Date(Date.UTC(year,month+1,0)).getUTCDate();
  return new Date(Date.UTC(
    year,month,Math.min(day,maxDay),
    start.getUTCHours(),start.getUTCMinutes(),start.getUTCSeconds(),start.getUTCMilliseconds()
  )).toISOString();
}
function expireAdSubscriptions() {
  const now = new Date().toISOString();
  db.prepare("UPDATE ad_subscriptions SET status='EXPIRED' WHERE status='ACTIVE' AND expires_at<=?").run(now);
  db.prepare("UPDATE ad_subscription_items SET status='EXPIRED' WHERE status IN ('AVAILABLE','ASSIGNED') AND expires_at<=?").run(now);
}
function getTraderAdSummary(traderId) {
  expireAdSubscriptions();
  const now = new Date().toISOString();
  const subscriptions = db.prepare(
    "SELECT subscription_id,payment_ref,package_id,amount_tzs,starts_at,expires_at,status FROM ad_subscriptions WHERE trader_id=? AND status='ACTIVE' AND expires_at>? ORDER BY starts_at DESC"
  ).all(traderId,now);
  const items = db.prepare(
    "SELECT item_id,subscription_id,media_type,status,post_id,starts_at,expires_at FROM ad_subscription_items WHERE trader_id=? AND status IN ('AVAILABLE','ASSIGNED') AND expires_at>? ORDER BY expires_at ASC"
  ).all(traderId,now);
  const availableImageSlots = items.filter(item=>item.media_type==='image'&&item.status==='AVAILABLE').length;
  const availableVideoSlots = items.filter(item=>item.media_type==='video'&&item.status==='AVAILABLE').length;
  const hasActive = items.length>0;
  const latest = subscriptions[0];
  return {
    subscriptions:subscriptions.map(item=>({
      id:item.subscription_id,refCode:item.payment_ref,packageId:item.package_id,
      name:AD_SUBSCRIPTION_PACKAGES[item.package_id]?.name||item.package_id,
      amountTzs:item.amount_tzs,startsAt:item.starts_at,expiresAt:item.expires_at,status:item.status
    })),
    slots:items.map(item=>({
      id:item.item_id,subscriptionId:item.subscription_id,mediaType:item.media_type,
      status:item.status,postId:item.post_id,startsAt:item.starts_at,expiresAt:item.expires_at
    })),
    availableImageSlots,availableVideoSlots,
    adAccessPaid:hasActive,
    adPlanName:latest?(AD_SUBSCRIPTION_PACKAGES[latest.package_id]?.name||latest.package_id):''
  };
}
function hasActiveAdvertising(trader) {
  if (!trader) return false;
  return getTraderAdSummary(trader.id).adAccessPaid;
}

// ==================== 5. SINGLE-IDENTIFIER OTP AUTHENTICATION ====================
async function dispatchSingleOtp({type,identifier,code,businessName}) {
  const url=type==='email'?process.env.EMAIL_API_URL:process.env.SMS_API_URL;
  const key=type==='email'?process.env.EMAIL_API_KEY:process.env.SMS_API_KEY;
  if(!url||!key){if(process.env.NODE_ENV==='production')throw new Error('OTP_DELIVERY_NOT_CONFIGURED');return false;}
  const body=type==='email'
    ? {from:process.env.EMAIL_FROM||'security@sokotanzania.co.tz',to:identifier,subject:'SOKO Tanzania — uthibitisho wa akaunti',text:'Habari '+businessName+'. OTP yako ni '+code+'. Inaisha baada ya dakika 5.'}
    : {to:identifier,sender:process.env.SMS_SENDER_ID||'SOKO TZ',message:'SOKO Tanzania: OTP yako ni '+code+'. Inaisha baada ya dakika 5.'};
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('OTP provider HTTP '+response.status);
  return true;
}
app.post('/api/auth/request-otp',rateLimit({windowMs:10*60*1000,max:5,keyPrefix:'otp_req'}),async(req,res)=>{
 try{
  const check=validateRegistrationFields(req.body||{});
  if(!check.ok)return res.status(400).json({ok:false,error:check.error});
  const {cleanName:name,cleanHandle:handle,cleanEmail:email,cleanPhone:phone,cleanIdentifier:identifier,identifierType}=check;
  if(db.prepare('SELECT id FROM traders WHERE handle=? OR login_identifier=?').get(handle,identifier))return res.status(409).json({ok:false,error:'Handle au taarifa ya kuingia tayari imesajiliwa.'});
  const challengeId='OTP-'+crypto.randomBytes(16).toString('hex'),otp=String(crypto.randomInt(100000,1000000)),expires=Date.now()+300000;
  db.prepare(`INSERT INTO otp_verifications(challenge_id,email,phone,email_otp_hash,phone_otp_hash,identifier_type,identifier,otp_hash,expires_at)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(challengeId,identifierType==='email'?identifier:'',identifierType==='phone'?identifier:'','','',identifierType,identifier,hashOtp(challengeId,otp),expires);
  const delivered=await dispatchSingleOtp({type:identifierType,identifier,code:otp,businessName:name});
  const out={ok:true,challengeId,identifierType,expiresInSeconds:300};
  if(!delivered&&process.env.NODE_ENV!=='production')out.devPreviewCode=otp;
  return res.json(out);
 }catch(err){if(err.message==='OTP_DELIVERY_NOT_CONFIGURED')return res.status(503).json({ok:false,error:'Huduma ya uthibitishaji haijaunganishwa bado. Weka SMS au Email gateway kabla ya uzinduzi.'});console.error('OTP error:',err.message);return res.status(502).json({ok:false,error:'Imeshindikana kutuma OTP.'});}
});
app.post('/api/auth/verify-register',rateLimit({windowMs:10*60*1000,max:8,keyPrefix:'otp_verify'}),(req,res)=>{
 try{
  const record=db.prepare('SELECT * FROM otp_verifications WHERE challenge_id=?').get(String(req.body.challengeId||''));
  if(!record||record.used)return res.status(400).json({ok:false,error:'OTP haipo au imetumika. Omba nyingine.'});
  if(Date.now()>record.expires_at)return res.status(400).json({ok:false,error:'OTP imeisha muda.'});
  if(record.attempts>=5)return res.status(429).json({ok:false,error:'Majaribio yamezidi. Omba OTP mpya.'});
  if(!safeCompareHex(hashOtp(record.challenge_id,req.body.otpCode),record.otp_hash)){db.prepare('UPDATE otp_verifications SET attempts=attempts+1 WHERE challenge_id=?').run(record.challenge_id);return res.status(400).json({ok:false,error:'OTP si sahihi.'});}
  const check=validateRegistrationFields(req.body||{});
  if(!check.ok)return res.status(400).json({ok:false,error:check.error});
  if(check.cleanIdentifier!==record.identifier||check.identifierType!==record.identifier_type)return res.status(400).json({ok:false,error:'Taarifa za kuingia hazilingani na OTP.'});
  if(db.prepare('SELECT id FROM traders WHERE handle=? OR login_identifier=?').get(check.cleanHandle,check.cleanIdentifier))return res.status(409).json({ok:false,error:'Handle au taarifa ya kuingia tayari imesajiliwa.'});
  const id='BIZ-'+crypto.randomBytes(6).toString('hex').toUpperCase(),logo=/^https:\/\/[^<>"']+$/i.test(String(req.body.logoUrl||''))?String(req.body.logoUrl):'';
  db.prepare(`INSERT INTO traders(id,name,handle,email,login_identifier,login_method,password_hash,country,city,industry,whatsapp,logo_url,verified,email_verified,phone_verified,followers)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,1)`).run(id,check.cleanName,check.cleanHandle,check.cleanEmail,check.cleanIdentifier,check.identifierType,hashPassword(check.rawPassword),String(req.body.country||'Dar es Salaam'),String(req.body.country||'Dar es Salaam'),String(req.body.industry||'Fashion & Footwear'),check.cleanPhone,logo,check.identifierType==='email'?1:0,check.identifierType==='phone'?1:0);
  db.prepare('UPDATE otp_verifications SET used=1 WHERE challenge_id=?').run(record.challenge_id);
  const trader=db.prepare('SELECT * FROM traders WHERE id=?').get(id);issueSessionCookie(res,id);
  return res.status(201).json({ok:true,trader:{id:trader.id,name:trader.name,handle:trader.handle,email:check.identifierType==='email'?check.cleanIdentifier:'',loginMethod:check.identifierType,loginIdentifier:check.cleanIdentifier,country:trader.country,city:trader.city,industry:trader.industry,whatsapp:trader.whatsapp,logoUrl:logo,verified:true,adAccessPaid:false,followers:1}});
 }catch(err){console.error('Registration error:',err.message);return res.status(500).json({ok:false,error:'Usajili haujakamilika. Jaribu tena.'});}
});
app.post('/api/auth/login',rateLimit({windowMs:15*60*1000,max:10,keyPrefix:'login'}),(req,res)=>{
 try{
  const raw=String(req.body.identifier||'').trim(),identifier=raw.includes('@')?raw.toLowerCase():normalizeTzPhone(raw),password=String(req.body.password||'');
  if(!identifier||password.length<8)return res.status(400).json({ok:false,error:'Weka email au namba sahihi ya Tanzania pamoja na nywila.'});
  const trader=db.prepare('SELECT * FROM traders WHERE login_identifier=?').get(identifier);
  if(!trader)return res.status(401).json({ok:false,error:'Taarifa za kuingia si sahihi.'});
  if(trader.locked_until&&Date.now()<trader.locked_until)return res.status(423).json({ok:false,error:'Akaunti imefungwa kwa muda kwa usalama.'});
  if(!verifyPassword(password,trader.password_hash)){const n=(trader.failed_logins||0)+1;db.prepare('UPDATE traders SET failed_logins=?,locked_until=? WHERE id=?').run(n,n>=5?Date.now()+900000:0,trader.id);return res.status(401).json({ok:false,error:'Taarifa za kuingia si sahihi.'});}
  db.prepare('UPDATE traders SET failed_logins=0,locked_until=0 WHERE id=?').run(trader.id);issueSessionCookie(res,trader.id);
  const adSummary=getTraderAdSummary(trader.id);
  return res.json({ok:true,trader:{id:trader.id,name:trader.name,handle:trader.handle,email:trader.login_method==='email'?trader.login_identifier:'',loginMethod:trader.login_method,loginIdentifier:trader.login_identifier,country:trader.country,city:trader.city,industry:trader.industry,whatsapp:trader.whatsapp,logoUrl:trader.logo_url,verified:Boolean(trader.verified),adAccessPaid:adSummary.adAccessPaid,adPlanName:adSummary.adPlanName,adSubscriptions:adSummary.subscriptions,adSlots:adSummary.slots,availableImageSlots:adSummary.availableImageSlots,availableVideoSlots:adSummary.availableVideoSlots,followers:trader.followers}});
 }catch(err){console.error('Login error:',err.message);return res.status(500).json({ok:false,error:'Hitilafu ya seva wakati wa kuingia.'});}
});
app.get('/api/auth/session',(req,res)=>{
  const trader=getSessionTrader(req);
  if(!trader)return res.status(401).json({ok:false,error:'Hujaingia.'});
  const adSummary=getTraderAdSummary(trader.id);
  return res.json({ok:true,trader:{
    id:trader.id,name:trader.name,handle:trader.handle,
    email:trader.login_method==='email'?trader.login_identifier:'',
    loginMethod:trader.login_method,loginIdentifier:trader.login_identifier,
    country:trader.country,city:trader.city,industry:trader.industry,
    whatsapp:trader.whatsapp||'',logoUrl:trader.logo_url||'',
    verified:Boolean(trader.verified),adAccessPaid:adSummary.adAccessPaid,
    adPlanName:adSummary.adPlanName,adSubscriptions:adSummary.subscriptions,
    adSlots:adSummary.slots,availableImageSlots:adSummary.availableImageSlots,
    availableVideoSlots:adSummary.availableVideoSlots,followers:trader.followers||0
  }});
});
app.post('/api/auth/logout',(req,res)=>{const t=getSessionTrader(req);if(t){const c=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('soko_session='));if(c){const p=c.slice(13).split('.')[0];try{const d=JSON.parse(Buffer.from(p,'base64url').toString());db.prepare('UPDATE soko_sessions SET revoked_at=? WHERE session_id=?').run(Date.now(),d.sid);}catch{}}}res.setHeader('Set-Cookie','soko_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+(process.env.NODE_ENV==='production'?'; Secure':''));return res.json({ok:true});});

// Snippe reusable custom-amount payment link helpers. SOKO does not create Snippe sessions through the API.
function isSnippeHostedUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' && (url.hostname === 'snippe.me' || url.hostname.endsWith('.snippe.me'));
  } catch { return false; }
}
function normalizeReusableSnippeLink(value) {
  const url = new URL(String(value || '').trim());
  if (!isSnippeHostedUrl(url.toString()) || !/^\/(?:p|pay)\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) {
    throw new Error('Weka reusable custom-amount link ya Snippe yenye URL /p/... au /pay/....');
  }
  url.searchParams.delete('meta');
  url.hash = '';
  return url.toString();
}
function readSokoSetting(key) {
  const row = db.prepare('SELECT setting_value FROM soko_app_settings WHERE setting_key=?').get(key);
  return row ? row.setting_value : '';
}
function getSnippeSubscriptionLinkInfo(packageId) {
  if (!Object.prototype.hasOwnProperty.call(AD_SUBSCRIPTION_PACKAGES,packageId)) return null;
  const url = readSokoSetting('SNIPPE_LINK_' + packageId + '_URL');
  const expiry = readSokoSetting('SNIPPE_LINK_' + packageId + '_EXPIRES_AT');
  if (!url) return null;
  let baseUrl;
  try { baseUrl = normalizeReusableSnippeLink(url); } catch { return null; }
  const expiryMs = expiry ? Date.parse(expiry) : NaN;
  return { baseUrl, expiresAt:Number.isFinite(expiryMs)?new Date(expiryMs).toISOString():null };
}
function buildSnippeSubscriptionPaymentUrl(baseUrl, refCode, packageId) {
  const url = new URL(baseUrl);
  const metadata = { soko_payment_ref:refCode, soko_subscription_type:packageId, source:'soko-tanzania' };
  url.searchParams.set('meta',Buffer.from(JSON.stringify(metadata),'utf8').toString('base64'));
  return url.toString();
}
function secureTextEqual(candidate, expected)function secureTextEqual(candidate, expected) {
  const a = Buffer.from(String(candidate || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Owner-only manager for the three fixed Snippe subscription links.
app.get('/admin/payment-link', (_req,res) => res.type('html').send("<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<title>SOKO Tanzania | Subscription Payment Links</title>\n<style>\n*{box-sizing:border-box}body{margin:0;background:#f3f7f5;color:#153b32;font-family:Arial,sans-serif;padding:20px}\nmain{width:min(100%,760px);margin:4vh auto;background:#fff;border:1px solid #dbe7e1;border-radius:20px;padding:28px;box-shadow:0 18px 50px #153b3214}\nh1{font-size:24px;margin:0 0 8px}p{color:#52645e;line-height:1.55;font-size:14px}\nlabel{display:block;font-weight:700;font-size:13px;margin:18px 0 7px}\ninput{width:100%;padding:13px;border:1px solid #cbd8d2;border-radius:10px;font-size:14px}\nbutton{margin-top:20px;width:100%;padding:14px;border:0;border-radius:10px;background:#0f5445;color:#fff;font-weight:700;font-size:15px;cursor:pointer}\nbutton:disabled{opacity:.6;cursor:wait}.hint{background:#f0f7f3;padding:12px;border-radius:10px}.status{margin-top:16px;font-weight:700;white-space:pre-wrap}\n.package{padding:16px;border:1px solid #dbe7e1;border-radius:14px;margin-top:14px}.package h2{font-size:16px;margin:0}\nsmall{color:#64766f}\n</style></head><body><main>\n<h1>SOKO subscription payment links</h1>\n<p>Manage the three Snippe links used by trader subscription buttons. Each link is used only for its matching package.</p>\n<p class=\"hint\">Snippe links expire after 7 days. When you receive a replacement link, paste it into the matching package below and save. The updated link takes effect immediately without editing code or redeploying. Subscription expiry remains one calendar month from the confirmed payment date.</p>\n<form id=\"link-form\">\n<label for=\"admin-password\">SOKO administrator password</label>\n<input id=\"admin-password\" type=\"password\" autocomplete=\"current-password\" required>\n<div class=\"package\"><h2>Image subscription — 1 image</h2><small>Expected amount: TZS 5,000</small>\n<label for=\"image-link\">Snippe image payment link</label><input id=\"image-link\" type=\"url\" placeholder=\"https://snippe.me/p/...\" required></div>\n<div class=\"package\"><h2>Video subscription — 1 video, exactly 1 minute</h2><small>Expected amount: TZS 30,000</small>\n<label for=\"video-link\">Snippe video payment link</label><input id=\"video-link\" type=\"url\" placeholder=\"https://snippe.me/p/...\" required></div>\n<div class=\"package\"><h2>Combo subscription — 1 image + 1 one-minute video</h2><small>Expected amount: TZS 35,000</small>\n<label for=\"combo-link\">Snippe combo payment link</label><input id=\"combo-link\" type=\"url\" placeholder=\"https://snippe.me/p/...\" required></div>\n<button id=\"load-button\" type=\"button\">Load current links</button>\n<button id=\"save-button\" type=\"submit\">Save all three payment links</button>\n</form><div id=\"status\" class=\"status\" role=\"status\" aria-live=\"polite\"></div>\n<script>\nconst form=document.getElementById('link-form'),status=document.getElementById('status'),saveButton=document.getElementById('save-button');\nconst password=()=>document.getElementById('admin-password').value;\ndocument.getElementById('load-button').addEventListener('click',async()=>{\n if(!password()){status.textContent='Enter the administrator password first.';return;}\n try{\n  const response=await fetch('/admin/api/payment-links',{headers:{'X-SOKO-ADMIN-PASSWORD':password()}});\n  const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error||'Could not load links.');\n  document.getElementById('image-link').value=data.links.IMAGE_MONTHLY.url||'';\n  document.getElementById('video-link').value=data.links.VIDEO_MONTHLY.url||'';\n  document.getElementById('combo-link').value=data.links.COMBO_MONTHLY.url||'';\n  status.textContent=Object.entries(data.links).map(([key,item])=>key+': '+(item.expiresAt?'expires '+new Date(item.expiresAt).toLocaleString():'no SOKO expiry set')).join('\\n');\n }catch(error){status.textContent=error.message;}\n});\nform.addEventListener('submit',async event=>{\n event.preventDefault();saveButton.disabled=true;saveButton.textContent='Saving...';status.textContent='';\n try{\n  const response=await fetch('/admin/api/payment-links',{method:'POST',headers:{'Content-Type':'application/json','X-SOKO-ADMIN-PASSWORD':password()},body:JSON.stringify({links:{\n   IMAGE_MONTHLY:document.getElementById('image-link').value,\n   VIDEO_MONTHLY:document.getElementById('video-link').value,\n   COMBO_MONTHLY:document.getElementById('combo-link').value\n  }})});\n  const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error||'Could not save links.');\n  status.textContent='All three Snippe links saved. SOKO will use them immediately. Their new 7-day refresh deadline is '+new Date(data.expiresAt).toLocaleString()+'.';\n  document.getElementById('admin-password').value='';\n }catch(error){status.textContent=error.message;}\n finally{saveButton.disabled=false;saveButton.textContent='Save all three payment links';}\n});\n</script></main></body></html>"));
app.get('/admin/payment-links', (_req,res) => res.redirect('/admin/payment-link'));
app.get('/admin/api/payment-links',rateLimit({windowMs:15*60*1000,max:12,keyPrefix:'payment-links-admin-read'}),(req,res)=>{
  const adminPassword=String(process.env.SOKO_PAYMENT_LINK_ADMIN_PASSWORD||'');
  if(adminPassword.length<24)return res.status(503).json({ok:false,error:'Weka SOKO_PAYMENT_LINK_ADMIN_PASSWORD (angalau herufi 24) kwenye Render.'});
  if(!secureTextEqual(req.headers['x-soko-admin-password'],adminPassword))return res.status(401).json({ok:false,error:'Nenosiri la msimamizi si sahihi.'});
  const links={};
  for(const packageId of Object.keys(AD_SUBSCRIPTION_PACKAGES)){
    const info=getSnippeSubscriptionLinkInfo(packageId);
    links[packageId]={url:info?info.baseUrl:'',expiresAt:info?info.expiresAt:null};
  }
  return res.json({ok:true,links});
});
app.post('/admin/api/payment-links',rateLimit({windowMs:15*60*1000,max:5,keyPrefix:'payment-links-admin'}),(req,res)=>{
  const adminPassword=String(process.env.SOKO_PAYMENT_LINK_ADMIN_PASSWORD||'');
  if(adminPassword.length<24)return res.status(503).json({ok:false,error:'Weka SOKO_PAYMENT_LINK_ADMIN_PASSWORD (angalau herufi 24) kwenye Render.'});
  if(!secureTextEqual(req.headers['x-soko-admin-password'],adminPassword))return res.status(401).json({ok:false,error:'Nenosiri la msimamizi si sahihi.'});
  const rawLinks=req.body&&req.body.links||{};
  const cleanLinks={};
  try {
    for(const packageId of Object.keys(AD_SUBSCRIPTION_PACKAGES)){
      cleanLinks[packageId]=normalizeReusableSnippeLink(rawLinks[packageId]);
    }
  } catch(error) {
    return res.status(400).json({ok:false,error:'Kiungo kimoja au zaidi si sahihi. '+error.message});
  }
  const expiresAt=new Date(Date.now()+7*24*60*60*1000).toISOString();
  const save=db.prepare('INSERT INTO soko_app_settings(setting_key,setting_value,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP');
  db.exec('BEGIN IMMEDIATE');
  try {
    for(const packageId of Object.keys(AD_SUBSCRIPTION_PACKAGES)){
      save.run('SNIPPE_LINK_'+packageId+'_URL',cleanLinks[packageId]);
      save.run('SNIPPE_LINK_'+packageId+'_EXPIRES_AT',expiresAt);
    }
    db.exec('COMMIT');
  } catch(error) {
    db.exec('ROLLBACK');
    console.error('Snippe subscription link update failed:',error.message);
    return res.status(500).json({ok:false,error:'Imeshindikana kuhifadhi viungo vya malipo.'});
  }
  return res.json({ok:true,expiresAt,message:'All Snippe subscription links updated.'});
});

function verifySnippeWebhook(req) {
  const secret = String(process.env.SNIPPE_WEBHOOK_SECRET || '');
  if (!secret) throw new Error('SNIPPE_WEBHOOK_SECRET_NOT_CONFIGURED');
  const timestamp = String(req.headers['x-webhook-timestamp'] || '');
  const signature = String(req.headers['x-webhook-signature'] || '');
  if (!/^\d{10}$/.test(timestamp) || !req.rawBody) throw new Error('WEBHOOK_SIGNATURE_HEADERS_MISSING');
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) throw new Error('WEBHOOK_TIMESTAMP_OUT_OF_RANGE');
  const expected = crypto.createHmac('sha256', secret).update(timestamp + '.' + req.rawBody.toString('utf8')).digest('hex');
  if (!/^[a-f0-9]{64}$/i.test(signature) ||
      !crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex'))) throw new Error('INVALID_WEBHOOK_SIGNATURE');
  return JSON.parse(req.rawBody.toString('utf8'));
}
function grantMonthlyAdvertisingAccess(traderId,payment,completedAt) {
  const packageInfo=AD_SUBSCRIPTION_PACKAGES[payment.package_id];
  if(!packageInfo)throw new Error('PAYMENT_SUBSCRIPTION_PACKAGE_NOT_FOUND');
  const parsedCompletedAt=completedAt?Date.parse(completedAt):NaN;
  const startsAt=new Date(Number.isFinite(parsedCompletedAt)?parsedCompletedAt:Date.now()).toISOString();
  const expiresAt=addOneCalendarMonth(startsAt);
  const subscriptionId='SUB-'+crypto.randomBytes(12).toString('hex').toUpperCase();
  db.prepare('INSERT INTO ad_subscriptions(subscription_id,payment_ref,trader_id,package_id,amount_tzs,starts_at,expires_at,status) VALUES(?,?,?,?,?,?,?,?)')
    .run(subscriptionId,payment.ref_code,traderId,payment.package_id,packageInfo.amountTzs,startsAt,expiresAt,'ACTIVE');
  const insertItem=db.prepare('INSERT INTO ad_subscription_items(item_id,subscription_id,trader_id,media_type,status,starts_at,expires_at) VALUES(?,?,?,?,?,?,?)');
  if(packageInfo.imageCount===1)insertItem.run('SLOT-'+crypto.randomBytes(10).toString('hex').toUpperCase(),subscriptionId,traderId,'image','AVAILABLE',startsAt,expiresAt);
  if(packageInfo.videoCount===1)insertItem.run('SLOT-'+crypto.randomBytes(10).toString('hex').toUpperCase(),subscriptionId,traderId,'video','AVAILABLE',startsAt,expiresAt);
  const summary=getTraderAdSummary(traderId);
  db.prepare('UPDATE traders SET ad_access_paid=?,ad_plan_name=?,ad_expires_at=? WHERE id=?')
    .run(summary.adAccessPaid?1:0,summary.adPlanName,expiresAt,traderId);
}
function applySnippeWebhook(event, rawBody) {function applySnippeWebhook(event, rawBody) {
  const eventId = String(event.id || crypto.createHash('sha256').update(rawBody).digest('hex'));
  const eventType = String(event.type || '');
  const data = event.data || {};
  if (!['payment.completed','payment.failed','payment.voided','payment.expired'].includes(eventType)) return { ignored:true };
  const metadata = data.metadata || {};
  const urlMetadata = metadata.url_metadata || {};
  const ownRef = String(metadata.soko_payment_ref || urlMetadata.soko_payment_ref || data.external_reference || '');
  const sessionRef = String(data.session_reference || '');
  const providerPaymentRef = String(data.reference || '');
  if (!ownRef && !sessionRef) throw new Error('PAYMENT_REFERENCE_MISSING');
  const payment = db.prepare('SELECT * FROM soko_payments WHERE ref_code=? OR provider_reference=? OR provider_payment_reference=? LIMIT 1')
    .get(ownRef || '__not_found__', sessionRef || '__not_found__', providerPaymentRef || '__not_found__');
  if (!payment) throw new Error('PAYMENT_REFERENCE_NOT_FOUND');
  if (ownRef && ownRef !== payment.ref_code) throw new Error('PAYMENT_REFERENCE_MISMATCH');

  const amount = data.amount && typeof data.amount === 'object' ? Number(data.amount.value) : Number(data.amount);
  const currency = data.amount && typeof data.amount === 'object' ? String(data.amount.currency || '') : String(data.currency || '');
  const amountMatches = Number.isSafeInteger(amount) && amount === Number(payment.amount_tzs) && currency === 'TZS';
  const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  db.exec('BEGIN IMMEDIATE');
  try {
    if (db.prepare('SELECT event_id FROM snippe_webhook_events WHERE event_id=?').get(eventId)) {
      db.exec('COMMIT');
      return { duplicate:true, refCode:payment.ref_code };
    }
    db.prepare('INSERT INTO snippe_webhook_events(event_id,event_type,payment_ref,payload_sha256) VALUES(?,?,?,?)')
      .run(eventId,eventType,payment.ref_code,payloadHash);
    const current = db.prepare('SELECT * FROM soko_payments WHERE ref_code=?').get(payment.ref_code);
    if (eventType === 'payment.completed') {
      if (!amountMatches) {
        db.prepare('INSERT INTO snippe_payment_exceptions(event_id,payment_ref,expected_amount_tzs,received_amount_tzs,received_currency) VALUES(?,?,?,?,?)')
          .run(eventId,payment.ref_code,Number(payment.amount_tzs),Number.isSafeInteger(amount)?amount:null,currency);
        db.prepare('UPDATE soko_payments SET provider_payment_reference=COALESCE(?,provider_payment_reference) WHERE ref_code=?')
          .run(providerPaymentRef || null,payment.ref_code);
        db.prepare('UPDATE snippe_webhook_events SET processed_at=CURRENT_TIMESTAMP WHERE event_id=?').run(eventId);
        db.exec('COMMIT');
        return { refCode:payment.ref_code, status:'AMOUNT_MISMATCH', expectedAmountTzs:Number(payment.amount_tzs), receivedAmountTzs:Number.isSafeInteger(amount)?amount:null, currency };
      }
      if (current.status !== 'SUCCESS') {
        db.prepare('UPDATE soko_payments SET status=?,provider_payment_reference=?,confirmed_at=CURRENT_TIMESTAMP WHERE ref_code=?')
          .run('SUCCESS',providerPaymentRef || null,payment.ref_code);
        grantMonthlyAdvertisingAccess(current.trader_id,current,data.completed_at||event.created_at||null);
      } else if (providerPaymentRef) {
        db.prepare('UPDATE soko_payments SET provider_payment_reference=COALESCE(provider_payment_reference,?) WHERE ref_code=?')
          .run(providerPaymentRef,payment.ref_code);
      }
    } else if (current.status === 'PENDING') {
      const nextStatus = eventType === 'payment.voided' ? 'CANCELLED' : 'FAILED';
      db.prepare('UPDATE soko_payments SET status=?,provider_payment_reference=COALESCE(?,provider_payment_reference) WHERE ref_code=?')
        .run(nextStatus,providerPaymentRef || null,payment.ref_code);
    }
    db.prepare('UPDATE snippe_webhook_events SET processed_at=CURRENT_TIMESTAMP WHERE event_id=?').run(eventId);
    db.exec('COMMIT');
    return { refCode:payment.ref_code, status:eventType === 'payment.completed' ? 'SUCCESS' : eventType };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
app.post('/api/payments/initiate',rateLimit({windowMs:5*60*1000,max:8,keyPrefix:'pay'}),(req,res)=>{
  let refCode='';
  try {
    const trader=getSessionTrader(req);
    if(!trader)return res.status(401).json({ok:false,error:'Ingia kwanza kabla ya kujiunga.'});
    if(!String(process.env.SNIPPE_WEBHOOK_SECRET||'').trim())return res.status(503).json({ok:false,error:'Uthibitisho wa malipo haujasanidiwa. Weka SNIPPE_WEBHOOK_SECRET kwenye Render.'});
    const packageId=String(req.body.packageId||'');
    const packageInfo=AD_SUBSCRIPTION_PACKAGES[packageId];
    if(!packageInfo)return res.status(400).json({ok:false,error:'Chagua kifurushi kimoja kati ya Picha, Video ya dakika 1, au Combo.'});
    const linkInfo=getSnippeSubscriptionLinkInfo(packageId);
    if(!linkInfo)return res.status(503).json({ok:false,error:'Kiungo cha Snippe cha kifurushi hiki hakijawekwa. Msimamizi atumie /admin/payment-link.'});
    if(!linkInfo.expiresAt||Date.parse(linkInfo.expiresAt)<=Date.now())return res.status(410).json({ok:false,error:'Kiungo cha Snippe cha kifurushi hiki kimeisha muda. Msimamizi anahitaji kukibadilisha kwenye /admin/payment-link.'});

    refCode='SOKO-'+crypto.randomBytes(10).toString('hex').toUpperCase();
    const idempotencyKey='soko_'+crypto.randomBytes(10).toString('hex');
    const paymentLinkUrl=buildSnippeSubscriptionPaymentUrl(linkInfo.baseUrl,refCode,packageId);
    db.prepare('INSERT INTO soko_payments(ref_code,trader_id,image_count,video_count,video_minutes,amount_tzs,payment_phone,provider,status,payment_link_url,payment_session_expires_at,idempotency_key,package_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(refCode,trader.id,packageInfo.imageCount,packageInfo.videoCount,packageInfo.videoMinutes,packageInfo.amountTzs,'','snippe','PENDING',paymentLinkUrl,linkInfo.expiresAt,idempotencyKey,packageId);
    return res.status(201).json({
      ok:true,refCode,packageId,packageName:packageInfo.name,
      amountTzs:packageInfo.amountTzs,currency:'TZS',status:'PENDING',
      provider:'Snippe',paymentLinkUrl,linkExpiresAt:linkInfo.expiresAt,
      message:'Fungua kiungo cha kifurushi hiki na ukamilishe malipo. Muda wa usajili utaanza pale Snippe itakapothibitisha malipo.'
    });
  } catch(error) {
    if(refCode)db.prepare('UPDATE soko_payments SET status=? WHERE ref_code=? AND status=?').run('FAILED',refCode,'PENDING');
    console.error('Snippe subscription payment error:',error.message);
    return res.status(500).json({ok:false,error:'Imeshindikana kuandaa malipo. Jaribu tena.'});
  }
});
app.post('/webhooks/snippe'app.post('/webhooks/snippe',(req,res)=>{
  try{
    const event=verifySnippeWebhook(req);
    const result=applySnippeWebhook(event,req.rawBody.toString('utf8'));
    return res.status(200).json({ok:true,...result});
  }catch(error){
    const status=error.message==='SNIPPE_WEBHOOK_SECRET_NOT_CONFIGURED'?503:400;
    console.error('Snippe webhook rejected:',error.message);
    return res.status(status).json({ok:false,error:'Webhook ya Snippe haikukubaliwa.'});
  }
});

app.get('/api/payments/:refCode',(req,res)=>{
  const trader=getSessionTrader(req);
  if(!trader)return res.status(401).json({ok:false,error:'Ingia kwanza.'});
  const payment=db.prepare('SELECT ref_code,amount_tzs,currency,status,provider,payment_link_url,checkout_url,payment_session_expires_at,created_at,confirmed_at FROM soko_payments WHERE ref_code=? AND trader_id=?').get(String(req.params.refCode),trader.id);
  if(!payment)return res.status(404).json({ok:false,error:'Malipo hayajapatikana.'});
  const exception=db.prepare('SELECT expected_amount_tzs,received_amount_tzs,received_currency,created_at FROM snippe_payment_exceptions WHERE payment_ref=? ORDER BY created_at DESC LIMIT 1').get(payment.ref_code);
  const subscription=db.prepare('SELECT subscription_id,package_id,starts_at,expires_at,status FROM ad_subscriptions WHERE payment_ref=?').get(payment.ref_code);
  return res.json({ok:true,payment:{
    ...payment,status:exception?'AMOUNT_MISMATCH':payment.status,
    paymentLinkUrl:payment.payment_link_url,checkoutUrl:payment.checkout_url,
    amountMismatch:exception||null,
    subscription:subscription?{id:subscription.subscription_id,packageId:subscription.package_id,startsAt:subscription.starts_at,expiresAt:subscription.expires_at,status:subscription.status}:null
  }});
});

function validatePostMedia(mediaUrl,mediaType) {
  const value=String(mediaUrl||'').trim();
  if(!value)return '';
  if(/^https:\/\//i.test(value))return value;
  const match=value.match(/^data:(image\/(?:jpeg|png|webp|gif)|video\/(?:mp4|webm|quicktime));base64,([A-Za-z0-9+/=]+)$/i);
  if(!match)throw new Error('Faili la picha/video halina aina inayokubalika. Tumia JPG, PNG, WebP, MP4 au WebM.');
  const mime=match[1].toLowerCase();
  if(mediaType==='image'&&!mime.startsWith('image/'))throw new Error('Chagua faili la picha kwa usajili wa picha.');
  if(mediaType==='video'&&!mime.startsWith('video/'))throw new Error('Chagua faili la video kwa usajili wa video.');
  const byteLength=Buffer.from(match[2],'base64').length;
  const limit=mediaType==='image'?8*1024*1024:10*1024*1024;
  if(byteLength>limit)throw new Error('Faili limezidi ukubwa unaoruhusiwa ('+(mediaType==='image'?'8MB kwa picha':'10MB kwa video')+').');
  return value;
}
app.get('/api/posts/public',(req,res)=>{
  expireAdSubscriptions();
  const now=new Date().toISOString();
  const rows=db.prepare(`
    SELECT p.id,p.business_id,p.product_title,p.category,p.price_tzs,p.caption,p.unit,p.media_type,
           p.image_url,p.video_url,p.likes,p.impressions,p.created_at,p.expires_at,
           t.name AS trader_name,t.handle AS trader_handle,t.country AS trader_country,
           t.city AS trader_city,t.industry AS trader_industry,t.logo_url AS trader_logo,
           t.whatsapp AS trader_whatsapp
    FROM posts p
    INNER JOIN ad_subscription_items i ON i.item_id=p.subscription_item_id
    INNER JOIN traders t ON t.id=p.business_id
    WHERE p.expires_at>? AND i.expires_at>? AND i.status='ASSIGNED'
    ORDER BY p.created_at DESC LIMIT 500
  `).all(now,now);
  return res.json({ok:true,posts:rows.map(row=>({
    id:row.id,businessId:row.business_id,productTitle:row.product_title,
    category:row.category,priceTzs:row.price_tzs,caption:row.caption,unit:row.unit,
    mediaType:row.media_type,imageUrl:row.image_url||'',videoUrl:row.video_url||'',
    likes:row.likes||0,impressions:row.impressions||0,createdAt:row.created_at,
    expiresAt:row.expires_at,sponsored:true,liked:false,comments:[],
    business:{id:row.business_id,name:row.trader_name,handle:row.trader_handle,
      country:row.trader_country,city:row.trader_city,industry:row.trader_industry,
      logoUrl:row.trader_logo||'',whatsapp:row.trader_whatsapp||''}
  }))});
});
app.post('/api/posts',rateLimit({windowMs:5*60*1000,max:12,keyPrefix:'trader-post'}),(req,res)=>{
  const trader=getSessionTrader(req);
  if(!trader)return res.status(401).json({ok:false,error:'Ingia kwanza kabla ya kuchapisha tangazo.'});
  const body=req.body||{};
  const productTitle=String(body.productTitle||'').trim().slice(0,120);
  const caption=String(body.caption||'').trim().slice(0,2000);
  const category=String(body.category||'');
  const priceTzs=Number(body.priceTzs);
  const mediaType=String(body.mediaType||'image');
  if(!productTitle||!caption||!Number.isSafeInteger(priceTzs)||priceTzs<500||priceTzs>1000000000)
    return res.status(400).json({ok:false,error:'Jaza jina, maelezo na bei sahihi ya bidhaa.'});
  if(!['image','video'].includes(mediaType))return res.status(400).json({ok:false,error:'Aina ya tangazo si sahihi.'});
  if(!VALID_INDUSTRIES.has(category))return res.status(400).json({ok:false,error:'Chagua sekta sahihi ya biashara.'});
  let mediaUrl;
  try { mediaUrl=validatePostMedia(body.mediaUrl,mediaType); }
  catch(error){return res.status(400).json({ok:false,error:error.message});}
  if(!mediaUrl)return res.status(400).json({ok:false,error:'Pakia au weka link ya picha/video.'});

  expireAdSubscriptions();
  const now=new Date().toISOString();
  const item=db.prepare("SELECT * FROM ad_subscription_items WHERE trader_id=? AND media_type=? AND status='AVAILABLE' AND expires_at>? ORDER BY expires_at ASC,created_at ASC LIMIT 1")
    .get(trader.id,mediaType,now);
  if(!item)return res.status(402).json({ok:false,error:mediaType==='image'?'Huna usajili wa picha uliobaki. Lipia Picha 1 au Combo.':'Huna usajili wa video uliobaki. Lipia Video ya dakika 1 au Combo.'});

  const postId='POST-'+crypto.randomBytes(10).toString('hex').toUpperCase();
  const fallbackPoster=String(body.posterUrl||'').trim();
  const imageUrl=mediaType==='image'?mediaUrl:(/^https:\/\//i.test(fallbackPoster)?fallbackPoster:'');
  const videoUrl=mediaType==='video'?mediaUrl:'';
  db.exec('BEGIN IMMEDIATE');
  try {
    const available=db.prepare("SELECT item_id FROM ad_subscription_items WHERE item_id=? AND trader_id=? AND status='AVAILABLE' AND expires_at>?").get(item.item_id,trader.id,now);
    if(!available){db.exec('ROLLBACK');return res.status(409).json({ok:false,error:'Nafasi hii ya usajili imeshatumika. Jaribu tena.'});}
    db.prepare('INSERT INTO posts(id,business_id,product_title,category,price_tzs,caption,unit,media_type,image_url,video_url,sponsored,likes,impressions,subscription_item_id,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(postId,trader.id,productTitle,category,priceTzs,caption,String(body.unit||'Kipande 1 / Huduma').slice(0,60),mediaType,imageUrl,videoUrl,1,0,0,item.item_id,item.expires_at);
    db.prepare("UPDATE ad_subscription_items SET status='ASSIGNED',post_id=? WHERE item_id=?").run(postId,item.item_id);
    db.exec('COMMIT');
  } catch(error) {
    db.exec('ROLLBACK');
    console.error('Trader post creation failed:',error.message);
    return res.status(500).json({ok:false,error:'Imeshindikana kuchapisha tangazo.'});
  }
  return res.status(201).json({ok:true,post:{
    id:postId,businessId:trader.id,productTitle,category,priceTzs,caption,
    unit:String(body.unit||'Kipande 1 / Huduma'),mediaType,imageUrl,videoUrl,
    sponsored:true,likes:0,liked:false,impressions:0,comments:[],
    createdAt:new Date().toISOString(),expiresAt:item.expires_at,
    subscriptionItemId:item.item_id
  }});
});
app.get('/api/advertising/subscriptions',(req,res)=>{
  const trader=getSessionTrader(req);
  if(!trader)return res.status(401).json({ok:false,error:'Ingia kwanza.'});
  return res.json({ok:true,...getTraderAdSummary(trader.id)});
});

app.get('/health', (_req, res) => res.json({ ok: true, service: 'soko-tanzania', paymentProvider: 'snippe-reusable-custom-amount-link' }));

app.get('/', (req, res) => {
  const indexPath = path.join(__dirname, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  res.status(404).send(`
    <h2>Faili la index.html halijapatikana ndani ya: ${__dirname}</h2>
    <p>Tafadhali hakikisha umehifadhi faili la website kwa jina la <b>index.html</b> ndani ya folda hili la <b>SOKO</b> kisha u-refresh ukurasa huu.</p>
  `);
});

app.use((req, res) => {
  const indexPath = path.join(__dirname, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  res.status(404).send('index.html not found in ' + __dirname);
});

app.listen(PORT, () => {
  console.log(`SOKO Tanzania Hardened Server & Dual-OTP Engine zinafanya kazi kwenye http://localhost:${PORT}`);
});
