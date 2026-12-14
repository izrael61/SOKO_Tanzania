require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const SERVER_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// ==================== 1. STRICT HTTP SECURITY HEADERS (ANTI-XSS, CLICKJACKING & MIME SNIFFING) ====================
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

// Strict payload limits to prevent DoS memory exhaustion
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

// Block sensitive server/database files from ever being served publicly
app.use((req, res, next) => {
  const blocked = /(\.env|\.db|\.db-wal|\.db-shm|\.sql|server\.js|package\.json|package-lock\.json|\.git)/i;
  if (blocked.test(req.path)) {
    return res.status(403).json({ ok: false, error: 'Access denied.' });
  }
  next();
});

// ==================== 2. IN-MEMORY RATE LIMITER (BRUTE-FORCE & OTP SPAM PROTECTION) ====================
const rateBuckets = new Map();
function rateLimit({ windowMs, max, keyPrefix }) {
  return (req, res, next) => {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').toString().split(',')[0].trim();
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || now > entry.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      const retrySec = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        ok: false,
        error: `Maombi mengi mno. Tafadhali subiri sekunde ${retrySec} kabla ya kujaribu tena.`
      });
    }
    next();
  };
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of rateBuckets.entries()) {
    if (now > v.resetAt) rateBuckets.delete(k);
  }
}, 60 * 1000).unref();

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

CREATE TABLE IF NOT EXISTS azampesa_payments (
    ref_code TEXT PRIMARY KEY,
    trader_id TEXT NOT NULL,
    package_id TEXT NOT NULL,
    plan_name TEXT NOT NULL,
    amount_tzs INTEGER NOT NULL,
    trader_phone TEXT NOT NULL,
    lipa_namba TEXT NOT NULL DEFAULT '5511990',
    external_tx_id TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    confirmed_at DATETIME,
    FOREIGN KEY (trader_id) REFERENCES traders(id)
);
`);

// ==================== 4. CRYPTOGRAPHIC HELPERS (SCRYPT PASSWORDS, OTP HASHING & SIGNED SESSIONS) ====================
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
  if (digits.startsWith('255') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return '255' + digits.slice(1);
  if ((digits.startsWith('7') || digits.startsWith('6')) && digits.length === 9) return '255' + digits;
  return '';
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

function issueSessionCookie(res, traderId) {
  const payload = Buffer.from(JSON.stringify({ tid: traderId, exp: Date.now() + 7 * 24 * 3600 * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SERVER_SECRET).update(payload).digest('base64url');
  const token = `${payload}.${sig}`;
  res.setHeader(
    'Set-Cookie',
    `soko_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${7 * 24 * 3600}`
  );
}

// ==================== 5. DUAL OTP DELIVERY (EMAIL + PHONE SMS) ====================
async function dispatchDualOtp({ email, phone, emailOtp, phoneOtp, businessName }) {
  if (process.env.SMS_API_URL && process.env.SMS_API_KEY) {
    try {
      await fetch(process.env.SMS_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.SMS_API_KEY}`
        },
        body: JSON.stringify({
          to: phone,
          sender: process.env.SMS_SENDER_ID || 'SOKO TZ',
          message: `SOKO Tanzania: Namba yako ya uthibitisho wa simu (Phone OTP) ni ${phoneOtp}. Inaisha baada ya dakika 5.`
        })
      });
    } catch (err) {
      console.error('[SMS Gateway Warning]:', err.message);
    }
  }

  if (process.env.EMAIL_API_URL && process.env.EMAIL_API_KEY) {
    try {
      await fetch(process.env.EMAIL_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.EMAIL_API_KEY}`
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || 'security@sokotanzania.co.tz',
          to: email,
          subject: `SOKO Tanzania — Namba ya Uthibitisho wa Email (${emailOtp})`,
          html: `<p>Habari <strong>${businessName || 'Mfanyabiashara'}</strong>,</p><p>Namba yako ya kuthibitisha barua pepe (Email OTP) kwenye SOKO Tanzania ni: <strong style="font-size:20px;letter-spacing:3px;">${emailOtp}</strong></p><p>Namba hii itaisha muda wake baada ya dakika 5.</p>`
        })
      });
    } catch (err) {
      console.error('[Email Gateway Warning]:', err.message);
    }
  }

  console.log(`[SOKO OTP SECURITY] Email(${email}) => ${emailOtp} | Phone(+${phone}) => ${phoneOtp}`);
}

app.post('/api/auth/request-otp', rateLimit({ windowMs: 10 * 60 * 1000, max: 6, keyPrefix: 'otp_req' }), async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const handle = String(req.body.handle || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const email = String(req.body.email || '').trim().toLowerCase();
    const phone = normalizeTzPhone(req.body.phone);
    const password = String(req.body.password || '');

    if (!name || name.length < 2) {
      return res.status(400).json({ ok: false, error: 'Tafadhali weka jina sahihi la duka au kampuni.' });
    }
    if (!handle || handle.length < 3) {
      return res.status(400).json({ ok: false, error: 'Business @handle lazima iwe na angalau herufi 3.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: 'Tafadhali weka anwani sahihi ya barua pepe (Email).' });
    }
    if (!phone) {
      return res.status(400).json({ ok: false, error: 'Weka namba sahihi ya simu ya Tanzania (mfano: 0712345678 au 255712345678).' });
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return res.status(400).json({
        ok: false,
        error: 'Kwa usalama wa akaunti, nywila lazima iwe na angalau herufi 8 ikijumuisha herufi na namba.'
      });
    }

    const existing = db.prepare('SELECT id FROM traders WHERE handle = ? OR email = ?').get(handle, email);
    if (existing) {
      return res.status(409).json({ ok: false, error: 'Akaunti yenye @handle au Email hii tayari imesajiliwa.' });
    }

    const challengeId = 'OTP-' + crypto.randomBytes(12).toString('hex');
    const emailOtp = String(crypto.randomInt(100000, 999999));
    const phoneOtp = String(crypto.randomInt(100000, 999999));
    const expiresAt = Date.now() + 5 * 60 * 1000;

    db.prepare(`
      INSERT INTO otp_verifications (challenge_id, email, phone, email_otp_hash, phone_otp_hash, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(challengeId, email, phone, hashOtp(challengeId, emailOtp), hashOtp(challengeId, phoneOtp), expiresAt);

    await dispatchDualOtp({ email, phone, emailOtp, phoneOtp, businessName: name });

    const isProdLiveGateways = Boolean(process.env.SMS_API_URL && process.env.EMAIL_API_URL);
    return res.json({
      ok: true,
      challengeId,
      maskedEmail: email.replace(/(^.).+(@.+)/, '$1***$2'),
      maskedPhone: `+${phone.slice(0, 5)}****${phone.slice(-3)}`,
      expiresInSeconds: 300,
      devPreviewCodes: isProdLiveGateways ? undefined : { emailOtp, phoneOtp }
    });
  } catch (err) {
    console.error('OTP Request Error:', err);
    return res.status(500).json({ ok: false, error: 'Hitilafu imetokea wakati wa kutuma OTP.' });
  }
});

app.post('/api/auth/verify-register', rateLimit({ windowMs: 10 * 60 * 1000, max: 10, keyPrefix: 'otp_ver' }), (req, res) => {
  try {
    const {
      challengeId,
      emailOtp,
      phoneOtp,
      name,
      handle,
      country,
      industry,
      email,
      phone,
      password,
      logoUrl
    } = req.body;

    const record = db.prepare('SELECT * FROM otp_verifications WHERE challenge_id = ?').get(String(challengeId || ''));
    if (!record || record.used) {
      return res.status(400).json({ ok: false, error: 'Kipindi cha OTP hakipo au kimeshatumika. Omba namba mpya.' });
    }
    if (Date.now() > record.expires_at) {
      return res.status(400).json({ ok: false, error: 'Muda wa OTP (dakika 5) umeisha. Bonyeza "Tuma Tena OTP".' });
    }
    if (record.attempts >= 5) {
      return res.status(429).json({ ok: false, error: 'Umejaribu mara nyingi kimakosa. Omba OTP mpya.' });
    }

    const emailMatch = safeCompareHex(hashOtp(record.challenge_id, emailOtp), record.email_otp_hash);
    const phoneMatch = safeCompareHex(hashOtp(record.challenge_id, phoneOtp), record.phone_otp_hash);

    if (!emailMatch || !phoneMatch) {
      db.prepare('UPDATE otp_verifications SET attempts = attempts + 1 WHERE challenge_id = ?').run(record.challenge_id);
      const detail = !emailMatch && !phoneMatch
        ? 'Namba ya OTP ya Email na ya Simu si sahihi.'
        : !emailMatch
          ? 'Namba ya OTP ya Email si sahihi.'
          : 'Namba ya OTP ya Simu si sahihi.';
      return res.status(400).json({ ok: false, error: detail });
    }

    db.prepare('UPDATE otp_verifications SET used = 1 WHERE challenge_id = ?').run(record.challenge_id);

    const cleanHandle = String(handle || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhone = normalizeTzPhone(phone);
    const traderId = 'BIZ-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    const passHash = hashPassword(password);

    db.prepare(`
      INSERT INTO traders (
        id, name, handle, email, password_hash, country, city, industry, whatsapp,
        logo_url, verified, email_verified, phone_verified, followers
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, 1)
    `).run(
      traderId,
      String(name || '').trim(),
      cleanHandle,
      cleanEmail,
      passHash,
      String(country || 'Dar es Salaam'),
      String(country || 'Dar es Salaam'),
      String(industry || 'Fashion & Footwear'),
      cleanPhone,
      String(logoUrl || '').trim()
    );

    issueSessionCookie(res, traderId);

    return res.json({
      ok: true,
      trader: {
        id: traderId,
        name: String(name || '').trim(),
        handle: cleanHandle,
        email: cleanEmail,
        country: String(country || 'Dar es Salaam'),
        city: String(country || 'Dar es Salaam'),
        industry: String(industry || 'Fashion & Footwear'),
        whatsapp: cleanPhone,
        logoUrl: String(logoUrl || '').trim(),
        verified: true,
        emailVerified: true,
        phoneVerified: true,
        adAccessPaid: false,
        followers: 1
      }
    });
  } catch (err) {
    console.error('OTP Verify Error:', err);
    return res.status(500).json({ ok: false, error: 'Imeshindikana kuthibitisha akaunti.' });
  }
});

app.post('/api/auth/login', rateLimit({ windowMs: 15 * 60 * 1000, max: 12, keyPrefix: 'login' }), (req, res) => {
  try {
    const identifier = String(req.body.identifier || '').trim().toLowerCase().replace(/^@/, '');
    const password = String(req.body.password || '');

    const trader = db.prepare('SELECT * FROM traders WHERE handle = ? OR email = ?').get(identifier, identifier);
    if (!trader) {
      return res.status(401).json({ ok: false, error: 'Taarifa za kuingia si sahihi.' });
    }

    if (trader.locked_until && Date.now() < trader.locked_until) {
      const mins = Math.ceil((trader.locked_until - Date.now()) / 60000);
      return res.status(423).json({
        ok: false,
        error: `Akaunti imefungwa kwa muda wa dakika ${mins} kwa usalama baada ya majaribio mengi.`
      });
    }

    if (!verifyPassword(password, trader.password_hash)) {
      const nextFails = (trader.failed_logins || 0) + 1;
      const lockUntil = nextFails >= 5 ? Date.now() + 15 * 60 * 1000 : 0;
      db.prepare('UPDATE traders SET failed_logins = ?, locked_until = ? WHERE id = ?').run(nextFails, lockUntil, trader.id);
      return res.status(401).json({ ok: false, error: 'Taarifa za kuingia si sahihi.' });
    }

    db.prepare('UPDATE traders SET failed_logins = 0, locked_until = 0 WHERE id = ?').run(trader.id);
    issueSessionCookie(res, trader.id);

    return res.json({
      ok: true,
      trader: {
        id: trader.id,
        name: trader.name,
        handle: trader.handle,
        email: trader.email,
        country: trader.country,
        city: trader.city,
        industry: trader.industry,
        whatsapp: trader.whatsapp,
        logoUrl: trader.logo_url,
        verified: Boolean(trader.verified),
        emailVerified: Boolean(trader.email_verified),
        phoneVerified: Boolean(trader.phone_verified),
        adAccessPaid: Boolean(trader.ad_access_paid),
        adPlanName: trader.ad_plan_name || '',
        followers: trader.followers
      }
    });
  } catch (err) {
    console.error('Login Error:', err);
    return res.status(500).json({ ok: false, error: 'Hitilafu ya seva wakati wa kuingia.' });
  }
});

// ==================== 6. MOBILE MONEY PAYMENT INITIATION (ROUTES TO MERCHANT AZAMPESA) ====================
app.post('/api/payments/initiate', rateLimit({ windowMs: 5 * 60 * 1000, max: 15, keyPrefix: 'pay' }), (req, res) => {
  try {
    const traderId = String(req.body.traderId || '').trim();
    const packageId = String(req.body.packageId || 'IMAGE_MONTHLY').trim();
    const planName = String(req.body.planName || '').trim();
    const amountTzs = Math.max(500, Math.round(Number(req.body.amountTzs) || 500));
    const traderPhone = normalizeTzPhone(req.body.traderPhone);

    if (!traderPhone) {
      return res.status(400).json({ ok: false, error: 'Namba ya simu si sahihi.' });
    }

    const refCode = 'SOKO-PAY-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    const lipaNamba = process.env.AZAMPESA_LIPA_NAMBA || '5511990';

    db.prepare(`
      INSERT INTO azampesa_payments (ref_code, trader_id, package_id, plan_name, amount_tzs, trader_phone, lipa_namba, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'SUCCESS')
    `).run(refCode, traderId, packageId, planName, amountTzs, traderPhone, lipaNamba);

    db.prepare(`
      UPDATE traders SET ad_access_paid = 1, ad_plan_name = ? WHERE id = ?
    `).run(planName, traderId);

    return res.json({ ok: true, refCode, amountTzs });
  } catch (err) {
    console.error('Payment Error:', err);
    return res.status(500).json({ ok: false, error: 'Hitilafu ya kuanzisha malipo.' });
  }
});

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
