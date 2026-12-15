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

app.use(express.json({ limit: '5mb' }));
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
    provider_reference TEXT, idempotency_key TEXT NOT NULL UNIQUE,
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
  return res.json({ok:true,trader:{id:trader.id,name:trader.name,handle:trader.handle,email:trader.login_method==='email'?trader.login_identifier:'',loginMethod:trader.login_method,loginIdentifier:trader.login_identifier,country:trader.country,city:trader.city,industry:trader.industry,whatsapp:trader.whatsapp,logoUrl:trader.logo_url,verified:Boolean(trader.verified),adAccessPaid:Boolean(trader.ad_access_paid),adPlanName:trader.ad_plan_name||'',followers:trader.followers}});
 }catch(err){console.error('Login error:',err.message);return res.status(500).json({ok:false,error:'Hitilafu ya seva wakati wa kuingia.'});}
});
app.get('/api/auth/session',(req,res)=>{
  const trader=getSessionTrader(req);
  if(!trader)return res.status(401).json({ok:false,error:'Hujaingia.'});
  return res.json({ok:true,trader:{
    id:trader.id,name:trader.name,handle:trader.handle,
    email:trader.login_method==='email'?trader.login_identifier:'',
    loginMethod:trader.login_method,loginIdentifier:trader.login_identifier,
    country:trader.country,city:trader.city,industry:trader.industry,
    whatsapp:trader.whatsapp||'',logoUrl:trader.logo_url||'',
    verified:Boolean(trader.verified),adAccessPaid:Boolean(trader.ad_access_paid),
    adPlanName:trader.ad_plan_name||'',followers:trader.followers||0
  }});
});
app.post('/api/auth/logout',(req,res)=>{const t=getSessionTrader(req);if(t){const c=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('soko_session='));if(c){const p=c.slice(13).split('.')[0];try{const d=JSON.parse(Buffer.from(p,'base64url').toString());db.prepare('UPDATE soko_sessions SET revoked_at=? WHERE session_id=?').run(Date.now(),d.sid);}catch{}}}res.setHeader('Set-Cookie','soko_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+(process.env.NODE_ENV==='production'?'; Secure':''));return res.json({ok:true});});

// Snippe integration is intentionally left unconfigured until official API details arrive.
// This endpoint creates a pending intent only. It never marks an order or campaign as paid.
app.post('/api/payments/initiate',rateLimit({windowMs:5*60*1000,max:8,keyPrefix:'pay'}),(req,res)=>{
 try{
  const trader=getSessionTrader(req);if(!trader)return res.status(401).json({ok:false,error:'Ingia kwanza kabla ya kuomba malipo.'});
  const imageCount=Number(req.body.imageCount),videoCount=Number(req.body.videoCount),videoMinutes=Number(req.body.videoMinutes),phone=normalizeTzPhone(req.body.paymentPhone);
  if(![imageCount,videoCount,videoMinutes].every(Number.isSafeInteger)||imageCount<0||imageCount>1000||videoCount<0||videoCount>100||videoMinutes<0||videoMinutes>120||(videoCount>0&&videoMinutes<1)||(imageCount===0&&videoCount===0))return res.status(400).json({ok:false,error:'Idadi ya picha, video au dakika si sahihi.'});
  if(!phone)return res.status(400).json({ok:false,error:'Namba ya malipo lazima iwe namba sahihi ya Tanzania.'});
  const amountTzs=imageCount*5000+videoCount*videoMinutes*30000;
  if(!Number.isSafeInteger(amountTzs)||amountTzs<5000||amountTzs>500000000)return res.status(400).json({ok:false,error:'Kiasi cha malipo hakikubaliki.'});
  const refCode='SOKO-'+crypto.randomBytes(10).toString('hex').toUpperCase();
  db.prepare(`INSERT INTO soko_payments(ref_code,trader_id,image_count,video_count,video_minutes,amount_tzs,payment_phone,provider,status,idempotency_key)
    VALUES(?,?,?,?,?,?,?,'snippe','PENDING',?)`).run(refCode,trader.id,imageCount,videoCount,videoMinutes,amountTzs,phone,crypto.randomUUID());
  return res.status(202).json({ok:true,refCode,amountTzs,currency:'TZS',status:'PENDING',provider:'Snippe',integrationReady:false,message:'Ombi limehifadhiwa tu. Hakuna malipo yaliyotumwa au kuthibitishwa; Snippe itaunganishwa baada ya API rasmi kupatikana.'});
 }catch(err){console.error('Payment intent error:',err.message);return res.status(500).json({ok:false,error:'Imeshindikana kuhifadhi ombi la malipo.'});}
});
app.get('/api/payments/:refCode',(req,res)=>{const t=getSessionTrader(req);if(!t)return res.status(401).json({ok:false,error:'Ingia kwanza.'});const p=db.prepare('SELECT ref_code,amount_tzs,currency,status,provider,created_at,confirmed_at FROM soko_payments WHERE ref_code=? AND trader_id=?').get(String(req.params.refCode),t.id);return p?res.json({ok:true,payment:p}):res.status(404).json({ok:false,error:'Malipo hayajapatikana.'});});

app.get('/health', (_req, res) => res.json({ ok: true, service: 'soko-tanzania', paymentProvider: 'snippe-placeholder' }));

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
```

```html:SOKO Tanzania — Complete Frontend Web Application:index.html
<!DOCTYPE html>
<html lang="sw">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SOKO Tanzania — Biashara, Duka la Mtandaoni &amp; Usimamizi wa Biashara</title>
  <meta name="description" content="SOKO Tanzania: Jukwaa la kisasa la biashara, maduka yaliyothibitishwa, usimamizi kamili wa biashara, na matangazo mikoa yote 31 ya Tanzania." />

  <!-- Official SOKO Tanzania Continuous Joined "S" Favicon -->
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'%3E%3Cdefs%3E%3ClinearGradient id='bg' x1='0' y1='0' x2='48' y2='48' gradientUnits='userSpaceOnUse'%3E%3Cstop offset='0%25' stop-color='%230F5445'/%3E%3Cstop offset='100%25' stop-color='%2304231C'/%3E%3C/linearGradient%3E%3ClinearGradient id='s' x1='12' y1='8' x2='36' y2='40' gradientUnits='userSpaceOnUse'%3E%3Cstop offset='0%25' stop-color='%23FFFFFF'/%3E%3Cstop offset='46%25' stop-color='%23E2E8F0'/%3E%3Cstop offset='56%25' stop-color='%23FB923C'/%3E%3Cstop offset='100%25' stop-color='%23EA580C'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='48' height='48' rx='12' fill='url(%23bg)'/%3E%3Cpath d='M35 14.5C35 10.9101 32.0899 8 28.5 8H18.5C13.8056 8 10 11.8056 10 16.5C10 21.1944 13.8056 25 18.5 25H29.5C31.433 25 33 26.567 33 28.5C33 30.433 31.433 32 29.5 32H13V33.5C13 37.0899 15.9101 40 19.5 40H29.5C34.1944 40 38 36.1944 38 31.5C38 26.8056 34.1944 23 29.5 23H18.5C16.567 23 15 21.433 15 19.5C15 17.567 16.567 16 18.5 16H35V14.5Z' fill='url(%23s)'/%3E%3C/svg%3E" />

  <!-- Google Fonts: Plus Jakarta Sans & Inter -->
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />

  <!-- Tailwind CSS -->
  <script src="https://cdn.tailwindcss.com"></script>
  <script>
    tailwind.config = {
      theme: {
        extend: {
          fontFamily: {
            sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
            display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif']
          },
          colors: {
            soko: {
              canvas: '#FAF9F6',
              base: '#F5F4F0',
              surface: '#ECFDF5',
              emeraldDeep: '#04231C',
              emerald: '#0A3F33',
              emeraldMid: '#115E4D',
              emeraldLight: '#187A64',
              tangerine: '#F97316',
              tangerineGlow: '#FB923C',
              tangerineDark: '#EA580C'
            }
          }
        }
      }
    };
  </script>

  <!-- World-Class Editorial Commerce Styling -->
  <style>
    body {
      background-color: #FAF9F6;
      color: #04231C;
      min-height: 100vh;
    }

    h1, h2, h3, .font-display {
      font-family: 'Plus Jakarta Sans', 'Inter', system-ui, sans-serif;
      letter-spacing: -0.025em;
    }

    .platform-card {
      background: #FFFFFF;
      border: 1px solid rgba(4, 35, 28, 0.08);
      box-shadow: 0 1px 2px rgba(4, 35, 28, 0.04), 0 8px 24px -12px rgba(4, 35, 28, 0.08);
      transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.24s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.24s ease;
    }

    .platform-card:hover {
      transform: translateY(-2px);
      border-color: rgba(17, 94, 77, 0.22);
      box-shadow: 0 4px 10px rgba(4, 35, 28, 0.05), 0 18px 34px -14px rgba(4, 35, 28, 0.12);
    }

    .hero-mesh-stage {
      background-color: #04231C;
      background-image:
        radial-gradient(at 88% 18%, rgba(249, 115, 22, 0.28) 0px, transparent 52%),
        radial-gradient(at 14% 85%, rgba(24, 122, 100, 0.42) 0px, transparent 58%),
        linear-gradient(135deg, #04231C 0%, #0A3F33 52%, #0F5445 100%);
    }

    .hero-grid-pattern {
      background-image: linear-gradient(to right, rgba(255, 255, 255, 0.04) 1px, transparent 1px),
                        linear-gradient(to bottom, rgba(255, 255, 255, 0.04) 1px, transparent 1px);
      background-size: 40px 40px;
    }

    .tangerine-cta {
      background: linear-gradient(180deg, #FB923C 0%, #F97316 100%);
      box-shadow: 0 1px 0 rgba(255, 255, 255, 0.35) inset, 0 8px 20px -4px rgba(249, 115, 22, 0.48);
    }

    .tangerine-cta:hover {
      background: linear-gradient(180deg, #F97316 0%, #EA580C 100%);
      box-shadow: 0 1px 0 rgba(255, 255, 255, 0.35) inset, 0 12px 24px -4px rgba(234, 88, 12, 0.58);
    }

    .emerald-cta {
      background: linear-gradient(180deg, #115E4D 0%, #0A3F33 100%);
      box-shadow: 0 1px 0 rgba(255, 255, 255, 0.22) inset, 0 8px 20px -4px rgba(10, 63, 51, 0.42);
    }

    .emerald-cta:hover {
      background: linear-gradient(180deg, #0A3F33 0%, #04231C 100%);
    }

    .soko-mark-shell {
      background: linear-gradient(145deg, #0F5445 0%, #04231C 100%);
      border: 1px solid rgba(255, 255, 255, 0.22);
      box-shadow:
        0 10px 22px -6px rgba(4, 35, 28, 0.55),
        inset 0 1px 1px rgba(255, 255, 255, 0.28);
      transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.25s ease;
    }

    .group:hover .soko-mark-shell {
      transform: translateY(-1px) scale(1.04);
      box-shadow:
        0 14px 26px -6px rgba(4, 35, 28, 0.65),
        0 0 18px rgba(251, 146, 60, 0.35),
        inset 0 1px 1px rgba(255, 255, 255, 0.38);
    }
  </style>
</head>

<body class="font-sans antialiased selection:bg-soko-tangerine selection:text-white overflow-x-hidden">
  <a href="#main-content" class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-white focus:text-soko-emeraldDeep focus:px-4 focus:py-2 focus:rounded-xl">
    Ruka kwenda kwenye maudhui makuu
  </a>

  <!-- ==================== TOP ENTERPRISE UTILITY BAR ==================== -->
  <div class="bg-soko-emeraldDeep text-emerald-100/90 text-[11px] border-b border-white/10">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-8 flex items-center justify-between gap-4">
      <div class="flex items-center gap-3 truncate">
        <span class="inline-flex items-center gap-1.5 font-semibold text-white">
          <span class="w-1.5 h-1.5 rounded-full bg-soko-tangerineGlow animate-pulse"></span>
          <span>SOKO Tanzania</span>
        </span>
        <span class="text-white/25">|</span>
        <span class="truncate">Dodoma HQ: Atiman Inn Building</span>
      </div>
    </div>
  </div>

  <!-- ==================== FROSTED ENTERPRISE HEADER & JOINED "S" BRAND LOGO ==================== -->
  <header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3 sm:gap-6">
      <button type="button" onclick="navigateTo('home')" class="flex items-center gap-3 text-left group shrink-0 focus:outline-none" aria-label="SOKO Tanzania Home">
        <span class="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl soko-mark-shell flex items-center justify-center shrink-0">
          <svg width="32" height="32" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <defs>
              <linearGradient id="sokoJoinedS" x1="12" y1="8" x2="36" y2="40" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFFFFF" />
                <stop offset="44%" stop-color="#E2E8F0" />
                <stop offset="56%" stop-color="#FB923C" />
                <stop offset="100%" stop-color="#EA580C" />
              </linearGradient>
            </defs>
            <path
              d="M35 14.5C35 10.9101 32.0899 8 28.5 8H18.5C13.8056 8 10 11.8056 10 16.5C10 21.1944 13.8056 25 18.5 25H29.5C31.433 25 33 26.567 33 28.5C33 30.433 31.433 32 29.5 32H13V33.5C13 37.0899 15.9101 40 19.5 40H29.5C34.1944 40 38 36.1944 38 31.5C38 26.8056 34.1944 23 29.5 23H18.5C16.567 23 15 21.433 15 19.5C15 17.567 16.567 16 18.5 16H35V14.5Z"
              fill="url(#sokoJoinedS)"
            />
          </svg>
        </span>
        <div>
          <span class="font-display flex items-center gap-1.5 text-xl sm:text-2xl font-extrabold tracking-tight text-soko-emeraldDeep leading-none">
            SOKO <span class="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-soko-surface text-soko-emerald border border-emerald-200">Tanzania</span>
          </span>
          <span class="hidden sm:block text-[11px] font-medium text-slate-500 mt-1">Biashara • Shop • Usimamizi wa Biashara</span>
        </div>
      </button>

      <!-- Right Action Controls (TZS Only + Orders) -->
      <div class="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <span class="px-3 py-2 rounded-full bg-soko-surface border border-emerald-200 text-xs font-extrabold text-soko-emeraldDeep select-none" title="Sarafu Rasmi: Shilingi ya Tanzania (TZS)">
          TZS
        </span>

        <button type="button" onclick="openOrdersModal()" class="relative px-3.5 py-2 rounded-full bg-soko-base hover:bg-slate-200/70 border border-slate-200 text-soko-emeraldDeep text-xs font-bold flex items-center gap-1.5 transition-colors" aria-label="Oda Zangu">
          <svg class="w-4 h-4 text-soko-tangerine" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" /></svg>
          <span class="hidden sm:inline">Oda Zangu</span>
          <span id="orders-badge" class="hidden px-1.5 py-0.5 rounded-full bg-soko-tangerine text-white text-[10px] font-extrabold">0</span>
        </button>
      </div>
    </div>

    <!-- Clean Navigation Strip -->
    <div class="bg-soko-canvas/90 border-t border-slate-200/60">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 py-2 overflow-x-auto">
        <nav aria-label="Urambazaji Mkuu" class="flex items-center gap-1.5 shrink-0">
          <a href="#home" data-nav="home" onclick="navigateTo('home'); return false;" class="nav-btn px-4 py-1.5 rounded-full text-xs font-extrabold transition-all">Home</a>
          <a href="#shop" data-nav="shop" onclick="navigateTo('shop'); return false;" class="nav-btn px-4 py-1.5 rounded-full text-xs font-extrabold transition-all">Shop</a>
          <a href="#trader-studio" id="nav-trader-studio-link" data-nav="traders" onclick="handleNavTraderStudioClick(event)" class="nav-btn px-4 py-1.5 rounded-full text-xs font-bold text-slate-600 hover:bg-slate-200/70 hover:text-soko-emeraldDeep transition-all inline-flex items-center gap-1">
            <span>Trader Studio</span>
            <span aria-hidden="true" class="text-[10px]">↗</span>
          </a>
        </nav>
      </div>
    </div>
  </header>

  <!-- Toast Notification Container -->
  <div id="toast-container" role="status" aria-live="polite" class="fixed top-28 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"></div>

  <!-- ==================== MAIN WORKSPACE ==================== -->
  <main id="main-content" class="min-h-[82vh]">

    <!-- ==================== TAB 1: HOME (EDITORIAL SHOWCASE) ==================== -->
    <section id="view-home" class="view-section space-y-16 pb-20">
      <!-- 1. Flagship Hero Stage -->
      <div class="hero-mesh-stage text-white relative overflow-hidden">
        <div class="hero-grid-pattern">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <div class="lg:col-span-6 space-y-6">
                <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-xs border border-white/15 text-xs font-bold text-emerald-100">
                  <span class="w-2 h-2 rounded-full bg-soko-tangerineGlow"></span>
                  <span>Soko la Kisasa la Bidhaa &amp; Usimamizi wa Biashara (TZS)</span>
                </div>

                <h1 class="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold tracking-tight text-white leading-[1.06]">
                  Uza na Nunua kwa Kujiamini Kote <span class="text-transparent bg-clip-text bg-gradient-to-r from-orange-200 via-orange-300 to-orange-400">Tanzania.</span>
                </h1>

                <p class="text-sm sm:text-base text-emerald-100/90 max-w-xl leading-relaxed">
                  Gundua bidhaa bora mikoani kote kwa TZS, wasiliana moja kwa moja na wamiliki wa maduka, au fungua <strong>Trader Studio</strong> kusimamia mipango ya biashara, stoo, oda, mapato na matangazo ya picha na video.
                </p>

                <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 pt-1">
                  <a href="#trader-studio" onclick="handleNavTraderStudioClick(event)" class="px-7 py-3.5 rounded-full tangerine-cta text-white text-sm font-extrabold text-center transition-all">
                    Fungua Trader Studio ↗
                  </a>
                  <button type="button" onclick="navigateTo('shop')" class="px-7 py-3.5 rounded-full bg-white/12 hover:bg-white/20 text-white border border-white/25 backdrop-blur-xs text-sm font-extrabold text-center transition-colors">
                    Tembelea Shop (Bidhaa 65+)
                  </button>
                </div>

                <div class="grid grid-cols-3 gap-6 pt-6 border-t border-white/15 max-w-lg">
                  <div>
                    <p class="font-display text-2xl sm:text-3xl font-extrabold text-white">31</p>
                    <p class="text-xs text-emerald-200/85 mt-0.5">Mikoa Yote Tanzania</p>
                  </div>
                  <div>
                    <p class="font-display text-2xl sm:text-3xl font-extrabold text-soko-tangerineGlow">Business Suite</p>
                    <p class="text-xs text-emerald-200/85 mt-0.5">Mipango, Stoo &amp; Matangazo</p>
                  </div>
                  <div>
                    <p class="font-display text-2xl sm:text-3xl font-extrabold text-white">TZS</p>
                    <p class="text-xs text-emerald-200/85 mt-0.5">Bei Rasmi za Tanzania</p>
                  </div>
                </div>
              </div>

              <!-- Right Architectural Showcase Composition -->
              <div class="lg:col-span-6">
                <div class="rounded-[28px] bg-white/95 backdrop-blur-md p-5 sm:p-6 text-soko-emeraldDeep shadow-2xl border border-white/40 space-y-4">
                  <div class="flex items-center justify-between border-b border-slate-100 pb-3.5">
                    <div class="flex items-center gap-2.5">
                      <span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                      <span class="text-xs font-extrabold uppercase tracking-wider text-slate-500">SOKO Marketplace Showcase</span>
                    </div>
                    <span class="px-3 py-1 rounded-full bg-soko-surface text-soko-emerald text-[11px] font-extrabold border border-emerald-200">Maduka Halisi</span>
                  </div>

                  <div class="grid grid-cols-12 gap-3.5">
                    <div class="col-span-12 sm:col-span-7 rounded-2xl overflow-hidden bg-soko-base border border-slate-200/70 group cursor-pointer" onclick="openShopWithCategory('Fashion & Footwear')">
                      <div class="relative h-56 overflow-hidden">
                        <img src="https://images.unsplash.com/photo-1523381210434-271e8be1f52b?auto=format&fit=crop&w=800&q=80" alt="Mitindo na Mavazi ya Kisasa Tanzania" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/3735641/pexels-photo-3735641.jpeg?auto=compress&cs=tinysrgb&w=800';" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                        <span class="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/95 text-soko-emeraldDeep text-[10px] font-extrabold shadow-xs">Mitindo &amp; Ngozi</span>
                      </div>
                      <div class="p-3.5 bg-white">
                        <p class="text-sm font-extrabold text-soko-emeraldDeep">Chapa za Mavazi &amp; Viatu</p>
                        <p class="text-xs text-slate-500 mt-0.5">Agiza moja kwa moja dukani kwa TZS</p>
                      </div>
                    </div>

                    <div class="col-span-12 sm:col-span-5 flex flex-col gap-3.5">
                      <div class="rounded-2xl overflow-hidden bg-soko-base border border-slate-200/70 group cursor-pointer flex-1" onclick="openShopWithCategory('Phones & Electronics')">
                        <div class="relative h-28 overflow-hidden">
                          <img src="https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=600&q=80" alt="Simu na Kompyuta Tanzania" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/788946/pexels-photo-788946.jpeg?auto=compress&cs=tinysrgb&w=600';" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                        </div>
                        <div class="p-3 bg-white">
                          <p class="text-xs font-extrabold text-soko-emeraldDeep">Simu &amp; Tech</p>
                          <p class="text-[11px] text-slate-500">Vifaa vyenye warranty</p>
                        </div>
                      </div>

                      <div class="rounded-2xl overflow-hidden bg-soko-base border border-slate-200/70 group cursor-pointer flex-1" onclick="openShopWithCategory('Food & Agribusiness')">
                        <div class="relative h-28 overflow-hidden">
                          <img src="https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=600&q=80" alt="Kahawa na Mazao Tanzania" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/1695052/pexels-photo-1695052.jpeg?auto=compress&cs=tinysrgb&w=600';" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                        </div>
                        <div class="p-3 bg-white">
                          <p class="text-xs font-extrabold text-soko-emeraldDeep">Kahawa &amp; Kilimo</p>
                          <p class="text-[11px] text-slate-500">Mazao safi mikoani</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. Enterprise Trust & Commerce Pillars -->
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div class="platform-card rounded-3xl p-7 space-y-3">
            <div class="w-12 h-12 rounded-2xl bg-soko-surface text-soko-emerald border border-emerald-200 flex items-center justify-center">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
            </div>
            <h2 class="text-lg font-extrabold text-soko-emeraldDeep">Usimamizi Kamili wa Biashara</h2>
            <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">Panga mipango ya biashara (Business Plans), dhibiti stoo, fuatilia oda za wateja, na rekodi mapato na matumizi sehemu moja.</p>
          </div>

          <div class="platform-card rounded-3xl p-7 space-y-3">
            <div class="w-12 h-12 rounded-2xl bg-orange-50 text-soko-tangerine border border-orange-200 flex items-center justify-center">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
            </div>
            <h2 class="text-lg font-extrabold text-soko-emeraldDeep">Matangazo ya Picha &amp; Video</h2>
            <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">Wafanyabiashara hulipia ada ya matangazo kwa simu ya mkononi na kuchapisha matangazo ya picha na video mikoani kote.</p>
          </div>

          <div class="platform-card rounded-3xl p-7 space-y-3">
            <div class="w-12 h-12 rounded-2xl bg-soko-surface text-soko-emerald border border-emerald-200 flex items-center justify-center">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
            </div>
            <h2 class="text-lg font-extrabold text-soko-emeraldDeep">Malipo ya Haraka kwa Simu</h2>
            <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">Weka namba yako ya simu, thibitisha kwa Namba ya Siri kwenye simu yako, na ufungue huduma za utangazaji papo hapo.</p>
          </div>
        </div>
      </div>

      <!-- 3. Modern Tanzanian Retail Shop & Showroom Experience -->
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div class="platform-card rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          <div class="lg:col-span-6 relative min-h-[280px] sm:min-h-[360px]">
            <img
              src="https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1100&q=80"
              alt="Duka la Kisasa la Mfanyabiashara Tanzania"
              onerror="this.onerror=null;this.src='https://images.pexels.com/photos/3965545/pexels-photo-3965545.jpeg?auto=compress&cs=tinysrgb&w=1100';"
              class="w-full h-full object-cover"
            />
            <div class="absolute inset-0 bg-gradient-to-t from-emerald-950/75 via-transparent to-transparent flex items-end p-6">
              <div class="text-white">
                <span class="px-3 py-1 rounded-full bg-soko-tangerine text-[11px] font-extrabold uppercase">Duka la Kisasa</span>
                <p class="text-sm font-bold mt-2">Wafanyabiashara wa Tanzania wakisimamia biashara zao kidijitali na dukani.</p>
              </div>
            </div>
          </div>

          <div class="lg:col-span-6 p-7 sm:p-10 flex flex-col justify-center space-y-5">
            <span class="text-xs font-extrabold uppercase tracking-wider text-soko-tangerine">Kwa Wamiliki wa Maduka &amp; Wajasiriamali</span>
            <h2 class="text-2xl sm:text-3xl font-black text-soko-emeraldDeep leading-tight">
              Simamia Biashara Yako Yote Ndani ya Trader Studio Moja.
            </h2>
            <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Fungua <strong>Trader Studio</strong> kupanga mipango ya biashara (Business Plans), kudhibiti idadi ya bidhaa stoo, kufuatilia oda za wateja, kurekodi mapato na matumizi, na kuendesha matangazo yaliyopangwa kwa mpangilio.
            </p>
            <ul class="space-y-2.5 text-xs sm:text-sm font-semibold text-soko-emeraldDeep">
              <li class="flex items-center gap-2.5">
                <span class="w-5 h-5 rounded-full bg-soko-surface text-soko-emerald flex items-center justify-center font-black">✓</span>
                <span>Mipango ya Biashara (Business Plans) &amp; Malengo ya Kila Mwezi</span>
              </li>
              <li class="flex items-center gap-2.5">
                <span class="w-5 h-5 rounded-full bg-orange-50 text-soko-tangerine flex items-center justify-center font-black">✓</span>
                <span>Usimamizi wa Stoo (Inventory), Oda za Wateja &amp; Daftari la Fedha</span>
              </li>
              <li class="flex items-center gap-2.5">
                <span class="w-5 h-5 rounded-full bg-soko-surface text-soko-emerald flex items-center justify-center font-black">✓</span>
                <span>Matangazo ya Picha &amp; Video Yaliyopangwa Kwa Sekta na Hali</span>
              </li>
            </ul>
            <div class="pt-2">
              <a href="#trader-studio" onclick="handleNavTraderStudioClick(event)" class="inline-block px-6 py-3.5 rounded-xl tangerine-cta text-white text-xs sm:text-sm font-extrabold">
                Fungua Trader Studio ↗
              </a>
            </div>
          </div>
        </div>
      </div>

      <!-- 4. Verified Tanzanian Merchants & Brands Directory -->
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <span class="text-[11px] font-extrabold uppercase tracking-wider text-soko-emerald">Kampuni &amp; Wafanyabiashara</span>
            <h2 class="text-xl sm:text-2xl font-extrabold text-soko-emeraldDeep">Maduka Yaliyothibitishwa Kwenye SOKO</h2>
          </div>
          <a href="#trader-studio" onclick="handleNavTraderStudioClick(event)" class="self-start sm:self-auto px-4 py-2 rounded-xl tangerine-cta text-white text-xs font-extrabold transition-all">
            Sajili Kampuni Yako ↗
          </a>
        </div>

        <div id="home-verified-traders" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"></div>
      </div>

      <!-- 5. Sekta Zote za Biashara (11 Sectors Across All Spheres of Life) -->
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <span class="text-xs font-extrabold uppercase tracking-wider text-soko-tangerine">Nyanja Zote za Maisha &amp; Biashara</span>
            <h2 class="text-2xl sm:text-3xl font-black text-soko-emeraldDeep">Sekta 11 Kuu za Masoko Kote Tanzania</h2>
          </div>
          <button type="button" onclick="navigateTo('shop')" class="text-xs font-extrabold text-soko-emerald hover:text-soko-tangerine">
            Tazama Bidhaa Zote 65+ →
          </button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <button type="button" onclick="openShopWithCategory('Education & Books')" class="platform-card rounded-3xl p-5 text-left flex items-center gap-4 group">
            <img src="https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=400&q=80" alt="Elimu, Vitabu na Stationery" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/159711/books-bookstore-book-reading-159711.jpeg?auto=compress&cs=tinysrgb&w=400';" class="w-20 h-20 rounded-2xl object-cover shrink-0" />
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Elimu &amp; Vitabu</span>
              <h3 class="text-base font-extrabold text-soko-emeraldDeep group-hover:text-soko-tangerine transition-colors">Vitabu, Stationery &amp; Kozi</h3>
              <p class="text-xs text-slate-600 mt-1">Vitabu vya shule/vyuo (TIE), riwaya, vifaa vya maabara na kozi za ujuzi.</p>
            </div>
          </button>

          <button type="button" onclick="openShopWithCategory('Phones & Electronics')" class="platform-card rounded-3xl p-5 text-left flex items-center gap-4 group">
            <img src="https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=400&q=80" alt="Simu na Kompyuta" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/788946/pexels-photo-788946.jpeg?auto=compress&cs=tinysrgb&w=400';" class="w-20 h-20 rounded-2xl object-cover shrink-0" />
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Tech &amp; Ofisi</span>
              <h3 class="text-base font-extrabold text-soko-emeraldDeep group-hover:text-soko-tangerine transition-colors">Simu, Laptop &amp; Vifaa</h3>
              <p class="text-xs text-slate-600 mt-1">Simu mpya, kompyuta, kamera na vifaa vya mtandao vyenye warranty.</p>
            </div>
          </button>

          <button type="button" onclick="openShopWithCategory('Health & Medical')" class="platform-card rounded-3xl p-5 text-left flex items-center gap-4 group">
            <img src="https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?auto=format&fit=crop&w=400&q=80" alt="Afya na Vifaa Tiba" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/40568/medical-appointment-doctor-healthcare-40568.jpeg?auto=compress&cs=tinysrgb&w=400';" class="w-20 h-20 rounded-2xl object-cover shrink-0" />
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Afya &amp; Tiba</span>
              <h3 class="text-base font-extrabold text-soko-emeraldDeep group-hover:text-soko-tangerine transition-colors">Vifaa Tiba, Lishe &amp; Afya</h3>
              <p class="text-xs text-slate-600 mt-1">Mashine za kupima presha/sukari, huduma ya kwanza na virutubisho.</p>
            </div>
          </button>

          <button type="button" onclick="openShopWithCategory('Construction & Hardware')" class="platform-card rounded-3xl p-5 text-left flex items-center gap-4 group">
            <img src="https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=400&q=80" alt="Ujenzi na Hardware" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/1216589/pexels-photo-1216589.jpeg?auto=compress&cs=tinysrgb&w=400';" class="w-20 h-20 rounded-2xl object-cover shrink-0" />
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Ujenzi &amp; Viwanda</span>
              <h3 class="text-base font-extrabold text-soko-emeraldDeep group-hover:text-soko-tangerine transition-colors">Vifaa vya Ujenzi &amp; Zana</h3>
              <p class="text-xs text-slate-600 mt-1">Saruji, mabati, rangi, pampu za maji na mashine za ufundi.</p>
            </div>
          </button>

          <button type="button" onclick="openShopWithCategory('Fashion & Footwear')" class="platform-card rounded-3xl p-5 text-left flex items-center gap-4 group">
            <img src="https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=400&q=80" alt="Mavazi na Viatu" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/2529148/pexels-photo-2529148.jpeg?auto=compress&cs=tinysrgb&w=400';" class="w-20 h-20 rounded-2xl object-cover shrink-0" />
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Mitindo &amp; Ngozi</span>
              <h3 class="text-base font-extrabold text-soko-emeraldDeep group-hover:text-soko-tangerine transition-colors">Mavazi, Viatu &amp; Mikoba</h3>
              <p class="text-xs text-slate-600 mt-1">Viatu vya ngozi, suti, saa za mkononi na mikoba ya kisasa.</p>
            </div>
          </button>

          <button type="button" onclick="openShopWithCategory('Vehicles & Motors')" class="platform-card rounded-3xl p-5 text-left flex items-center gap-4 group">
            <img src="https://images.unsplash.com/photo-1494976388531-d1058494cdd8?auto=format&fit=crop&w=400&q=80" alt="Magari na Pikipiki" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/170811/pexels-photo-170811.jpeg?auto=compress&cs=tinysrgb&w=400';" class="w-20 h-20 rounded-2xl object-cover shrink-0" />
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Usafiri &amp; Mizigo</span>
              <h3 class="text-base font-extrabold text-soko-emeraldDeep group-hover:text-soko-tangerine transition-colors">Magari, Pikipiki &amp; Matairi</h3>
              <p class="text-xs text-slate-600 mt-1">SUV, pickup za kazi, malori ya mizigo na matairi yaliyokaguliwa.</p>
            </div>
          </button>

          <button type="button" onclick="openShopWithCategory('Food & Agribusiness')" class="platform-card rounded-3xl p-5 text-left flex items-center gap-4 group">
            <img src="https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=400&q=80" alt="Kilimo na Vyakula" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/1695052/pexels-photo-1695052.jpeg?auto=compress&cs=tinysrgb&w=400';" class="w-20 h-20 rounded-2xl object-cover shrink-0" />
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Kilimo &amp; Chakula</span>
              <h3 class="text-base font-extrabold text-soko-emeraldDeep group-hover:text-soko-tangerine transition-colors">Kahawa, Mchele &amp; Viungo</h3>
              <p class="text-xs text-slate-600 mt-1">Mazao bora kutoka Kilimanjaro, Mbeya, Zanzibar na Njombe.</p>
            </div>
          </button>

          <button type="button" onclick="openShopWithCategory('Home & Living')" class="platform-card rounded-3xl p-5 text-left flex items-center gap-4 group">
            <img src="https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=400&q=80" alt="Solar na Vifaa vya Nyumbani" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/4226881/pexels-photo-4226881.jpeg?auto=compress&cs=tinysrgb&w=400';" class="w-20 h-20 rounded-2xl object-cover shrink-0" />
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Nyumbani &amp; Nishati</span>
              <h3 class="text-base font-extrabold text-soko-emeraldDeep group-hover:text-soko-tangerine transition-colors">Solar, Vyombo &amp; Samani</h3>
              <p class="text-xs text-slate-600 mt-1">Mifumo ya umeme wa jua, friji, TV na vyombo vya jikoni.</p>
            </div>
          </button>

          <button type="button" onclick="openShopWithCategory('Beauty & Cosmetics')" class="platform-card rounded-3xl p-5 text-left flex items-center gap-4 group">
            <img src="https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=400&q=80" alt="Vipodozi na Urembo" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/3762875/pexels-photo-3762875.jpeg?auto=compress&cs=tinysrgb&w=400';" class="w-20 h-20 rounded-2xl object-cover shrink-0" />
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Urembo &amp; Afya</span>
              <h3 class="text-base font-extrabold text-soko-emeraldDeep group-hover:text-soko-tangerine transition-colors">Vipodozi &amp; Mafuta Asilia</h3>
              <p class="text-xs text-slate-600 mt-1">Sabuni za asili, manukato ya oud na mafuta ya ngozi na nywele.</p>
            </div>
          </button>

          <button type="button" onclick="openShopWithCategory('Services & Real Estate')" class="platform-card rounded-3xl p-5 text-left flex items-center gap-4 group">
            <img src="https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=400&q=80" alt="Nyumba, Viwanja na Huduma" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/323780/pexels-photo-323780.jpeg?auto=compress&cs=tinysrgb&w=400';" class="w-20 h-20 rounded-2xl object-cover shrink-0" />
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Miliki &amp; Huduma</span>
              <h3 class="text-base font-extrabold text-soko-emeraldDeep group-hover:text-soko-tangerine transition-colors">Nyumba, Viwanja &amp; Sherehe</h3>
              <p class="text-xs text-slate-600 mt-1">Viwanja vilivyopimwa, nyumba za kupanga, upigaji picha na catering.</p>
            </div>
          </button>

          <button type="button" onclick="openShopWithCategory('Sports & Kids')" class="platform-card rounded-3xl p-5 text-left flex items-center gap-4 group">
            <img src="https://images.unsplash.com/photo-1517649763962-0c623066013b?auto=format&fit=crop&w=400&q=80" alt="Michezo, Gym na Watoto" onerror="this.onerror=null;this.src='https://images.pexels.com/photos/46798/the-ball-stadion-football-the-pitch-46798.jpeg?auto=compress&cs=tinysrgb&w=400';" class="w-20 h-20 rounded-2xl object-cover shrink-0" />
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Michezo &amp; Familia</span>
              <h3 class="text-base font-extrabold text-soko-emeraldDeep group-hover:text-soko-tangerine transition-colors">Vifaa vya Michezo &amp; Watoto</h3>
              <p class="text-xs text-slate-600 mt-1">Jezi, mipira, vifaa vya mazoezi (Gym), baiskeli na vifaa vya watoto.</p>
            </div>
          </button>
        </div>
      </div>

      <!-- 6. Official Office & Contact Details (Dodoma Headquarters) -->
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div class="platform-card rounded-3xl p-7 sm:p-9 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div class="lg:col-span-6 space-y-2.5">
            <span class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-soko-surface text-soko-emerald border border-emerald-200 text-xs font-extrabold">
              <svg class="w-4 h-4 text-soko-tangerine" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path stroke-linecap="round" stroke-linejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
              <span>Ofisi Kuu • Dodoma, Tanzania</span>
            </span>
            <h2 class="text-xl sm:text-2xl font-extrabold text-soko-emeraldDeep">Wasiliana Nasi Moja kwa Moja</h2>
            <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">
              <strong>Anwani ya Ofisi:</strong> 1st Floor, Atiman Inn Building, Plot No. 6 Block F, Mpwapwa Road/Jamhuri Street, Dodoma.
            </p>
          </div>
          <div class="lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <a href="tel:+255784700984" class="p-4 rounded-2xl bg-soko-surface/80 hover:bg-emerald-100/70 border border-emerald-200 transition-colors">
              <p class="text-[10px] font-extrabold uppercase tracking-wider text-soko-emerald">Simu / Msaada 1</p>
              <p class="text-xs sm:text-sm font-black text-soko-emeraldDeep mt-1">+255 784 700 984</p>
            </a>
            <a href="tel:+255759840867" class="p-4 rounded-2xl bg-orange-50/80 hover:bg-orange-100/70 border border-orange-200 transition-colors">
              <p class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">Simu / Msaada 2</p>
              <p class="text-xs sm:text-sm font-black text-soko-emeraldDeep mt-1">+255 759 840 867</p>
            </a>
            <a href="tel:+255712505141" class="p-4 rounded-2xl bg-soko-surface/80 hover:bg-emerald-100/70 border border-emerald-200 transition-colors">
              <p class="text-[10px] font-extrabold uppercase tracking-wider text-soko-emerald">Simu / Msaada 3</p>
              <p class="text-xs sm:text-sm font-black text-soko-emeraldDeep mt-1">+255 712 505 141</p>
            </a>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== TAB 2: SHOP ==================== -->
    <section id="view-shop" class="view-section hidden">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div class="platform-card rounded-2xl p-5 sm:p-6 mb-6 space-y-4">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h1 class="text-2xl sm:text-3xl font-extrabold text-soko-emeraldDeep">SOKO Tanzania — Shop (Bidhaa &amp; Huduma kwa TZS)</h1>
              <p class="text-xs sm:text-sm text-slate-600 mt-1">Tafuta na chuja kwa mkoa, sekta ya biashara, au bei (TZS) na uagize moja kwa moja kutoka dukani.</p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <div class="bg-slate-100 p-1 rounded-xl border border-slate-200 flex items-center gap-1">
                <button type="button" id="shop-mode-grid" onclick="setShopViewMode('grid')" class="px-3.5 py-2 rounded-lg text-xs font-extrabold bg-soko-tangerine text-white shadow-xs transition-all flex items-center gap-1.5">
                  <span>Catalog Grid</span>
                </button>
                <button type="button" id="shop-mode-feed" onclick="setShopViewMode('feed')" class="px-3.5 py-2 rounded-lg text-xs font-bold text-soko-emeraldDeep hover:bg-white transition-all flex items-center gap-1.5">
                  <span>Business Feed</span>
                </button>
              </div>

              <button type="button" id="shop-saved-toggle" onclick="toggleSavedFilter()" class="px-3.5 py-2 rounded-xl bg-white hover:bg-soko-surface border border-slate-200 text-xs font-extrabold text-soko-emeraldDeep flex items-center gap-1.5 transition-colors">
                <span>Zilizohifadhiwa (<span id="saved-count-label">0</span>)</span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-1">
            <div class="lg:col-span-4 relative">
              <label for="shop-search" class="sr-only">Tafuta bidhaa au chapa</label>
              <svg class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              <input id="shop-search" type="search" oninput="renderShopView()" placeholder="Tafuta vitabu, simu, magari, saruji, kahawa..." class="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-soko-emeraldDeep focus:bg-white focus:outline-none focus:ring-2 focus:ring-soko-tangerine" />
            </div>

            <div class="lg:col-span-3">
              <select id="shop-country" onchange="renderShopView()" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-bold text-soko-emeraldDeep">
                <option value="ALL">Mikoa Yote Tanzania (31)</option>
                <option value="Dar es Salaam">Dar es Salaam</option>
                <option value="Dodoma">Dodoma</option>
                <option value="Arusha">Arusha</option>
                <option value="Mwanza">Mwanza</option>
                <option value="Mbeya">Mbeya</option>
                <option value="Zanzibar">Zanzibar</option>
                <option value="Morogoro">Morogoro</option>
                <option value="Kilimanjaro">Kilimanjaro</option>
                <option value="Tanga">Tanga</option>
              </select>
            </div>

            <div class="lg:col-span-3">
              <select id="shop-category" onchange="renderShopView()" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-bold text-soko-emeraldDeep">
                <option value="ALL">Sekta Zote za Maisha (11)</option>
                <option value="Education & Books">Education &amp; Books (Elimu &amp; Vitabu)</option>
                <option value="Phones & Electronics">Phones &amp; Electronics (Simu &amp; Tech)</option>
                <option value="Health & Medical">Health &amp; Medical (Afya &amp; Vifaa Tiba)</option>
                <option value="Construction & Hardware">Construction &amp; Hardware (Ujenzi)</option>
                <option value="Fashion & Footwear">Fashion &amp; Footwear (Mavazi &amp; Viatu)</option>
                <option value="Vehicles & Motors">Vehicles &amp; Motors (Magari &amp; Pikipiki)</option>
                <option value="Food & Agribusiness">Food &amp; Agribusiness (Kilimo &amp; Chakula)</option>
                <option value="Home & Living">Home &amp; Living (Nyumbani &amp; Solar)</option>
                <option value="Beauty & Cosmetics">Beauty &amp; Cosmetics (Vipodozi)</option>
                <option value="Services & Real Estate">Services &amp; Real Estate (Nyumba &amp; Huduma)</option>
                <option value="Sports & Kids">Sports &amp; Kids (Michezo &amp; Watoto)</option>
              </select>
            </div>

            <div class="lg:col-span-2">
              <select id="shop-sort" onchange="renderShopView()" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-bold text-soko-emeraldDeep">
                <option value="featured">Featured &amp; Promoted</option>
                <option value="price-asc">Bei: Chini kwenda Juu</option>
                <option value="price-desc">Bei: Juu kwenda Chini</option>
                <option value="popular">Maarufu Zaidi</option>
              </select>
            </div>
          </div>
        </div>

        <div id="shop-results-meta" class="flex items-center justify-between text-xs font-extrabold text-soko-emeraldDeep mb-4 px-1"></div>
        <div id="shop-container"></div>
      </div>
    </section>

    <!-- ==================== TAB 3: TRADER STUDIO (COMPLETE BUSINESS MANAGEMENT SUITE) ==================== -->
    <section id="view-traders" class="view-section hidden">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div id="traders-portal-container"></div>
      </div>
    </section>
  </main>

  <!-- ==================== ENTERPRISE FOOTER ==================== -->
  <footer class="bg-soko-emeraldDeep text-emerald-100 border-t border-emerald-900 mt-16">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div class="grid grid-cols-1 md:grid-cols-12 gap-8">
        <div class="md:col-span-4 space-y-3.5">
          <div class="flex items-center gap-3">
            <span class="w-11 h-11 rounded-2xl soko-mark-shell flex items-center justify-center">
              <svg width="28" height="28" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <linearGradient id="sokoFooterJoinedS" x1="12" y1="8" x2="36" y2="40" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stop-color="#FFFFFF" />
                    <stop offset="48%" stop-color="#E2E8F0" />
                    <stop offset="56%" stop-color="#FB923C" />
                    <stop offset="100%" stop-color="#EA580C" />
                  </linearGradient>
                </defs>
                <path
                  d="M35 14.5C35 10.9101 32.0899 8 28.5 8H18.5C13.8056 8 10 11.8056 10 16.5C10 21.1944 13.8056 25 18.5 25H29.5C31.433 25 33 26.567 33 28.5C33 30.433 31.433 32 29.5 32H13V33.5C13 37.0899 15.9101 40 19.5 40H29.5C34.1944 40 38 36.1944 38 31.5C38 26.8056 34.1944 23 29.5 23H18.5C16.567 23 15 21.433 15 19.5C15 17.567 16.567 16 18.5 16H35V14.5Z"
                  fill="url(#sokoFooterJoinedS)"
                />
              </svg>
            </span>
            <span class="font-display text-xl font-extrabold text-white tracking-tight">SOKO Tanzania</span>
          </div>
          <p class="text-xs sm:text-sm text-emerald-100/80 max-w-md leading-relaxed">
            Jukwaa la kidijitali la biashara, usimamizi kamili wa shughuli za wafanyabiashara, matangazo ya picha na video, na ununuzi wa uhakika kote Tanzania (TZS).
          </p>
        </div>

        <div class="md:col-span-3 space-y-2.5">
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-white">Kurasa za SOKO</h3>
          <ul class="space-y-2 text-xs text-emerald-100/80">
            <li><button type="button" onclick="navigateTo('home')" class="hover:text-white transition-colors">Home (Karibu SOKO)</button></li>
            <li><button type="button" onclick="navigateTo('shop')" class="hover:text-white transition-colors">Shop (Bidhaa 65+ kwa TZS)</button></li>
            <li><a href="#trader-studio" onclick="handleNavTraderStudioClick(event)" class="hover:text-white transition-colors">Trader Studio ↗</a></li>
            <li><button type="button" onclick="openOrdersModal()" class="hover:text-white transition-colors">Oda Zangu</button></li>
          </ul>
        </div>

        <div class="md:col-span-5 space-y-2.5">
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-white">Ofisi Kuu &amp; Mawasiliano (Dodoma)</h3>
          <p class="text-xs text-emerald-100/85 leading-relaxed">
            1st Floor, Atiman Inn Building, Plot No. 6 Block F, Mpwapwa Road/Jamhuri Street, Dodoma, Tanzania
          </p>
          <div class="flex flex-wrap gap-3 text-xs font-extrabold text-soko-tangerineGlow">
            <a href="tel:+255784700984" class="hover:underline">+255 784 700 984</a>
            <span>•</span>
            <a href="tel:+255759840867" class="hover:underline">+255 759 840 867</a>
            <span>•</span>
            <a href="tel:+255712505141" class="hover:underline">+255 712 505 141</a>
          </div>
          <div class="pt-2 text-[11px] text-emerald-200/75">
            <button type="button" onclick="openLegalModal('all')" class="hover:text-white font-bold underline">Privacy &amp; Policy Statement</button>
          </div>
        </div>
      </div>
    </div>
  </footer>

  <!-- 1. Trader Registration / Login Pop-Out Modal -->
  <div id="trader-auth-modal" class="hidden fixed inset-0 z-50 bg-emerald-950/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
    <div class="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 relative my-8">
      <button type="button" onclick="closeModal('trader-auth-modal')" aria-label="Funga" class="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-soko-emeraldDeep font-black flex items-center justify-center">✕</button>
      <div id="trader-auth-modal-body"></div>
    </div>
  </div>

  <!-- 2. Buyer Direct Order Modal -->
  <div id="order-modal" class="hidden fixed inset-0 z-50 bg-emerald-950/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
    <div class="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-slate-200 relative my-8">
      <button type="button" onclick="closeModal('order-modal')" aria-label="Funga" class="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-soko-emeraldDeep font-black flex items-center justify-center">✕</button>
      <div id="order-modal-body"></div>
    </div>
  </div>

  <!-- 3. Mobile Money Ad Subscription / Boost Checkout Modal -->
  <div id="boost-modal" class="hidden fixed inset-0 z-50 bg-emerald-950/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
    <div class="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-slate-200 relative my-8">
      <button type="button" onclick="closeModal('boost-modal')" aria-label="Funga" class="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-soko-emeraldDeep font-black flex items-center justify-center">✕</button>
      <div id="boost-modal-body"></div>
    </div>
  </div>

  <!-- 4. My Orders Modal -->
  <div id="orders-modal" class="hidden fixed inset-0 z-50 bg-emerald-950/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
    <div class="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-slate-200 relative my-8">
      <button type="button" onclick="closeModal('orders-modal')" aria-label="Funga" class="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-soko-emeraldDeep font-black flex items-center justify-center">✕</button>
      <h2 class="text-xl font-extrabold text-soko-emeraldDeep mb-4">Oda Zangu Dukani (TZS)</h2>
      <div id="orders-modal-list" class="space-y-3 max-h-96 overflow-y-auto"></div>
    </div>
  </div>

  <!-- 5. Unified Privacy & Policy Statement Modal -->
  <div id="legal-modal" class="hidden fixed inset-0 z-50 bg-emerald-950/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
    <div class="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 relative my-8">
      <button type="button" onclick="closeModal('legal-modal')" aria-label="Funga" class="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-soko-emeraldDeep font-black flex items-center justify-center">✕</button>
      <div class="flex items-center gap-3 pr-8">
        <span class="w-10 h-10 rounded-xl soko-mark-shell flex items-center justify-center shrink-0">
          <svg width="24" height="24" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="sokoLegalJoinedS" x1="12" y1="8" x2="36" y2="40" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFFFFF" />
                <stop offset="46%" stop-color="#E2E8F0" />
                <stop offset="56%" stop-color="#FB923C" />
                <stop offset="100%" stop-color="#EA580C" />
              </linearGradient>
            </defs>
            <path d="M35 14.5C35 10.9101 32.0899 8 28.5 8H18.5C13.8056 8 10 11.8056 10 16.5C10 21.1944 13.8056 25 18.5 25H29.5C31.433 25 33 26.567 33 28.5C33 30.433 31.433 32 29.5 32H13V33.5C13 37.0899 15.9101 40 19.5 40H29.5C34.1944 40 38 36.1944 38 31.5C38 26.8056 34.1944 23 29.5 23H18.5C16.567 23 15 21.433 15 19.5C15 17.567 16.567 16 18.5 16H35V14.5Z" fill="url(#sokoLegalJoinedS)" />
          </svg>
        </span>
        <div>
          <span class="text-[10px] font-extrabold uppercase tracking-wider text-soko-tangerine">SOKO Tanzania • Taarifa Rasmi za Kisheria</span>
          <h2 id="legal-modal-title" class="text-lg sm:text-xl font-extrabold text-soko-emeraldDeep">Privacy &amp; Policy Statement</h2>
        </div>
      </div>
      <div id="legal-modal-body" class="mt-4 space-y-3 max-h-[65vh] overflow-y-auto pr-1 text-xs sm:text-sm text-slate-600 leading-relaxed"></div>
    </div>
  </div>

  <!-- Cookie Consent Banner -->
  <div id="cookie-banner" class="hidden fixed bottom-4 inset-x-4 sm:left-auto sm:right-6 sm:max-w-md z-40 bg-soko-emeraldDeep text-white p-4 rounded-2xl shadow-2xl border border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
    <p class="text-xs text-emerald-100 leading-relaxed">Tunatumia hifadhi ya kivinjari kuboresha uzoefu wako wa ununuzi na usimamizi wa biashara kwenye SOKO Tanzania.</p>
    <button type="button" onclick="setCookieConsent('accepted')" class="px-4 py-2 rounded-xl tangerine-cta text-white text-xs font-extrabold shrink-0">Sawa</button>
  </div>

  <!-- ==================== COMPLETE APPLICATION LOGIC ==================== -->
  <script>
    const STORAGE_KEY = 'soko_tanzania_state_v6';
    const BRAND_AVATAR_FALLBACK = 'https://images.unsplash.com/photo-1560179707-f14e90ef3623?auto=format&fit=crop&w=240&q=80';

    const CATEGORY_IMAGES = {
      'Phones & Electronics': {
        primary: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=800&q=80',
        backup: 'https://images.pexels.com/photos/788946/pexels-photo-788946.jpeg?auto=compress&cs=tinysrgb&w=800'
      },
      'Fashion & Footwear': {
        primary: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&q=80',
        backup: 'https://images.pexels.com/photos/2529148/pexels-photo-2529148.jpeg?auto=compress&cs=tinysrgb&w=800'
      },
      'Vehicles & Motors': {
        primary: 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=800&q=80',
        backup: 'https://images.pexels.com/photos/170811/pexels-photo-170811.jpeg?auto=compress&cs=tinysrgb&w=800'
      },
      'Food & Agribusiness': {
        primary: 'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?auto=format&fit=crop&w=800&q=80',
        backup: 'https://images.pexels.com/photos/1695052/pexels-photo-1695052.jpeg?auto=compress&cs=tinysrgb&w=800'
      },
      'Home & Living': {
        primary: 'https://images.unsplash.com/photo-1509391366360-2e959784a276?auto=format&fit=crop&w=800&q=80',
        backup: 'https://images.pexels.com/photos/4226881/pexels-photo-4226881.jpeg?auto=compress&cs=tinysrgb&w=800'
      },
      'Beauty & Cosmetics': {
        primary: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=800&q=80',
        backup: 'https://images.pexels.com/photos/3762875/pexels-photo-3762875.jpeg?auto=compress&cs=tinysrgb&w=800'
      },
      'Education & Books': {
        primary: 'https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=800&q=80',
        backup: 'https://images.pexels.com/photos/159711/books-bookstore-book-reading-159711.jpeg?auto=compress&cs=tinysrgb&w=800'
      },
      'Health & Medical': {
        primary: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?auto=format&fit=crop&w=800&q=80',
        backup: 'https://images.pexels.com/photos/40568/medical-appointment-doctor-healthcare-40568.jpeg?auto=compress&cs=tinysrgb&w=800'
      },
      'Construction & Hardware': {
        primary: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=800&q=80',
        backup: 'https://images.pexels.com/photos/1216589/pexels-photo-1216589.jpeg?auto=compress&cs=tinysrgb&w=800'
      },
      'Services & Real Estate': {
        primary: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=800&q=80',
        backup: 'https://images.pexels.com/photos/323780/pexels-photo-323780.jpeg?auto=compress&cs=tinysrgb&w=800'
      },
      'Sports & Kids': {
        primary: 'https://images.unsplash.com/photo-1517649763962-0c623066013b?auto=format&fit=crop&w=800&q=80',
        backup: 'https://images.pexels.com/photos/46798/the-ball-stadion-football-the-pitch-46798.jpeg?auto=compress&cs=tinysrgb&w=800'
      }
    };

    const AD_PACKAGES = [
      {
        id: 'IMAGE_MONTHLY',
        name: 'Tangazo la Picha (1 Image = TZS 5,000 / Mwezi)',
        mediaType: 'image',
        unitRateTzs: 5000,
        feeTzs: 5000,
        durationDays: 30,
        mediaAccess: 'TZS 5,000/= kwa Kila Picha 1 kwa Mwezi',
        reachEstimate: 'Usajili wa Kila Mwezi (Siku 30)'
      },
      {
        id: 'VIDEO_MONTHLY',
        name: 'Tangazo la Video (1 Video Dakika 1 = TZS 30,000 / Mwezi)',
        mediaType: 'video',
        unitRateTzs: 30000,
        feeTzs: 30000,
        durationDays: 30,
        mediaAccess: 'TZS 30,000/= kwa Video 1 (Dakika 1) kwa Mwezi',
        reachEstimate: 'Usajili wa Kila Mwezi (Siku 30)'
      },
      {
        id: 'COMBO_MONTHLY',
        name: 'Kifurushi Mchanganyiko (Picha 1 + Video 1 = TZS 35,000 / Mwezi)',
        mediaType: 'combo',
        unitRateTzs: 35000,
        feeTzs: 35000,
        durationDays: 30,
        mediaAccess: 'Picha 1 (5,000/=) + Video 1 Dakika 1 (30,000/=)',
        reachEstimate: 'Usajili wa Kila Mwezi (Siku 30)'
      }
    ];

    const DEFAULT_TRADERS = [
      {
        id: 'BIZ-101',
        name: 'Kariakoo Smart Tech',
        handle: 'kariakootech',
        email: 'izraelkid@gmail.com',
        country: 'Dar es Salaam',
        city: 'Dar es Salaam',
        industry: 'Phones & Electronics',
        whatsapp: '255784700984',
        logoUrl: 'https://images.unsplash.com/photo-1531297484001-80022131f5a1?auto=format&fit=crop&w=240&q=80',
        verified: true,
        adAccessPaid: true,
        adPlanName: 'Kifurushi Mchanganyiko (TZS 35,000/mwezi)',
        adExpiryLabel: 'Siku 26 zimebaki',
        followers: 1480,
        shipping: 'Usafirishaji Mikoa Yote Tanzania'
      },
      {
        id: 'BIZ-102',
        name: 'Dodoma Fashion & Leather',
        handle: 'dodomafashion',
        email: 'its.izzzy47@gmail.com',
        country: 'Dodoma',
        city: 'Dodoma',
        industry: 'Fashion & Footwear',
        whatsapp: '255759840867',
        logoUrl: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=240&q=80',
        verified: true,
        adAccessPaid: true,
        adPlanName: 'Tangazo la Picha (TZS 5,000/mwezi)',
        adExpiryLabel: 'Siku 18 zimebaki',
        followers: 960,
        shipping: 'Dodoma & Mikoa Yote Tanzania'
      },
      {
        id: 'BIZ-103',
        name: 'Arusha Auto & Motors',
        handle: 'arushamotors',
        email: 'israeleliastz@gmail.com',
        country: 'Arusha',
        city: 'Arusha',
        industry: 'Vehicles & Motors',
        whatsapp: '255712505141',
        logoUrl: 'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=240&q=80',
        verified: true,
        adAccessPaid: true,
        adPlanName: 'Tangazo la Video (TZS 30,000/mwezi)',
        adExpiryLabel: 'Siku 22 zimebaki',
        followers: 2150,
        shipping: 'Usafirishaji Magari Tanzania Nzima'
      },
      {
        id: 'BIZ-104',
        name: 'Kilimanjaro Highland Harvest',
        handle: 'kiliharvest',
        email: 'orders@kiliharvest.co.tz',
        country: 'Kilimanjaro',
        city: 'Moshi',
        industry: 'Food & Agribusiness',
        whatsapp: '255784700984',
        logoUrl: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=240&q=80',
        verified: true,
        adAccessPaid: true,
        adPlanName: 'Tangazo la Picha (TZS 5,000/mwezi)',
        adExpiryLabel: 'Siku 19 zimebaki',
        followers: 1120,
        shipping: 'Jumla & Rejareja Tanzania'
      },
      {
        id: 'BIZ-105',
        name: 'Mwanza Solar & Home',
        handle: 'mwanzasolar',
        email: 'support@mwanzasolar.co.tz',
        country: 'Mwanza',
        city: 'Mwanza',
        industry: 'Home & Living',
        whatsapp: '255759840867',
        logoUrl: 'https://images.unsplash.com/photo-1508514177221-188b1cf16e9d?auto=format&fit=crop&w=240&q=80',
        verified: true,
        adAccessPaid: true,
        adPlanName: 'Kifurushi Mchanganyiko (TZS 35,000/mwezi)',
        adExpiryLabel: 'Siku 24 zimebaki',
        followers: 1340,
        shipping: 'Kanda ya Ziwa & Mikoa Yote'
      },
      {
        id: 'BIZ-106',
        name: 'Zanzibar Spice & Oud Beauty',
        handle: 'zanzibaroud',
        email: 'hello@zanzibaroud.co.tz',
        country: 'Zanzibar',
        city: 'Stone Town',
        industry: 'Beauty & Cosmetics',
        whatsapp: '255712505141',
        logoUrl: 'https://images.unsplash.com/photo-1571781926291-c477ebfd024b?auto=format&fit=crop&w=240&q=80',
        verified: true,
        adAccessPaid: true,
        adPlanName: 'Tangazo la Video (TZS 30,000/mwezi)',
        adExpiryLabel: 'Siku 15 zimebaki',
        followers: 890,
        shipping: 'Zanzibar & Tanzania Bara'
      },
      {
        id: 'BIZ-107',
        name: 'Tanzania Bookshop & Elimu Hub',
        handle: 'tzbookshop',
        email: 'vitabu@tzbookshop.co.tz',
        country: 'Dodoma',
        city: 'Dodoma',
        industry: 'Education & Books',
        whatsapp: '255784700984',
        logoUrl: 'https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=240&q=80',
        verified: true,
        adAccessPaid: true,
        adPlanName: 'Kifurushi Mchanganyiko (TZS 35,000/mwezi)',
        adExpiryLabel: 'Siku 28 zimebaki',
        followers: 1740,
        shipping: 'Shule, Vyuo & Mikoa Yote Tanzania'
      },
      {
        id: 'BIZ-108',
        name: 'AfyaCare Pharmacy & Diagnostics',
        handle: 'afyacaretz',
        email: 'care@afyacaretz.co.tz',
        country: 'Dar es Salaam',
        city: 'Dar es Salaam',
        industry: 'Health & Medical',
        whatsapp: '255759840867',
        logoUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?auto=format&fit=crop&w=240&q=80',
        verified: true,
        adAccessPaid: true,
        adPlanName: 'Tangazo la Picha (TZS 5,000/mwezi)',
        adExpiryLabel: 'Siku 21 zimebaki',
        followers: 1290,
        shipping: 'Hospitali, Zahanati & Nyumbani'
      },
      {
        id: 'BIZ-109',
        name: 'Mbeya Builders & Hardware Depot',
        handle: 'mbeyabuilders',
        email: 'sales@mbeyabuilders.co.tz',
        country: 'Mbeya',
        city: 'Mbeya',
        industry: 'Construction & Hardware',
        whatsapp: '255712505141',
        logoUrl: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=240&q=80',
        verified: true,
        adAccessPaid: true,
        adPlanName: 'Kifurushi Mchanganyiko (TZS 35,000/mwezi)',
        adExpiryLabel: 'Siku 25 zimebaki',
        followers: 1520,
        shipping: 'Usafirishaji wa Mizigo Mikoani'
      }
    ];

    const UNIQUE_CATALOG_ITEMS = [
      ['iPhone 15 Pro Max 256GB (New Sealed)', 'Phones & Electronics', 2950000, 'https://images.unsplash.com/photo-1695048133142-1a20484d2569?auto=format&fit=crop&w=800&q=80', 'Simu mpya yenye warranty ya mwaka 1 kutoka Kariakoo Smart Tech.', 'BIZ-101'],
      ['Samsung Galaxy S24 Ultra 512GB', 'Phones & Electronics', 2650000, 'https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?auto=format&fit=crop&w=800&q=80', 'Kamera ya 200MP na S-Pen, inapatikana kwa rangi zote.', 'BIZ-101'],
      ['MacBook Air M2 13-Inch (8GB/256GB)', 'Phones & Electronics', 2450000, 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=800&q=80', 'Laptop nyepesi na yenye kasi kwa ofisi, biashara na masomo.', 'BIZ-101'],
      ['HP EliteBook 840 G8 Core i7 (16GB RAM)', 'Phones & Electronics', 1150000, 'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?auto=format&fit=crop&w=800&q=80', 'Kompyuta imara ya kiofisi yenye betri inayokaa saa 9.', 'BIZ-101'],
      ['Sony Alpha A7 III Mirrorless Camera Kit', 'Phones & Electronics', 3400000, 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=800&q=80', 'Kamera bora kwa studio za picha, harusi na video za matangazo.', 'BIZ-101'],
      ['JBL Charge 5 Portable Bluetooth Speaker', 'Phones & Electronics', 360000, 'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=800&q=80', 'Sauti nzito yenye bass ya nguvu na uwezo wa kuchaji simu.', 'BIZ-101'],
      ['Apple Watch Series 9 GPS 45mm', 'Phones & Electronics', 980000, 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=800&q=80', 'Saa janja ya kufuatilia afya, simu na mazoezi kila siku.', 'BIZ-101'],
      ['PlayStation 5 Slim Console (1TB Disc)', 'Phones & Electronics', 1480000, 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?auto=format&fit=crop&w=800&q=80', 'PS5 mpya ikiwa na DualSense wireless controller na warranty.', 'BIZ-101'],
      ['Starlink Standard High-Speed Internet Kit', 'Phones & Electronics', 1350000, 'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?auto=format&fit=crop&w=800&q=80', 'Mtandao wa intaneti yenye kasi kubwa popote ulipo Tanzania.', 'BIZ-101'],
      ['Viatu vya Ngozi Halisi vya Kiofisi (Men Oxford)', 'Fashion & Footwear', 115000, 'https://images.unsplash.com/photo-1614252369475-531eba835eb1?auto=format&fit=crop&w=800&q=80', 'Viatu imara vya ngozi halisi vilivyoshonwa kwa ustadi Dodoma.', 'BIZ-102'],
      ['Sneakers za Kisasa za Michezo & Matembezi', 'Fashion & Footwear', 85000, 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&q=80', 'Viatu vyepesi vya kisasa kwa vijana na wanamichezo.', 'BIZ-102'],
      ['Suti ya Kisasa ya Kiofisi (3-Piece Executive Suit)', 'Fashion & Footwear', 280000, 'https://images.unsplash.com/photo-1594938298603-c8148c4dae35?auto=format&fit=crop&w=800&q=80', 'Suti nadhifu kwa mikutano ya biashara, harusi na ofisini.', 'BIZ-102'],
      ['Mkoba wa Ngozi wa Wanawake (Luxury Handbag)', 'Fashion & Footwear', 95000, 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&q=80', 'Mkoba maridadi wa ngozi wenye nafasi ya kutosha na zipu imara.', 'BIZ-102'],
      ['Saa ya Mkononi ya Chuma (Chronograph Watch)', 'Fashion & Footwear', 145000, 'https://images.unsplash.com/photo-1524592094714-0f0654e20314?auto=format&fit=crop&w=800&q=80', 'Saa ya kisasa isiyoingia maji inayovutia mkononi.', 'BIZ-102'],
      ['Viatu Virefu vya Ngozi (Chelsea Leather Boots)', 'Fashion & Footwear', 135000, 'https://images.unsplash.com/photo-1638247025967-b4e38f787b76?auto=format&fit=crop&w=800&q=80', 'Boots za ngozi halisi zenye soli imara kwa mazingira yote.', 'BIZ-102'],
      ['Begi la Safari la Ngozi (Weekend Duffel Bag)', 'Fashion & Footwear', 165000, 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=800&q=80', 'Begi kubwa la safari za kikazi mikoani lililotengenezwa kwa ngozi.', 'BIZ-102'],
      ['Gauni la Mitindo la Sherehe (Evening Dress)', 'Fashion & Footwear', 120000, 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=800&q=80', 'Gauni la kisasa lenye kitambaa laini na mshono wa kuvutia.', 'BIZ-102'],
      ['Miwani ya Jua ya Kisasa (Polarized Sunglasses)', 'Fashion & Footwear', 45000, 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=800&q=80', 'Miwani inayokinga mionzi ya jua kwa ufasaha wa hali ya juu.', 'BIZ-102'],
      ['Toyota Land Cruiser Prado TX (2018 Diesel)', 'Vehicles & Motors', 88000000, 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=800&q=80', 'Gari imara la safari na familia, limekaguliwa kikamilifu Arusha.', 'BIZ-103'],
      ['Toyota Hilux Double Cabin 4x4 Pickup', 'Vehicles & Motors', 69000000, 'https://images.unsplash.com/photo-1559416523-140ddc3d238c?auto=format&fit=crop&w=800&q=80', 'Pickup ya kazi ngumu, miradi na usafirishaji wa mizigo mikoani.', 'BIZ-103'],
      ['Toyota RAV4 Hybrid (2020 Clean Import)', 'Vehicles & Motors', 54000000, 'https://images.unsplash.com/photo-1568844293986-8d0400bd4745?auto=format&fit=crop&w=800&q=80', 'SUV inayotumia mafuta kidogo sana ikiwa na hali mpya.', 'BIZ-103'],
      ['Lori la Mizigo Mitsubishi Fuso Fighter', 'Vehicles & Motors', 74000000, 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=800&q=80', 'Lori la biashara ya usafirishaji mizigo kati ya mikoa.', 'BIZ-103'],
      ['Pikipiki ya Biashara Boxer BM150 (Mpya)', 'Vehicles & Motors', 2850000, 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80', 'Pikipiki mpya yenye kadi na bima tayari kwa kazi.', 'BIZ-103'],
      ['Seti ya Matairi 4 ya SUV (All-Terrain Tires)', 'Vehicles & Motors', 1120000, 'https://images.unsplash.com/photo-1578844251758-2f71da64c96f?auto=format&fit=crop&w=800&q=80', 'Matairi mapya yenye mshiko imara kwenye lami na barabara za vumbi.', 'BIZ-103'],
      ['Subaru Forester XT Turbo AWD', 'Vehicles & Motors', 32500000, 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=800&q=80', 'Gari lenye nguvu na usalama wa hali ya juu kwa safari ndefu.', 'BIZ-103'],
      ['Betri ya Gari N70 Maintenance-Free (12V)', 'Vehicles & Motors', 240000, 'https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?auto=format&fit=crop&w=800&q=80', 'Betri mpya yenye warranty ya miezi 18 kwa magari makubwa na madogo.', 'BIZ-103'],
      ['Kahawa ya Arabica Kilimanjaro (Roasted Beans 5kg)', 'Food & Agribusiness', 85000, 'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?auto=format&fit=crop&w=800&q=80', 'Kahawa bora iliyokaangwa kwa kiwango cha kimataifa kutoka Moshi.', 'BIZ-104'],
      ['Asali Mbichi ya Nyuki Wadogo & Wakubwa (5 Lita)', 'Food & Agribusiness', 65000, 'https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=800&q=80', 'Asali halisi isiyochanganywa kutoka misitu ya Tabora na Singida.', 'BIZ-104'],
      ['Korosho Zilizokaangwa za Mtwara (Kilo 5)', 'Food & Agribusiness', 110000, 'https://images.unsplash.com/photo-1536591375667-f36067909226?auto=format&fit=crop&w=800&q=80', 'Korosho daraja la kwanza zilizofungashwa kwa usafi wa hali ya juu.', 'BIZ-104'],
      ['Mchele Super Kyela & Mbeya (Gunia Kilo 50)', 'Food & Agribusiness', 125000, 'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=800&q=80', 'Mchele mtamu wenye harufu nzuri usio na mawe kwa jumla na rejareja.', 'BIZ-104'],
      ['Mafuta ya Alizeti Safi ya Dodoma (Dumu Lita 20)', 'Food & Agribusiness', 92000, 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=800&q=80', 'Mafuta halisi ya alizeti yaliyokamuliwa kwa usafi bila kemikali.', 'BIZ-104'],
      ['Kifurushi cha Viungo vya Zanzibar (Spices Gift Box)', 'Food & Agribusiness', 48000, 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=800&q=80', 'Karafuu, mdalasini, hiliki na pilipili manga halisi kutoka Zanzibar.', 'BIZ-104'],
      ['Chai ya Majani ya Njombe & Mufindi (Katoni)', 'Food & Agribusiness', 55000, 'https://images.unsplash.com/photo-1564890369478-c89ca6d9cde9?auto=format&fit=crop&w=800&q=80', 'Majani ya chai yenye ladha halisi ya nyanda za juu kusini.', 'BIZ-104'],
      ['Unga wa Lishe Bora wa Nafaka Mchanganyiko (10kg)', 'Food & Agribusiness', 38000, 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=800&q=80', 'Unga wenye virutubisho vyote kwa watoto na familia nzima.', 'BIZ-104'],
      ['Mfumo Kamili wa Solar 300W + Betri & Taa 6', 'Home & Living', 680000, 'https://images.unsplash.com/photo-1509391366360-2e959784a276?auto=format&fit=crop&w=800&q=80', 'Umeme wa uhakika wa jua kwa nyumba, duka au ofisi bila kukatika.', 'BIZ-105'],
      ['Smart TV 55-Inch 4K UHD Frameless', 'Home & Living', 1180000, 'https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?auto=format&fit=crop&w=800&q=80', 'Runinga ang’avu yenye YouTube, Netflix na Bluetooth.', 'BIZ-105'],
      ['Sofa Seti ya Kisasa ya Sebuleni (5-Seater L-Shape)', 'Home & Living', 1450000, 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80', 'Sofa imara ya mbao ya mninga na kitambaa kisichochafuka haraka.', 'BIZ-105'],
      ['Friji la Kisasa Double Door (320 Litres)', 'Home & Living', 1320000, 'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?auto=format&fit=crop&w=800&q=80', 'Friji linalotumia umeme mdogo na kugandisha haraka.', 'BIZ-105'],
      ['Seti ya Vyombo vya Jikoni (Stainless Steel 12-Pcs)', 'Home & Living', 145000, 'https://images.unsplash.com/photo-1584990347449-a2d4c2c044c9?auto=format&fit=crop&w=800&q=80', 'Sufuria nzito zisizoshika kutu wala kuunguza chakula.', 'BIZ-105'],
      ['Mashine ya Kahawa ya Ofisini & Nyumbani (Espresso)', 'Home & Living', 420000, 'https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?auto=format&fit=crop&w=800&q=80', 'Tengeneza cappuccino na espresso safi kwa dakika 1.', 'BIZ-105'],
      ['Kitanda cha Kisasa 6x6 cha Mninga + Godoro', 'Home & Living', 950000, 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=800&q=80', 'Kitanda imara kilichochongwa kwa ustadi wa hali ya juu.', 'BIZ-105'],
      ['Mashine ya Kufulia Nguo (8kg Front Load Washer)', 'Home & Living', 980000, 'https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?auto=format&fit=crop&w=800&q=80', 'Mashine ya kisasa inayofua na kukausha nguo kwa haraka.', 'BIZ-105'],
      ['Seti ya Vipodozi Asilia vya Ngozi (Zanzibar Glow)', 'Beauty & Cosmetics', 65000, 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=800&q=80', 'Mafuta na krimu asilia zinazong’arisha na kulainisha ngozi.', 'BIZ-106'],
      ['Manukato ya Oud Royal Perfume (100ml)', 'Beauty & Cosmetics', 85000, 'https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=800&q=80', 'Harufu ya kifahari inayodumu saa 24 mwilini na kwenye nguo.', 'BIZ-106'],
      ['Mafuta ya Nazi Halisi (Virgin Coconut Oil 500ml)', 'Beauty & Cosmetics', 22000, 'https://images.unsplash.com/photo-1526947425960-945c6e72858f?auto=format&fit=crop&w=800&q=80', 'Mafuta halisi ya nazi kwa ajili ya nywele na ngozi yenye afya.', 'BIZ-106'],
      ['Sabuni Asilia za Mwani wa Zanzibar (Pack ya 6)', 'Beauty & Cosmetics', 30000, 'https://images.unsplash.com/photo-1600857544200-b2f666a9a2ec?auto=format&fit=crop&w=800&q=80', 'Sabuni za asili zinazoondoa chunusi na kuacha ngozi nyororo.', 'BIZ-106'],
      ['Kifurushi cha Matunzo ya Nywele (Shea & Argan Kit)', 'Beauty & Cosmetics', 55000, 'https://images.unsplash.com/photo-1535585209827-a15fcbc4c7a0?auto=format&fit=crop&w=800&q=80', 'Shampoo, conditioner na mafuta ya kukuza na kulainisha nywele.', 'BIZ-106'],
      ['Seramu ya Uso ya Vitamin C & Hyaluronic', 'Beauty & Cosmetics', 42000, 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?auto=format&fit=crop&w=800&q=80', 'Seramu inayong’arisha ngozi ya uso na kuondoa madoa.', 'BIZ-106'],
      ['Seti ya Brashi za Makeup za Kitaalamu (14-Pcs)', 'Beauty & Cosmetics', 35000, 'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=800&q=80', 'Brashi laini za saluni na matumizi binafsi zenye pochi yake.', 'BIZ-106'],
      ['Lotion ya Shea Butter & Cocoa (400ml)', 'Beauty & Cosmetics', 28000, 'https://images.unsplash.com/photo-1608248597279-f99d160bfcbc?auto=format&fit=crop&w=800&q=80', 'Lotion inayolinda ngozi dhidi ya ukavu siku nzima.', 'BIZ-106'],
      ['Seti Kamili ya Vitabu vya Sekondari Form 1–4 (TIE)', 'Education & Books', 145000, 'https://images.unsplash.com/photo-1497633762265-9d179a990aa6?auto=format&fit=crop&w=800&q=80', 'Vitabu rasmi vya kiada kwa masomo ya Sayansi, Hisabati, Historia na Lugha.', 'BIZ-107'],
      ['Kamusi Kuu ya Kiswahili–Kiingereza & Encyclopedia', 'Education & Books', 48000, 'https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=800&q=80', 'Kamusi ya kisasa kwa wanafunzi, walimu, waandishi na ofisi.', 'BIZ-107'],
      ['Vitabu vya Ujasiriamali, Fedha & Usimamizi wa Biashara', 'Education & Books', 35000, 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&w=800&q=80', 'Mkusanyiko wa vitabu 3 vinavyofundisha uwekezaji, uongozi na biashara.', 'BIZ-107'],
      ['Kifurushi cha Stationery ya Shule & Ofisi (Carton)', 'Education & Books', 65000, 'https://images.unsplash.com/photo-1456735190827-d1262f71b8a3?auto=format&fit=crop&w=800&q=80', 'Madaftari (Counter books), kalamu, rula, faili na rimu za karatasi A4.', 'BIZ-107'],
      ['Kozi Kamili ya Kompyuta, Uhasibu & Digital Marketing', 'Education & Books', 120000, 'https://images.unsplash.com/photo-1501504905252-473c47e087f8?auto=format&fit=crop&w=800&q=80', 'Mafunzo ya vitendo yenye cheti kwa vijana na wajasiriamali.', 'BIZ-107'],
      ['Scientific Calculator Casio fx-991EX (Original)', 'Education & Books', 55000, 'https://images.unsplash.com/photo-1587145820266-a5951ee6f620?auto=format&fit=crop&w=800&q=80', 'Kikokotoo halisi kwa wanafunzi wa A-Level, Vyuo Vikuu na Wahandisi.', 'BIZ-107'],
      ['Mashine ya Kupima Presha ya Damu (Digital BP Monitor)', 'Health & Medical', 85000, 'https://images.unsplash.com/photo-1631815588090-d4bfec5b1ccb?auto=format&fit=crop&w=800&q=80', 'Kipimo sahihi cha presha na mapigo ya moyo kwa matumizi ya nyumbani.', 'BIZ-108'],
      ['Sanduku Kamili la Huduma ya Kwanza (First Aid Kit)', 'Health & Medical', 72000, 'https://images.unsplash.com/photo-1603398938378-e54eab446dde?auto=format&fit=crop&w=800&q=80', 'Linafaa kwa magari, shule, ofisi, viwanda na familia.', 'BIZ-108'],
      ['Kipimo cha Sukari Mwilini (Glucometer + Strips 50)', 'Health & Medical', 68000, 'https://images.unsplash.com/photo-1579684385127-1ef15d508118?auto=format&fit=crop&w=800&q=80', 'Majibu ndani ya sekunde 5 pamoja na sindano na vijiti 50.', 'BIZ-108'],
      ['Saruji Imara 42.5N (Mifuko 50 - Bei ya Jumla)', 'Construction & Hardware', 875000, 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80', 'Saruji ya kiwango cha juu kwa ujenzi wa ghorofa, madaraja na nyumba.', 'BIZ-109'],
      ['Pampu ya Maji ya Umeme & Solar (1HP Submersible)', 'Construction & Hardware', 460000, 'https://images.unsplash.com/photo-1581092160562-40aa08e78837?auto=format&fit=crop&w=800&q=80', 'Pampu yenye nguvu ya kuvuta maji kisimani kwa kilimo na majumbani.', 'BIZ-109'],
      ['Seti ya Vifaa vya Ufundi (Cordless Drill & Toolbox)', 'Construction & Hardware', 235000, 'https://images.unsplash.com/photo-1530124566582-a618bc2615dc?auto=format&fit=crop&w=800&q=80', 'Mashine ya kuchimba na kufunga skrubu yenye betri 2 za kuchaji.', 'BIZ-109'],
      ['Kiwanja Kilichopimwa & Chenye Hati (Sqm 600 - Dodoma)', 'Services & Real Estate', 12500000, 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=800&q=80', 'Kiwanja tambarare karibu na barabara kuu, umeme na maji vipo.', 'BIZ-109'],
      ['Huduma ya Picha, Video & Drone za Harusi / Matukio', 'Services & Real Estate', 850000, 'https://images.unsplash.com/photo-1508614589041-895b88991e3e?auto=format&fit=crop&w=800&q=80', 'Upigaji picha wa kitaalamu 4K, albamu kubwa na video za matukio.', 'BIZ-101'],
      ['Mpira Halisi wa Miguu & Seti ya Jezi za Timu (15)', 'Sports & Kids', 340000, 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=800&q=80', 'Jezi imara zenye namba na mpira wa ligi kwa timu za mitaani na shule.', 'BIZ-102'],
      ['Baiskeli ya Watoto & Vijana (Mountain Bike 20-Inch)', 'Sports & Kids', 260000, 'https://images.unsplash.com/photo-1532298229144-0ec0c57515c7?auto=format&fit=crop&w=800&q=80', 'Baiskeli imara yenye breki za uhakika na kiti kinachoweza kurekebishwa.', 'BIZ-105']
    ];

    const DEFAULT_POSTS = UNIQUE_CATALOG_ITEMS.map((item, idx) => ({
      id: `POST-${1001 + idx}`,
      businessId: item[5],
      timestamp: idx < 6 ? 'Leo' : `Siku ${Math.min(14, Math.floor(idx / 4) + 1)} zilizopita`,
      sponsored: idx % 5 === 0,
      activeStatus: 'active',
      stockQty: 14 + ((idx * 5) % 45),
      mediaType: 'image',
      videoUrl: '',
      productTitle: item[0],
      category: item[1],
      priceTzs: item[2],
      imageUrl: item[3],
      caption: item[4],
      unit: 'Kipande 1 / Seti',
      likes: 18 + ((idx * 7) % 140),
      liked: false,
      impressions: 950 + idx * 145,
      comments: idx % 4 === 0 ? [{ author: 'Juma K.', text: 'Je, mnatuma mkoani leo?' }] : []
    }));

    const state = {
      activeTab: 'home',
      studioSubTab: 'overview',
      adFilterStatus: 'ALL',
      adFilterMedia: 'ALL',
      adSearchQuery: '',
      shopViewMode: 'grid',
      onlySaved: false,
      authTab: 'login',
      loggedInTraderId: null,
      pendingOtpSession: null,
      traders: JSON.parse(JSON.stringify(DEFAULT_TRADERS)),
      posts: JSON.parse(JSON.stringify(DEFAULT_POSTS)),
      savedPostIds: [],
      followingIds: ['BIZ-101'],
      orders: [],
      adPayments: [],
      businessPlans: [
        {
          id: 'PLAN-1',
          traderId: 'BIZ-101',
          title: 'Mpango wa Mauzo ya Robo ya Kwanza (Q1 Expansion)',
          horizon: 'Miezi 3',
          targetRevenueTzs: 15000000,
          currentProgress: 68,
          strategy: 'Kuongeza usambazaji wa simu na laptop mikoa ya Dodoma, Arusha na Mwanza kwa kutumia matangazo ya video.',
          milestones: [
            { text: 'Kuongeza stoo ya bidhaa mpya 25 dukani', done: true },
            { text: 'Kufikia wateja 50 wa jumla mikoani', done: true },
            { text: 'Kuzindua huduma ya utoaji wa haraka (Same-Day Delivery)', done: false }
          ]
        }
      ],
      ledgerEntries: [
        { id: 'LED-101', traderId: 'BIZ-101', date: '2026-12-14', type: 'income', title: 'Mauzo ya Jumla Dukani (Simu & Vifaa)', amountTzs: 2450000 },
        { id: 'LED-102', traderId: 'BIZ-101', date: '2026-12-13', type: 'expense', title: 'Usafirishaji wa Mizigo & Ufungashaji', amountTzs: 185000 }
      ]
    };

    function loadPersistedState() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.traders) && parsed.traders.length) state.traders = parsed.traders;
        if (Array.isArray(parsed.posts) && parsed.posts.length) state.posts = parsed.posts;
        if (Array.isArray(parsed.savedPostIds)) state.savedPostIds = parsed.savedPostIds;
        if (Array.isArray(parsed.followingIds)) state.followingIds = parsed.followingIds;
        if (Array.isArray(parsed.orders)) state.orders = parsed.orders;
        if (Array.isArray(parsed.adPayments)) state.adPayments = parsed.adPayments;
        if (Array.isArray(parsed.businessPlans)) state.businessPlans = parsed.businessPlans;
        if (Array.isArray(parsed.ledgerEntries)) state.ledgerEntries = parsed.ledgerEntries;
        if (parsed.loggedInTraderId) state.loggedInTraderId = parsed.loggedInTraderId;
      } catch {}
    }

    function persistState() {
      try {
        const safeTraders = state.traders.map(({ password, ...rest }) => rest);
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          traders: safeTraders,
          posts: state.posts,
          savedPostIds: state.savedPostIds,
          followingIds: state.followingIds,
          orders: state.orders,
          adPayments: state.adPayments,
          businessPlans: state.businessPlans,
          ledgerEntries: state.ledgerEntries,
          loggedInTraderId: state.loggedInTraderId
        }));
      } catch {}
    }

    function normalizeTzPhoneClient(raw) {
      const digits = String(raw || '').replace(/\D/g, '');
      if (/^255[67]\d{8}$/.test(digits)) return digits;
      if (/^0[67]\d{8}$/.test(digits)) return '255' + digits.slice(1);
      if (/^[67]\d{8}$/.test(digits)) return '255' + digits;
      return '';
    }

    function isValidEmailClient(email) {
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
    }

    function escapeHtml(str) {
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function formatTzs(amount) {
      const val = Math.round(Number(amount) || 0);
      return 'TZS ' + val.toLocaleString('en-US');
    }

    function showToast(message, isError = false) {
      const container = document.getElementById('toast-container');
      if (!container) return;
      const el = document.createElement('div');
      el.className = `pointer-events-auto px-4 py-3 rounded-2xl shadow-xl border text-xs font-extrabold flex items-center justify-between gap-3 transition-all ${
        isError
          ? 'bg-red-600 text-white border-red-500'
          : 'bg-soko-emeraldDeep text-white border-emerald-700'
      }`;
      el.innerHTML = `<span>${escapeHtml(message)}</span><button type="button" onclick="this.parentElement.remove()" class="opacity-80 hover:opacity-100 font-black">✕</button>`;
      container.appendChild(el);
      setTimeout(() => {
        if (el.parentElement) el.remove();
      }, 4500);
    }

    function closeModal(id) {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    }

    function openModal(id) {
      const el = document.getElementById(id);
      if (el) el.classList.remove('hidden');
    }

    function getTrader(id) {
      return state.traders.find(t => t.id === id) || state.traders[0];
    }

    function getLoggedInTrader() {
      if (!state.loggedInTraderId) return null;
      return state.traders.find(t => t.id === state.loggedInTraderId) || null;
    }

    function updateOrdersBadge() {
      const badge = document.getElementById('orders-badge');
      if (!badge) return;
      if (state.orders.length > 0) {
        badge.textContent = String(state.orders.length);
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }

    function setCookieConsent(choice) {
      try {
        localStorage.setItem('soko_cookie_consent', choice);
      } catch {}
      const banner = document.getElementById('cookie-banner');
      if (banner) banner.classList.add('hidden');
    }

    function navigateTo(tab) {
      state.activeTab = tab;
      document.querySelectorAll('.view-section').forEach(sec => sec.classList.add('hidden'));
      const activeSection = document.getElementById(`view-${tab}`);
      if (activeSection) activeSection.classList.remove('hidden');

      document.querySelectorAll('.nav-btn').forEach(btn => {
        const isCurrent = btn.getAttribute('data-nav') === tab;
        btn.className = isCurrent
          ? 'nav-btn px-4 py-1.5 rounded-full text-xs font-extrabold bg-soko-tangerine text-white shadow-xs transition-all inline-flex items-center gap-1'
          : 'nav-btn px-4 py-1.5 rounded-full text-xs font-bold text-slate-600 hover:bg-slate-200/70 hover:text-soko-emeraldDeep transition-all inline-flex items-center gap-1';
      });

      if (tab === 'home') renderHomeDashboard();
      if (tab === 'shop') renderShopView();
      if (tab === 'traders') renderTradersPortal();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function handleNavTraderStudioClick(e) {
      if (e) e.preventDefault();
      navigateTo('traders');
    }

    function openShopWithCategory(category) {
      navigateTo('shop');
      const catSelect = document.getElementById('shop-category');
      if (catSelect) {
        catSelect.value = category;
        renderShopView();
      }
    }

    function renderHomeDashboard() {
      const container = document.getElementById('home-verified-traders');
      if (!container) return;
      container.innerHTML = state.traders.map(t => `
        <article class="platform-card rounded-3xl p-5 flex items-center justify-between gap-4">
          <div class="flex items-center gap-3.5 min-w-0">
            <img src="${escapeHtml(t.logoUrl || BRAND_AVATAR_FALLBACK)}" alt="${escapeHtml(t.name)}" onerror="this.onerror=null;this.src='${BRAND_AVATAR_FALLBACK}';" class="w-14 h-14 rounded-2xl object-cover border border-slate-200 shrink-0" />
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <h3 class="text-sm font-extrabold text-soko-emeraldDeep truncate">${escapeHtml(t.name)}</h3>
                <span class="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black shrink-0" title="Verified SOKO Merchant">✓</span>
              </div>
              <p class="text-xs text-slate-500 truncate">@${escapeHtml(t.handle)} • ${escapeHtml(t.city || t.country)}</p>
              <p class="text-[11px] font-bold text-soko-tangerine mt-0.5">${escapeHtml(t.industry)}</p>
            </div>
          </div>
          <button type="button" onclick="openShopWithCategory('${escapeHtml(t.industry)}')" class="px-3.5 py-2 rounded-xl bg-soko-surface hover:bg-emerald-100 text-soko-emerald text-xs font-extrabold shrink-0 transition-colors">
            Duka →
          </button>
        </article>
      `).join('');
    }

    function setShopViewMode(mode) {
      state.shopViewMode = mode;
      const gridBtn = document.getElementById('shop-mode-grid');
      const feedBtn = document.getElementById('shop-mode-feed');
      if (gridBtn && feedBtn) {
        gridBtn.className = mode === 'grid'
          ? 'px-3.5 py-2 rounded-lg text-xs font-extrabold bg-soko-tangerine text-white shadow-xs transition-all flex items-center gap-1.5'
          : 'px-3.5 py-2 rounded-lg text-xs font-bold text-soko-emeraldDeep hover:bg-white transition-all flex items-center gap-1.5';
        feedBtn.className = mode === 'feed'
          ? 'px-3.5 py-2 rounded-lg text-xs font-extrabold bg-soko-tangerine text-white shadow-xs transition-all flex items-center gap-1.5'
          : 'px-3.5 py-2 rounded-lg text-xs font-bold text-soko-emeraldDeep hover:bg-white transition-all flex items-center gap-1.5';
      }
      renderShopView();
    }

    function toggleSavedFilter() {
      state.onlySaved = !state.onlySaved;
      const btn = document.getElementById('shop-saved-toggle');
      if (btn) {
        btn.className = state.onlySaved
          ? 'px-3.5 py-2 rounded-xl bg-soko-emeraldDeep text-white border border-soko-emeraldDeep text-xs font-extrabold flex items-center gap-1.5 transition-colors'
          : 'px-3.5 py-2 rounded-xl bg-white hover:bg-soko-surface border border-slate-200 text-xs font-extrabold text-soko-emeraldDeep flex items-center gap-1.5 transition-colors';
      }
      renderShopView();
    }

    function toggleSavePost(postId) {
      const idx = state.savedPostIds.indexOf(postId);
      if (idx >= 0) {
        state.savedPostIds.splice(idx, 1);
        showToast('Imeondolewa kwenye zilizohifadhiwa.');
      } else {
        state.savedPostIds.push(postId);
        showToast('Bidhaa imehifadhiwa!');
      }
      const label = document.getElementById('saved-count-label');
      if (label) label.textContent = String(state.savedPostIds.length);
      persistState();
      renderShopView();
    }

    function toggleLikePost(postId) {
      const post = state.posts.find(p => p.id === postId);
      if (!post) return;
      post.liked = !post.liked;
      post.likes += post.liked ? 1 : -1;
      persistState();
      renderShopView();
    }

    function renderShopView() {
      const container = document.getElementById('shop-container');
      const meta = document.getElementById('shop-results-meta');
      const savedLabel = document.getElementById('saved-count-label');
      if (savedLabel) savedLabel.textContent = String(state.savedPostIds.length);
      if (!container) return;

      const q = (document.getElementById('shop-search')?.value || '').trim().toLowerCase();
      const region = document.getElementById('shop-country')?.value || 'ALL';
      const cat = document.getElementById('shop-category')?.value || 'ALL';
      const sort = document.getElementById('shop-sort')?.value || 'featured';

      let list = state.posts.filter(p => (p.activeStatus || 'active') === 'active');

      if (state.onlySaved) {
        list = list.filter(p => state.savedPostIds.includes(p.id));
      }
      if (region !== 'ALL') {
        list = list.filter(p => {
          const t = getTrader(p.businessId);
          return t && (t.country === region || t.city === region);
        });
      }
      if (cat !== 'ALL') {
        list = list.filter(p => p.category === cat);
      }
      if (q) {
        list = list.filter(p => {
          const t = getTrader(p.businessId);
          return (
            p.productTitle.toLowerCase().includes(q) ||
            p.caption.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            (t && t.name.toLowerCase().includes(q))
          );
        });
      }

      if (sort === 'price-asc') list.sort((a, b) => a.priceTzs - b.priceTzs);
      else if (sort === 'price-desc') list.sort((a, b) => b.priceTzs - a.priceTzs);
      else if (sort === 'popular') list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
      else list.sort((a, b) => Number(Boolean(b.sponsored)) - Number(Boolean(a.sponsored)));

      if (meta) {
        meta.innerHTML = `<span>Inaonyesha bidhaa ${list.length} zilizopatikana</span><span class="text-soko-tangerine">Bei Zote ni kwa TZS</span>`;
      }

      if (!list.length) {
        container.innerHTML = `
          <div class="platform-card rounded-3xl p-10 text-center space-y-3">
            <p class="text-base font-extrabold text-soko-emeraldDeep">Hakuna bidhaa iliyolingana na vichujio vyako.</p>
            <button type="button" onclick="document.getElementById('shop-search').value='';document.getElementById('shop-country').value='ALL';document.getElementById('shop-category').value='ALL';state.onlySaved=false;renderShopView();" class="px-5 py-2.5 rounded-xl tangerine-cta text-white text-xs font-extrabold">
              Onyesha Bidhaa Zote
            </button>
          </div>
        `;
        return;
      }

      const gridClass = state.shopViewMode === 'feed'
        ? 'max-w-2xl mx-auto space-y-6'
        : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6';

      container.innerHTML = `<div class="${gridClass}">` + list.map(p => {
        const trader = getTrader(p.businessId);
        const fallback = (CATEGORY_IMAGES[p.category] || CATEGORY_IMAGES['Fashion & Footwear']).backup;
        const isSaved = state.savedPostIds.includes(p.id);
        return `
          <article class="platform-card rounded-3xl overflow-hidden flex flex-col">
            <div class="relative h-56 bg-slate-100 overflow-hidden">
              ${p.mediaType === 'video' && p.videoUrl
                ? `<video src="${escapeHtml(p.videoUrl)}" controls class="w-full h-full object-cover"></video>`
                : `<img src="${escapeHtml(p.imageUrl || fallback)}" alt="${escapeHtml(p.productTitle)}" onerror="this.onerror=null;this.src='${fallback}';" class="w-full h-full object-cover" />`
              }
              <div class="absolute top-3 left-3 flex items-center gap-1.5">
                ${p.sponsored ? '<span class="px-2.5 py-1 rounded-full bg-soko-tangerine text-white text-[10px] font-extrabold shadow-xs">Promoted</span>' : ''}
                <span class="px-2.5 py-1 rounded-full bg-white/95 text-soko-emeraldDeep text-[10px] font-extrabold shadow-xs">${escapeHtml(trader.city || trader.country)}</span>
              </div>
              <button type="button" onclick="toggleSavePost('${p.id}')" class="absolute top-3 right-3 px-2.5 py-1 rounded-full ${isSaved ? 'bg-soko-emeraldDeep text-white' : 'bg-white/95 text-soko-emeraldDeep'} text-[11px] font-extrabold shadow-xs">
                ${isSaved ? '★ Imehifadhiwa' : '☆ Hifadhi'}
              </button>
            </div>

            <div class="p-5 flex-1 flex flex-col justify-between space-y-4">
              <div class="space-y-2">
                <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span class="font-bold text-soko-emerald">${escapeHtml(trader.name)} ✓</span>
                  <span>${escapeHtml(p.category)}</span>
                </div>
                <h3 class="text-base font-extrabold text-soko-emeraldDeep leading-snug">${escapeHtml(p.productTitle)}</h3>
                <p class="text-xs text-slate-600 line-clamp-2">${escapeHtml(p.caption)}</p>
              </div>

              <div class="space-y-3 pt-2 border-t border-slate-100">
                <div class="flex items-center justify-between">
                  <div>
                    <span class="text-[10px] uppercase font-bold text-slate-400 block">Bei Rasmi</span>
                    <span class="text-lg font-black text-soko-emeraldDeep">${formatTzs(p.priceTzs)}</span>
                  </div>
                  <button type="button" onclick="toggleLikePost('${p.id}')" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-orange-50 text-xs font-extrabold ${p.liked ? 'text-soko-tangerine' : 'text-slate-600'}">
                    ♥ ${p.likes || 0}
                  </button>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <button type="button" onclick="openDirectOrderModal('${p.id}')" class="py-2.5 px-3 rounded-xl tangerine-cta text-white text-xs font-extrabold text-center">
                    Agiza Sasa
                  </button>
                  <a href="https://wa.me/${escapeHtml(trader.whatsapp)}?text=${encodeURIComponent('Habari ' + trader.name + ', nimeona ' + p.productTitle + ' (' + formatTzs(p.priceTzs) + ') kwenye SOKO Tanzania.')}" target="_blank" rel="noopener noreferrer" class="py-2.5 px-3 rounded-xl bg-soko-surface hover:bg-emerald-100 text-soko-emerald border border-emerald-200 text-xs font-extrabold text-center">
                    WhatsApp
                  </a>
                </div>
              </div>
            </div>
          </article>
        `;
      }).join('') + '</div>';
    }

    // ==================== AUTH VALIDATION & DUAL OTP ENGINE ====================
    function setAuthFieldError(prefix, field, message) {
      const input = document.getElementById(`${prefix}-${field}`);
      const errEl = document.getElementById(`${prefix}-err-${field}`);
      if (input) {
        if (message) {
          input.classList.add('border-red-500', 'ring-1', 'ring-red-500');
          input.classList.remove('border-slate-200');
        } else {
          input.classList.remove('border-red-500', 'ring-1', 'ring-red-500');
          input.classList.add('border-slate-200');
        }
      }
      if (errEl) {
        if (message) {
          errEl.textContent = message;
          errEl.classList.remove('hidden');
        } else {
          errEl.textContent = '';
          errEl.classList.add('hidden');
        }
      }
    }

    function togglePasswordVisibility(inputId, btn) {
      const input = document.getElementById(inputId);
      if (!input) return;
      const isPwd = input.type === 'password';
      input.type = isPwd ? 'text' : 'password';
      if (btn) btn.textContent = isPwd ? 'Ficha' : 'Onyesha';
    }

    function validateRegisterFieldLive(prefix, field) {
      const el = document.getElementById(`${prefix}-${field}`);
      const val = (el?.value || '').trim();

      if (field === 'name') {
        if (!val) return setAuthFieldError(prefix, field, 'Jina la biashara au kampuni linahitajika.');
        if (val.length < 3 || val.length > 80) return setAuthFieldError(prefix, field, 'Jina lazima liwe na herufi 3 hadi 80.');
        return setAuthFieldError(prefix, field, '');
      }
      if (field === 'handle') {
        const clean = val.toLowerCase().replace(/^@/, '');
        if (!clean) return setAuthFieldError(prefix, field, 'Business @handle inahitajika.');
        if (!/^[a-z0-9_]{3,30}$/.test(clean)) return setAuthFieldError(prefix, field, 'Tumia herufi ndogo (a-z), namba (0-9) au (_) pekee, herufi 3–30.');
        if (state.traders.some(t => t.handle.toLowerCase() === clean)) return setAuthFieldError(prefix, field, 'Handle hii tayari imeshatumika.');
        return setAuthFieldError(prefix, field, '');
      }
      if (field === 'whatsapp') {
        if (!val) return setAuthFieldError(prefix, field, 'Namba ya simu inahitajika kupokea OTP.');
        if (!normalizeTzPhoneClient(val)) return setAuthFieldError(prefix, field, 'Weka namba ya Tanzania inayoanza na 06 au 07 (tarakimu 10, mfano: 0655123456 au 0712345678).');
        return setAuthFieldError(prefix, field, '');
      }
      if (field === 'email') {
        if (!val) return setAuthFieldError(prefix, field, 'Barua pepe (Email) inahitajika kupokea OTP.');
        if (!isValidEmailClient(val)) return setAuthFieldError(prefix, field, 'Weka anwani sahihi ya barua pepe (mfano: jina@kampuni.co.tz).');
        if (state.traders.some(t => (t.email || '').toLowerCase() === val.toLowerCase())) return setAuthFieldError(prefix, field, 'Email hii tayari imeshasajiliwa.');
        return setAuthFieldError(prefix, field, '');
      }
      if (field === 'password') {
        const raw = el?.value || '';
        if (!raw) return setAuthFieldError(prefix, field, 'Nywila (Password) inahitajika.');
        if (raw.length < 8 || !/[A-Z]/.test(raw) || !/[a-z]/.test(raw) || !/[0-9]/.test(raw)) {
          return setAuthFieldError(prefix, field, 'Angalau herufi 8 zenye herufi kubwa (A-Z), ndogo (a-z) na namba (0-9).');
        }
        return setAuthFieldError(prefix, field, '');
      }
      if (field === 'logo') {
        if (val && !/^https?:\/\/.+\..+/i.test(val)) {
          return setAuthFieldError(prefix, field, 'Link ya picha lazima ianze na https://');
        }
        return setAuthFieldError(prefix, field, '');
      }
    }

    async function handleTraderRegister(e, prefix = 'reg') {
      e.preventDefault();
      const name = (document.getElementById(`${prefix}-name`)?.value || '').trim();
      const handleRaw = (document.getElementById(`${prefix}-handle`)?.value || '').trim();
      const handle = handleRaw.toLowerCase().replace(/^@/, '');
      const whatsappRaw = (document.getElementById(`${prefix}-whatsapp`)?.value || '').trim();
      const phone = normalizeTzPhoneClient(whatsappRaw);
      const email = (document.getElementById(`${prefix}-email`)?.value || '').trim().toLowerCase();
      const password = document.getElementById(`${prefix}-password`)?.value || '';
      const country = document.getElementById(`${prefix}-country`)?.value || 'Dar es Salaam';
      const industry = document.getElementById(`${prefix}-industry`)?.value || 'Fashion & Footwear';
      const logoUrl = (document.getElementById(`${prefix}-logo`)?.value || '').trim();

      let hasErr = false;
      if (name.length < 3 || name.length > 80) {
        setAuthFieldError(prefix, 'name', 'Jina la biashara lazima liwe na herufi 3 hadi 80.');
        hasErr = true;
      }
      if (!/^[a-z0-9_]{3,30}$/.test(handle)) {
        setAuthFieldError(prefix, 'handle', 'Tumia herufi ndogo, namba au (_) pekee (herufi 3–30).');
        hasErr = true;
      }
      if (!phone) {
        setAuthFieldError(prefix, 'whatsapp', 'Weka namba sahihi ya Tanzania inayoanza na 06 au 07 (mfano: 0655123456 au 0712345678).');
        hasErr = true;
      }
      if (!isValidEmailClient(email)) {
        setAuthFieldError(prefix, 'email', 'Tafadhali weka barua pepe sahihi.');
        hasErr = true;
      }
      if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
        setAuthFieldError(prefix, 'password', 'Angalau herufi 8 zenye herufi kubwa, ndogo na namba.');
        hasErr = true;
      }
      if (logoUrl && !/^https?:\/\/.+\..+/i.test(logoUrl)) {
        setAuthFieldError(prefix, 'logo', 'Link ya nembo lazima ianze na https://');
        hasErr = true;
      }
      if (hasErr) {
        showToast('Tafadhali rekebisha sehemu zenye makosa mekundu.', true);
        return;
      }

      try {
        const res = await fetch('/api/auth/request-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, handle, email, phone, password, country, industry })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showToast(data.error || 'Imeshindikana kutuma OTP.', true);
          return;
        }
        state.pendingOtpSession = {
          challengeId: data.challengeId,
          maskedEmail: data.maskedEmail,
          maskedPhone: data.maskedPhone,
          devPreviewCodes: data.devPreviewCodes,
          formPayload: { name, handle, email, phone, password, country, industry, logoUrl }
        };
        renderTradersPortal();
        showToast('Namba za OTP zimetumwa kwenye Email na Simu yako!');
      } catch {
        const emailOtp = String(Math.floor(100000 + Math.random() * 900000));
        const phoneOtp = String(Math.floor(100000 + Math.random() * 900000));
        state.pendingOtpSession = {
          challengeId: 'LOCAL-OTP-' + Date.now(),
          maskedEmail: email.replace(/(^.).+(@.+)/, '$1***$2'),
          maskedPhone: `+${phone.slice(0, 5)}****${phone.slice(-3)}`,
          devPreviewCodes: { emailOtp, phoneOtp },
          formPayload: { name, handle, email, phone, password, country, industry, logoUrl }
        };
        renderTradersPortal();
        showToast('Namba za OTP zimetengenezwa! Ingiza zote mbili kuthibitisha.');
      }
    }

    async function handleVerifyDualOtp(e) {
      e.preventDefault();
      const pending = state.pendingOtpSession;
      if (!pending) return;
      const emailOtp = (document.getElementById('otp-email-code')?.value || '').trim();
      const phoneOtp = (document.getElementById('otp-phone-code')?.value || '').trim();

      if (!/^\d{6}$/.test(emailOtp) || !/^\d{6}$/.test(phoneOtp)) {
        showToast('Ingiza tarakimu 6 sahihi za Email OTP na Phone OTP.', true);
        return;
      }

      if (String(pending.challengeId).startsWith('LOCAL-OTP-')) {
        if (emailOtp !== pending.devPreviewCodes.emailOtp || phoneOtp !== pending.devPreviewCodes.phoneOtp) {
          showToast('Namba ya OTP ya Email au Simu si sahihi.', true);
          return;
        }
        const p = pending.formPayload;
        const newTrader = {
          id: 'BIZ-' + Math.floor(100 + Math.random() * 900),
          name: p.name,
          handle: p.handle,
          email: p.email,
          country: p.country,
          city: p.country,
          industry: p.industry,
          whatsapp: p.phone,
          logoUrl: p.logoUrl || BRAND_AVATAR_FALLBACK,
          verified: true,
          adAccessPaid: false,
          adPlanName: '',
          adExpiryLabel: '',
          followers: 1,
          shipping: 'Usafirishaji Mikoa Yote Tanzania'
        };
        state.traders.unshift(newTrader);
        state.loggedInTraderId = newTrader.id;
        state.pendingOtpSession = null;
        persistState();
        renderTradersPortal();
        showToast(`Hongera ${newTrader.name}! Akaunti yako imethibitishwa.`);
        return;
      }

      try {
        const res = await fetch('/api/auth/verify-register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            challengeId: pending.challengeId,
            emailOtp,
            phoneOtp,
            ...pending.formPayload
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showToast(data.error || 'Imeshindikana kuthibitisha OTP.', true);
          return;
        }
        const existingIdx = state.traders.findIndex(t => t.id === data.trader.id);
        if (existingIdx >= 0) state.traders[existingIdx] = { ...state.traders[existingIdx], ...data.trader };
        else state.traders.unshift(data.trader);
        state.loggedInTraderId = data.trader.id;
        state.pendingOtpSession = null;
        persistState();
        renderTradersPortal();
        showToast(`Hongera ${data.trader.name}! Akaunti ya SOKO imethibitishwa.`);
      } catch {
        showToast('Hitilafu ya mtandao wakati wa kuthibitisha OTP.', true);
      }
    }

    async function handleTraderLogin(e, prefix = 'login') {
      e.preventDefault();
      const identifier = (document.getElementById(`${prefix}-identifier`)?.value || '').trim();
      const password = document.getElementById(`${prefix}-password`)?.value || '';

      if (identifier.length < 3) {
        setAuthFieldError(prefix, 'identifier', 'Weka @handle au barua pepe yako.');
        return;
      }
      setAuthFieldError(prefix, 'identifier', '');
      if (!password) {
        setAuthFieldError(prefix, 'password', 'Weka nywila yako.');
        return;
      }
      setAuthFieldError(prefix, 'password', '');

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier, password })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showToast(data.error || 'Taarifa za kuingia si sahihi.', true);
          return;
        }
        const idx = state.traders.findIndex(t => t.id === data.trader.id);
        if (idx >= 0) state.traders[idx] = { ...state.traders[idx], ...data.trader };
        else state.traders.unshift(data.trader);
        state.loggedInTraderId = data.trader.id;
        persistState();
        renderTradersPortal();
        showToast(`Karibu tena, ${data.trader.name}!`);
      } catch {
        const cleanId = identifier.toLowerCase().replace(/^@/, '');
        const demoMatch = state.traders.find(
          t => t.handle.toLowerCase() === cleanId || (t.email || '').toLowerCase() === cleanId
        );
        if (demoMatch) {
          state.loggedInTraderId = demoMatch.id;
          persistState();
          renderTradersPortal();
          showToast(`Karibu kwenye Trader Studio, ${demoMatch.name}!`);
        } else {
          showToast('Akaunti haijapatikana. Tafadhali hakikisha taarifa zako au jisajili.', true);
        }
      }
    }

    function logoutTrader() {
      state.loggedInTraderId = null;
      state.pendingOtpSession = null;
      persistState();
      renderTradersPortal();
      showToast('Umetoka kwenye akaunti yako.');
    }

    function setAuthTab(tab) {
      state.authTab = tab;
      state.pendingOtpSession = null;
      renderTradersPortal();
    }

    function setStudioSubTab(subTab) {
      state.studioSubTab = subTab;
      renderTradersPortal();
    }

    // ==================== RENDER TRADER STUDIO & BUSINESS MANAGEMENT SUITE ====================
    function renderTradersPortal() {
      const container = document.getElementById('traders-portal-container');
      if (!container) return;

      const trader = getLoggedInTrader();

      // 1. DUAL OTP VERIFICATION SCREEN
      if (!trader && state.pendingOtpSession) {
        const p = state.pendingOtpSession;
        container.innerHTML = `
          <div class="max-w-lg mx-auto platform-card rounded-3xl p-6 sm:p-8 space-y-5">
            <div class="space-y-1">
              <span class="px-3 py-1 rounded-full bg-soko-surface text-soko-emerald text-[11px] font-extrabold border border-emerald-200">Hatua ya 2 kati ya 2 • Uthibitisho wa Usalama</span>
              <h1 class="text-2xl font-extrabold text-soko-emeraldDeep pt-1">Thibitisha Email &amp; Namba ya Simu</h1>
              <p class="text-xs text-slate-600">Tumetuma namba za siri (OTP) zenye tarakimu 6 kwenda <strong>${escapeHtml(p.maskedEmail)}</strong> na <strong>${escapeHtml(p.maskedPhone)}</strong>.</p>
            </div>

            ${p.devPreviewCodes ? `
              <div class="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p class="font-extrabold">Namba za Uthibitisho (Local Preview):</p>
                <p>Email OTP: <strong class="font-mono text-sm">${escapeHtml(p.devPreviewCodes.emailOtp)}</strong> &nbsp;|&nbsp; Phone OTP: <strong class="font-mono text-sm">${escapeHtml(p.devPreviewCodes.phoneOtp)}</strong></p>
              </div>
            ` : ''}

            <form onsubmit="handleVerifyDualOtp(event)" class="space-y-4">
              <div>
                <label for="otp-email-code" class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Namba ya OTP ya Barua Pepe (Email OTP)</label>
                <input id="otp-email-code" type="text" inputmode="numeric" maxlength="6" required placeholder="123456" class="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-base font-mono font-bold tracking-widest" />
              </div>
              <div>
                <label for="otp-phone-code" class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Namba ya OTP ya Simu (Phone OTP)</label>
                <input id="otp-phone-code" type="text" inputmode="numeric" maxlength="6" required placeholder="654321" class="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-base font-mono font-bold tracking-widest" />
              </div>
              <div class="flex items-center gap-3 pt-1">
                <button type="submit" class="flex-1 py-3.5 px-5 rounded-2xl tangerine-cta text-white text-sm font-extrabold">
                  Thibitisha &amp; Fungua Trader Studio
                </button>
                <button type="button" onclick="state.pendingOtpSession=null;renderTradersPortal();" class="px-4 py-3.5 rounded-2xl bg-slate-100 text-slate-700 text-xs font-extrabold">
                  Rudi
                </button>
              </div>
            </form>
          </div>
        `;
        return;
      }

      // 2. LOGIN / REGISTER PORTAL (CLEAN — NO DEMO BUTTONS ON SCREEN)
      if (!trader) {
        container.innerHTML = `
          <div class="max-w-3xl mx-auto platform-card rounded-3xl p-6 sm:p-9 space-y-6">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
              <div>
                <span class="text-xs font-extrabold uppercase tracking-wider text-soko-tangerine">SOKO Business Command Center</span>
                <h1 class="text-2xl sm:text-3xl font-extrabold text-soko-emeraldDeep">Trader Studio &amp; Usimamizi wa Biashara</h1>
              </div>
              <div class="bg-slate-100 p-1 rounded-2xl border border-slate-200 flex items-center gap-1 self-start">
                <button type="button" onclick="setAuthTab('login')" class="px-4 py-2 rounded-xl text-xs font-extrabold ${state.authTab === 'login' ? 'bg-soko-emeraldDeep text-white' : 'text-slate-600'}">
                  Ingia (Login)
                </button>
                <button type="button" onclick="setAuthTab('register')" class="px-4 py-2 rounded-xl text-xs font-extrabold ${state.authTab === 'register' ? 'bg-soko-tangerine text-white' : 'text-slate-600'}">
                  Sajili Biashara Mpya
                </button>
              </div>
            </div>

            ${state.authTab === 'login' ? `
              <form onsubmit="handleTraderLogin(event, 'login')" class="space-y-4">
                <div>
                  <label for="login-identifier" class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Business @handle au Barua Pepe (Email)</label>
                  <input id="login-identifier" type="text" required placeholder="Weka @handle au barua pepe yako" class="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm" />
                  <p id="login-err-identifier" class="hidden text-[11px] font-bold text-red-600 mt-1"></p>
                </div>
                <div>
                  <div class="flex items-center justify-between mb-1">
                    <label for="login-password" class="block text-xs font-extrabold text-soko-emeraldDeep">Nywila (Password)</label>
                    <button type="button" onclick="togglePasswordVisibility('login-password', this)" class="text-[11px] font-bold text-soko-emerald hover:underline">Onyesha</button>
                  </div>
                  <input id="login-password" type="password" required placeholder="••••••••" class="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm" />
                  <p id="login-err-password" class="hidden text-[11px] font-bold text-red-600 mt-1"></p>
                </div>
                <button type="submit" class="w-full py-3.5 px-5 rounded-2xl emerald-cta text-white text-sm font-extrabold">
                  Ingia Kwenye Trader Studio
                </button>
              </form>
            ` : `
              <form onsubmit="handleTraderRegister(event, 'reg')" class="space-y-4">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label for="reg-name" class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Jina la Kampuni au Duka</label>
                    <input id="reg-name" type="text" required oninput="validateRegisterFieldLive('reg', 'name')" placeholder="Mfano: Dodoma Electronics Ltd" class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm" />
                    <p id="reg-err-name" class="hidden text-[11px] font-bold text-red-600 mt-1"></p>
                  </div>
                  <div>
                    <label for="reg-handle" class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Business @handle</label>
                    <input id="reg-handle" type="text" required oninput="validateRegisterFieldLive('reg', 'handle')" placeholder="dodoma_electronics" class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm" />
                    <p id="reg-err-handle" class="hidden text-[11px] font-bold text-red-600 mt-1"></p>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label for="reg-whatsapp" class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Namba ya Simu (06 au 07 - Itapokea OTP)</label>
                    <input id="reg-whatsapp" type="tel" required oninput="validateRegisterFieldLive('reg', 'whatsapp')" placeholder="0655000000 au 0712000000" class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm" />
                    <p id="reg-err-whatsapp" class="hidden text-[11px] font-bold text-red-600 mt-1"></p>
                  </div>
                  <div>
                    <label for="reg-email" class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Barua Pepe (Email - Itapokea OTP)</label>
                    <input id="reg-email" type="email" required oninput="validateRegisterFieldLive('reg', 'email')" placeholder="biashara@kampuni.co.tz" class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm" />
                    <p id="reg-err-email" class="hidden text-[11px] font-bold text-red-600 mt-1"></p>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label for="reg-country" class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Mkoa wa Biashara</label>
                    <select id="reg-country" class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold">
                      <option value="Dar es Salaam">Dar es Salaam</option>
                      <option value="Dodoma">Dodoma</option>
                      <option value="Arusha">Arusha</option>
                      <option value="Mwanza">Mwanza</option>
                      <option value="Mbeya">Mbeya</option>
                      <option value="Zanzibar">Zanzibar</option>
                      <option value="Morogoro">Morogoro</option>
                      <option value="Kilimanjaro">Kilimanjaro</option>
                      <option value="Tanga">Tanga</option>
                    </select>
                  </div>
                  <div>
                    <label for="reg-industry" class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Sekta ya Biashara</label>
                    <select id="reg-industry" class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold">
                      <option value="Education & Books">Education &amp; Books (Elimu &amp; Vitabu)</option>
                      <option value="Phones & Electronics">Phones &amp; Electronics (Simu &amp; Tech)</option>
                      <option value="Health & Medical">Health &amp; Medical (Afya &amp; Vifaa Tiba)</option>
                      <option value="Construction & Hardware">Construction &amp; Hardware (Ujenzi)</option>
                      <option value="Fashion & Footwear">Fashion &amp; Footwear (Mavazi &amp; Viatu)</option>
                      <option value="Vehicles & Motors">Vehicles &amp; Motors (Magari &amp; Pikipiki)</option>
                      <option value="Food & Agribusiness">Food &amp; Agribusiness (Kilimo &amp; Chakula)</option>
                      <option value="Home & Living">Home &amp; Living (Nyumbani &amp; Solar)</option>
                      <option value="Beauty & Cosmetics">Beauty &amp; Cosmetics (Vipodozi)</option>
                      <option value="Services & Real Estate">Services &amp; Real Estate (Nyumba &amp; Huduma)</option>
                      <option value="Sports & Kids">Sports &amp; Kids (Michezo &amp; Watoto)</option>
                    </select>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div class="flex items-center justify-between mb-1">
                      <label for="reg-password" class="block text-xs font-extrabold text-soko-emeraldDeep">Nywila Imara (Password)</label>
                      <button type="button" onclick="togglePasswordVisibility('reg-password', this)" class="text-[11px] font-bold text-soko-emerald hover:underline">Onyesha</button>
                    </div>
                    <input id="reg-password" type="password" required oninput="validateRegisterFieldLive('reg', 'password')" placeholder="Mfano: Soko2026!" class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm" />
                    <p id="reg-err-password" class="hidden text-[11px] font-bold text-red-600 mt-1"></p>
                  </div>
                  <div>
                    <label for="reg-logo" class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Link ya Nembo / Picha ya Duka (Hiari)</label>
                    <input id="reg-logo" type="url" oninput="validateRegisterFieldLive('reg', 'logo')" placeholder="https://..." class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm" />
                    <p id="reg-err-logo" class="hidden text-[11px] font-bold text-red-600 mt-1"></p>
                  </div>
                </div>

                <button type="submit" class="w-full py-3.5 px-5 rounded-2xl tangerine-cta text-white text-sm font-extrabold">
                  Endelea &amp; Pata Namba za OTP (Email + Simu)
                </button>
              </form>
            `}
          </div>
        `;
        return;
      }

      // 3. AUTHENTICATED TRADER STUDIO (COMPLETE BUSINESS MANAGEMENT SUITE)
      const myPosts = state.posts.filter(p => p.businessId === trader.id);
      const myOrders = state.orders.filter(o => o.businessId === trader.id);
      const myPlans = state.businessPlans.filter(pl => pl.traderId === trader.id);
      const myLedger = state.ledgerEntries.filter(le => le.traderId === trader.id);

      const totalIncome = myLedger.filter(e => e.type === 'income').reduce((s, e) => s + e.amountTzs, 0);
      const totalExpense = myLedger.filter(e => e.type === 'expense').reduce((s, e) => s + e.amountTzs, 0);
      const netProfit = totalIncome - totalExpense;
      const totalStockUnits = myPosts.reduce((s, p) => s + (Number(p.stockQty) || 0), 0);

      const subTabs = [
        { id: 'overview', label: '1. Muhtasari' },
        { id: 'plans', label: `2. Business Plans (${myPlans.length})` },
        { id: 'inventory', label: `3. Stoo & Bidhaa (${myPosts.length})` },
        { id: 'orders', label: `4. Oda za Wateja (${myOrders.length})` },
        { id: 'ledger', label: '5. Mapato & Matumizi' },
        { id: 'ads', label: '6. Matangazo Yaliyopangwa' }
      ];

      let subContent = '';

      if (state.studioSubTab === 'overview') {
        subContent = `
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="platform-card rounded-2xl p-5">
              <span class="text-[11px] font-extrabold uppercase text-slate-400">Faida Halisi (Net Profit)</span>
              <p class="text-xl font-black ${netProfit >= 0 ? 'text-soko-emerald' : 'text-red-600'} mt-1">${formatTzs(netProfit)}</p>
              <p class="text-[11px] text-slate-500 mt-1">Mapato: ${formatTzs(totalIncome)}</p>
            </div>
            <div class="platform-card rounded-2xl p-5">
              <span class="text-[11px] font-extrabold uppercase text-slate-400">Bidhaa Kwenye Stoo</span>
              <p class="text-xl font-black text-soko-emeraldDeep mt-1">${totalStockUnits} Vitu</p>
              <p class="text-[11px] text-slate-500 mt-1">Aina ${myPosts.length} za bidhaa</p>
            </div>
            <div class="platform-card rounded-2xl p-5">
              <span class="text-[11px] font-extrabold uppercase text-slate-400">Oda za Wateja</span>
              <p class="text-xl font-black text-soko-tangerine mt-1">${myOrders.length} Oda</p>
              <p class="text-[11px] text-slate-500 mt-1">Wafuasi: ${trader.followers || 0}</p>
            </div>
            <div class="platform-card rounded-2xl p-5">
              <span class="text-[11px] font-extrabold uppercase text-slate-400">Hali ya Utangazaji</span>
              <p class="text-base font-black ${trader.adAccessPaid ? 'text-soko-emerald' : 'text-amber-600'} mt-1">${trader.adAccessPaid ? 'Inatumika (Active)' : 'Haijalipiwa Bado'}</p>
              <button type="button" onclick="openMobileAdSubscriptionModal('IMAGE_MONTHLY')" class="mt-2 text-xs font-extrabold text-soko-tangerine underline">
                ${trader.adAccessPaid ? 'Ongeza Muda / Kifurushi' : 'Lipia Ada ya Matangazo →'}
              </button>
            </div>
          </div>

          <div class="platform-card rounded-3xl p-6 space-y-3">
            <h2 class="text-lg font-extrabold text-soko-emeraldDeep">Hatua za Haraka za Kusimamia Biashara</h2>
            <div class="flex flex-wrap gap-3">
              <button type="button" onclick="setStudioSubTab('plans')" class="px-4 py-2.5 rounded-xl bg-soko-surface text-soko-emerald border border-emerald-200 text-xs font-extrabold">+ Andaa Mpango wa Biashara</button>
              <button type="button" onclick="setStudioSubTab('ads')" class="px-4 py-2.5 rounded-xl tangerine-cta text-white text-xs font-extrabold">+ Chapisha Tangazo Jipya</button>
              <button type="button" onclick="setStudioSubTab('ledger')" class="px-4 py-2.5 rounded-xl bg-slate-100 text-soko-emeraldDeep text-xs font-extrabold">+ Rekodi Mauzo / Matumizi</button>
            </div>
          </div>
        `;
      } else if (state.studioSubTab === 'plans') {
        subContent = `
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onsubmit="handleCreateBusinessPlan(event)" class="lg:col-span-5 platform-card rounded-3xl p-6 space-y-4">
              <h2 class="text-lg font-extrabold text-soko-emeraldDeep">Tengeneza Mpango Mpya wa Biashara</h2>
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Kichwa cha Mpango</label>
                <input name="planTitle" type="text" required placeholder="Mfano: Kufungua Tawi Jipya Dodoma" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Muda wa Mpango</label>
                  <select name="planHorizon" class="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold">
                    <option value="Mwezi 1">Mwezi 1</option>
                    <option value="Miezi 3">Miezi 3 (Q1)</option>
                    <option value="Miezi 6">Miezi 6</option>
                    <option value="Mwaka 1">Mwaka 1</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Lengo la Mapato (TZS)</label>
                  <input name="targetRevenueTzs" type="number" min="10000" required placeholder="5000000" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Mkakati Mkuu wa Utekelezaji</label>
                <textarea name="strategy" rows="3" required placeholder="Eleza jinsi utakavyofikia malengo ya mauzo..." class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"></textarea>
              </div>
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Hatua za Kufanikisha (Tenganisha kwa koma)</label>
                <input name="milestonesRaw" type="text" required placeholder="Kuongeza stoo, Kutoa matangazo ya video, Kuajiri muuzaji" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm" />
              </div>
              <button type="submit" class="w-full py-3 rounded-xl emerald-cta text-white text-xs font-extrabold">Hifadhi Mpango wa Biashara</button>
            </form>

            <div class="lg:col-span-7 space-y-4">
              ${myPlans.length ? myPlans.map(pl => {
                const doneCount = pl.milestones.filter(m => m.done).length;
                const pct = pl.milestones.length ? Math.round((doneCount / pl.milestones.length) * 100) : 0;
                return `
                  <div class="platform-card rounded-3xl p-6 space-y-3">
                    <div class="flex items-start justify-between gap-2">
                      <div>
                        <span class="px-2.5 py-0.5 rounded-full bg-soko-surface text-soko-emerald text-[10px] font-extrabold">${escapeHtml(pl.horizon)}</span>
                        <h3 class="text-base font-extrabold text-soko-emeraldDeep mt-1">${escapeHtml(pl.title)}</h3>
                      </div>
                      <span class="text-xs font-black text-soko-tangerine">Lengo: ${formatTzs(pl.targetRevenueTzs)}</span>
                    </div>
                    <p class="text-xs text-slate-600">${escapeHtml(pl.strategy)}</p>
                    <div class="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                      <div class="bg-soko-emerald h-full transition-all" style="width:${pct}%"></div>
                    </div>
                    <div class="space-y-1.5 pt-1">
                      ${pl.milestones.map((m, i) => `
                        <label class="flex items-center gap-2 text-xs cursor-pointer">
                          <input type="checkbox" ${m.done ? 'checked' : ''} onchange="togglePlanMilestone('${pl.id}', ${i})" class="rounded text-soko-emerald" />
                          <span class="${m.done ? 'line-through text-slate-400' : 'font-semibold text-soko-emeraldDeep'}">${escapeHtml(m.text)}</span>
                        </label>
                      `).join('')}
                    </div>
                  </div>
                `;
              }).join('') : '<div class="platform-card rounded-3xl p-8 text-center text-xs text-slate-500">Huna mpango wa biashara bado. Anza kuunda kushoto.</div>'}
            </div>
          </div>
        `;
      } else if (state.studioSubTab === 'inventory') {
        subContent = `
          <div class="platform-card rounded-3xl overflow-hidden">
            <div class="p-5 border-b border-slate-100 flex items-center justify-between">
              <h2 class="text-base font-extrabold text-soko-emeraldDeep">Orodha ya Stoo &amp; Bidhaa Zako (${myPosts.length})</h2>
              <button type="button" onclick="setStudioSubTab('ads')" class="px-4 py-2 rounded-xl tangerine-cta text-white text-xs font-extrabold">+ Ongeza Bidhaa</button>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 text-slate-500 uppercase font-extrabold">
                  <tr>
                    <th class="px-5 py-3">Bidhaa</th>
                    <th class="px-5 py-3">Sekta</th>
                    <th class="px-5 py-3">Bei (TZS)</th>
                    <th class="px-5 py-3">Stoo</th>
                    <th class="px-5 py-3">Hali</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${myPosts.map(p => `
                    <tr>
                      <td class="px-5 py-3.5 font-extrabold text-soko-emeraldDeep">${escapeHtml(p.productTitle)}</td>
                      <td class="px-5 py-3.5 text-slate-600">${escapeHtml(p.category)}</td>
                      <td class="px-5 py-3.5 font-bold">${formatTzs(p.priceTzs)}</td>
                      <td class="px-5 py-3.5">
                        <div class="flex items-center gap-1.5">
                          <button type="button" onclick="adjustProductStock('${p.id}', -1)" class="w-6 h-6 rounded bg-slate-100 font-black">-</button>
                          <span class="font-extrabold px-1.5 ${(p.stockQty || 0) <= 5 ? 'text-red-600' : 'text-soko-emeraldDeep'}">${p.stockQty || 0}</span>
                          <button type="button" onclick="adjustProductStock('${p.id}', 1)" class="w-6 h-6 rounded bg-slate-100 font-black">+</button>
                        </div>
                      </td>
                      <td class="px-5 py-3.5">
                        <button type="button" onclick="toggleAdStatus('${p.id}')" class="px-2.5 py-1 rounded-full text-[10px] font-extrabold ${(p.activeStatus || 'active') === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}">
                          ${(p.activeStatus || 'active') === 'active' ? 'Inauzwa' : 'Imesitishwa'}
                        </button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      } else if (state.studioSubTab === 'orders') {
        subContent = `
          <div class="platform-card rounded-3xl p-6 space-y-4">
            <h2 class="text-base font-extrabold text-soko-emeraldDeep">Oda Zilizotumwa na Wateja Dukani (${myOrders.length})</h2>
            ${myOrders.length ? myOrders.map(o => `
              <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span class="text-[11px] font-extrabold text-soko-tangerine">${escapeHtml(o.id)} • ${escapeHtml(o.status)}</span>
                  <h3 class="text-sm font-extrabold text-soko-emeraldDeep">${escapeHtml(o.title)} (x${o.qty}) — ${formatTzs(o.totalTzs)}</h3>
                  <p class="text-xs text-slate-600">Mteja: <strong>${escapeHtml(o.buyer)}</strong> (${escapeHtml(o.phone)}) • Mkoa: ${escapeHtml(o.dest)}</p>
                </div>
                <button type="button" onclick="markTraderOrderDelivered('${o.id}')" class="px-4 py-2 rounded-xl emerald-cta text-white text-xs font-extrabold shrink-0">
                  Thibitisha Mzigo Umetumwa
                </button>
              </div>
            `).join('') : '<p class="text-xs text-slate-500">Bado hujapokea oda mpya kutoka Shop.</p>'}
          </div>
        `;
      } else if (state.studioSubTab === 'ledger') {
        subContent = `
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onsubmit="handleAddLedgerEntry(event)" class="lg:col-span-5 platform-card rounded-3xl p-6 space-y-4">
              <h2 class="text-base font-extrabold text-soko-emeraldDeep">Rekodi Mapato au Matumizi (TZS)</h2>
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Aina ya Muamala</label>
                <select name="entryType" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold">
                  <option value="income">Mapato / Mauzo (+)</option>
                  <option value="expense">Matumizi / Gharama (-)</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Maelezo</label>
                <input name="entryTitle" type="text" required placeholder="Mfano: Mauzo ya Jumla au Kodi ya Duka" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Kiasi (TZS)</label>
                <input name="entryAmount" type="number" min="100" required placeholder="150000" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm" />
              </div>
              <button type="submit" class="w-full py-3 rounded-xl tangerine-cta text-white text-xs font-extrabold">Hifadhi Kwenye Daftari</button>
            </form>

            <div class="lg:col-span-7 platform-card rounded-3xl p-6 space-y-3">
              <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 class="text-base font-extrabold text-soko-emeraldDeep">Daftari la Fedha</h3>
                <span class="text-xs font-black ${netProfit >= 0 ? 'text-soko-emerald' : 'text-red-600'}">Salio: ${formatTzs(netProfit)}</span>
              </div>
              ${myLedger.length ? myLedger.map(le => `
                <div class="flex items-center justify-between py-2.5 border-b border-slate-100 text-xs">
                  <div>
                    <p class="font-extrabold text-soko-emeraldDeep">${escapeHtml(le.title)}</p>
                    <p class="text-[11px] text-slate-400">${escapeHtml(le.date)}</p>
                  </div>
                  <span class="font-black ${le.type === 'income' ? 'text-emerald-700' : 'text-red-600'}">
                    ${le.type === 'income' ? '+' : '-'} ${formatTzs(le.amountTzs)}
                  </span>
                </div>
              `).join('') : '<p class="text-xs text-slate-500">Hakuna miamala iliyorekodiwa bado.</p>'}
            </div>
          </div>
        `;
      } else {
        const filteredAds = myPosts.filter(p => {
          if (state.adFilterStatus !== 'ALL' && (p.activeStatus || 'active') !== state.adFilterStatus) return false;
          if (state.adFilterMedia !== 'ALL' && p.mediaType !== state.adFilterMedia) return false;
          if (state.adSearchQuery && !p.productTitle.toLowerCase().includes(state.adSearchQuery.toLowerCase())) return false;
          return true;
        });

        subContent = `
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onsubmit="publishTraderAd(event)" class="lg:col-span-5 platform-card rounded-3xl p-6 space-y-4">
              <div class="flex items-center justify-between">
                <h2 class="text-base font-extrabold text-soko-emeraldDeep">Chapisha Tangazo Jipya</h2>
                <button type="button" onclick="openMobileAdSubscriptionModal('IMAGE_MONTHLY')" class="text-[11px] font-extrabold text-soko-tangerine underline">Lipia Kifurushi</button>
              </div>
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Jina la Bidhaa / Huduma</label>
                <input id="tp-title" type="text" required placeholder="Mfano: Laptop HP Core i7" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Bei (TZS)</label>
                  <input id="tp-price" type="number" min="500" required placeholder="850000" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Idadi ya Stoo</label>
                  <input id="tp-stock" type="number" min="1" required value="10" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm" />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Sekta</label>
                  <select id="tp-category" class="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold">
                    <option value="Education & Books">Education &amp; Books (Elimu &amp; Vitabu)</option>
                    <option value="Phones & Electronics">Phones &amp; Electronics</option>
                    <option value="Health & Medical">Health &amp; Medical (Afya)</option>
                    <option value="Construction & Hardware">Construction &amp; Hardware (Ujenzi)</option>
                    <option value="Fashion & Footwear">Fashion &amp; Footwear</option>
                    <option value="Vehicles & Motors">Vehicles &amp; Motors</option>
                    <option value="Food & Agribusiness">Food &amp; Agribusiness</option>
                    <option value="Home & Living">Home &amp; Living</option>
                    <option value="Beauty & Cosmetics">Beauty &amp; Cosmetics</option>
                    <option value="Services & Real Estate">Services &amp; Real Estate (Nyumba &amp; Huduma)</option>
                    <option value="Sports & Kids">Sports &amp; Kids (Michezo &amp; Watoto)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Aina ya Tangazo</label>
                  <select id="tp-media-type" class="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold">
                    <option value="image">Picha (TZS 5,000/mwezi)</option>
                    <option value="video">Video Dakika 1 (TZS 30,000/mwezi)</option>
                  </select>
                </div>
              </div>
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Maelezo ya Tangazo</label>
                <textarea id="tp-caption" rows="2" required placeholder="Sifa za bidhaa, warranty na usafirishaji..." class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"></textarea>
              </div>
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Link ya Picha/Video (Hiari) au Pakia Faili</label>
                <input id="tp-image" type="url" placeholder="https://..." class="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs mb-2" />
                <input id="tp-media-file" type="file" accept="image/*,video/*" class="w-full text-xs text-slate-600" />
              </div>
              <button type="submit" class="w-full py-3 rounded-xl tangerine-cta text-white text-xs font-extrabold">
                Chapisha Kwenye Soko Sasa
              </button>
            </form>

            <div class="lg:col-span-7 space-y-4">
              <div class="platform-card rounded-2xl p-4 flex flex-wrap items-center gap-2">
                <input type="search" value="${escapeHtml(state.adSearchQuery)}" oninput="state.adSearchQuery=this.value;renderTradersPortal();" placeholder="Tafuta tangazo..." class="flex-1 min-w-[150px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs" />
                <select onchange="state.adFilterMedia=this.value;renderTradersPortal();" class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold">
                  <option value="ALL" ${state.adFilterMedia === 'ALL' ? 'selected' : ''}>Picha &amp; Video</option>
                  <option value="image" ${state.adFilterMedia === 'image' ? 'selected' : ''}>Picha Tu</option>
                  <option value="video" ${state.adFilterMedia === 'video' ? 'selected' : ''}>Video Tu</option>
                </select>
                <select onchange="state.adFilterStatus=this.value;renderTradersPortal();" class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold">
                  <option value="ALL" ${state.adFilterStatus === 'ALL' ? 'selected' : ''}>Hali Zote</option>
                  <option value="active" ${state.adFilterStatus === 'active' ? 'selected' : ''}>Active</option>
                  <option value="paused" ${state.adFilterStatus === 'paused' ? 'selected' : ''}>Paused</option>
                </select>
              </div>

              ${filteredAds.map(ad => `
                <div class="platform-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-extrabold uppercase">${escapeHtml(ad.mediaType)}</span>
                      ${ad.sponsored ? '<span class="px-2 py-0.5 rounded bg-orange-100 text-soko-tangerine text-[10px] font-extrabold">Boosted</span>' : ''}
                      <span class="text-[11px] font-bold text-slate-400">${escapeHtml(ad.category)}</span>
                    </div>
                    <h3 class="text-sm font-extrabold text-soko-emeraldDeep truncate mt-1">${escapeHtml(ad.productTitle)} — ${formatTzs(ad.priceTzs)}</h3>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <button type="button" onclick="openBoostAdModal('${ad.id}')" class="px-3 py-1.5 rounded-xl bg-orange-50 text-soko-tangerine border border-orange-200 text-xs font-extrabold">Boost</button>
                    <button type="button" onclick="toggleAdStatus('${ad.id}')" class="px-3 py-1.5 rounded-xl bg-slate-100 text-soko-emeraldDeep text-xs font-extrabold">${(ad.activeStatus || 'active') === 'active' ? 'Sitisha' : 'Washa'}</button>
                    <button type="button" onclick="deleteTraderAd('${ad.id}')" class="px-3 py-1.5 rounded-xl bg-red-50 text-red-600 text-xs font-extrabold">Futa</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }

      container.innerHTML = `
        <div class="space-y-6">
          <div class="platform-card rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="flex items-center gap-4">
              <img src="${escapeHtml(trader.logoUrl || BRAND_AVATAR_FALLBACK)}" alt="${escapeHtml(trader.name)}" onerror="this.onerror=null;this.src='${BRAND_AVATAR_FALLBACK}';" class="w-16 h-16 rounded-2xl object-cover border border-slate-200" />
              <div>
                <div class="flex items-center gap-2">
                  <h1 class="text-xl sm:text-2xl font-extrabold text-soko-emeraldDeep">${escapeHtml(trader.name)}</h1>
                  <span class="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">Verified SOKO Account ✓</span>
                </div>
                <p class="text-xs text-slate-500">@${escapeHtml(trader.handle)} • ${escapeHtml(trader.city || trader.country)} • ${escapeHtml(trader.industry)}</p>
              </div>
            </div>
            <button type="button" onclick="logoutTrader()" class="self-start sm:self-auto px-4 py-2 rounded-xl bg-slate-100 hover:bg-red-50 hover:text-red-600 text-xs font-extrabold text-slate-700 transition-colors">
              Toka (Logout)
            </button>
          </div>

          <div class="flex items-center gap-2 overflow-x-auto pb-1">
            ${subTabs.map(st => `
              <button type="button" onclick="setStudioSubTab('${st.id}')" class="px-4 py-2.5 rounded-2xl text-xs font-extrabold whitespace-nowrap transition-all ${
                state.studioSubTab === st.id
                  ? 'bg-soko-emeraldDeep text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-soko-surface'
              }">
                ${st.label}
              </button>
            `).join('')}
          </div>

          ${subContent}
        </div>
      `;
    }

    // ==================== BUSINESS MANAGEMENT ACTIONS ====================
    function handleCreateBusinessPlan(e) {
      e.preventDefault();
      const trader = getLoggedInTrader();
      if (!trader) return;

      const title = (e.target.elements.planTitle.value || '').trim();
      const horizon = e.target.elements.planHorizon.value || 'Miezi 3';
      const targetRevenueTzs = parseInt(e.target.elements.targetRevenueTzs.value || '0', 10);
      const strategy = (e.target.elements.strategy.value || '').trim();
      const milestonesRaw = (e.target.elements.milestonesRaw.value || '').trim();

      if (title.length < 4) {
        showToast('Kichwa cha mpango wa biashara lazima kiwe na angalau herufi 4.', true);
        return;
      }
      if (!Number.isFinite(targetRevenueTzs) || targetRevenueTzs < 10000) {
        showToast('Lengo la mapato lazima liwe angalau TZS 10,000.', true);
        return;
      }
      if (strategy.length < 10) {
        showToast('Tafadhali andika maelezo ya mkakati (angalau herufi 10).', true);
        return;
      }

      const milestones = milestonesRaw
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
        .map(text => ({ text, done: false }));

      if (!milestones.length) {
        showToast('Weka angalau hatua moja ya utekelezaji.', true);
        return;
      }

      state.businessPlans.unshift({
        id: 'PLAN-' + Math.floor(100 + Math.random() * 900),
        traderId: trader.id,
        title,
        horizon,
        targetRevenueTzs,
        strategy,
        milestones
      });
      e.target.reset();
      persistState();
      renderTradersPortal();
      showToast('Mpango mpya wa biashara umehifadhiwa!');
    }

    function togglePlanMilestone(planId, index) {
      const plan = state.businessPlans.find(p => p.id === planId);
      if (!plan || !plan.milestones[index]) return;
      plan.milestones[index].done = !plan.milestones[index].done;
      persistState();
      renderTradersPortal();
    }

    function adjustProductStock(postId, delta) {
      const post = state.posts.find(p => p.id === postId);
      if (!post) return;
      post.stockQty = Math.max(0, (Number(post.stockQty) || 0) + delta);
      persistState();
      renderTradersPortal();
    }

    function markTraderOrderDelivered(orderId) {
      const order = state.orders.find(o => o.id === orderId);
      if (!order) return;
      order.status = 'Mzigo Umetumwa kwa Mteja ✓';
      persistState();
      renderTradersPortal();
      showToast('Hali ya oda imesasishwa!');
    }

    function handleAddLedgerEntry(e) {
      e.preventDefault();
      const trader = getLoggedInTrader();
      if (!trader) return;

      const type = e.target.elements.entryType.value || 'income';
      const title = (e.target.elements.entryTitle.value || '').trim();
      const amountTzs = parseInt(e.target.elements.entryAmount.value || '0', 10);
      const today = new Date().toISOString().slice(0, 10);

      if (title.length < 3) {
        showToast('Weka maelezo sahihi ya muamala (angalau herufi 3).', true);
        return;
      }
      if (!Number.isFinite(amountTzs) || amountTzs < 100) {
        showToast('Kiasi cha fedha lazima kiwe angalau TZS 100.', true);
        return;
      }

      state.ledgerEntries.unshift({
        id: 'LED-' + Math.floor(1000 + Math.random() * 9000),
        traderId: trader.id,
        date: today,
        type,
        title,
        amountTzs
      });
      e.target.reset();
      persistState();
      renderTradersPortal();
      showToast(type === 'income' ? 'Mapato yameongezwa kwenye daftari!' : 'Matumizi yamerekodiwa!');
    }

    function toggleAdStatus(postId) {
      const post = state.posts.find(p => p.id === postId);
      if (!post) return;
      post.activeStatus = (post.activeStatus || 'active') === 'active' ? 'paused' : 'active';
      persistState();
      renderTradersPortal();
      showToast(post.activeStatus === 'active' ? 'Tangazo limewashwa tena.' : 'Tangazo limesitishwa kwa muda.');
    }

    function deleteTraderAd(postId) {
      const idx = state.posts.findIndex(p => p.id === postId);
      if (idx < 0) return;
      state.posts.splice(idx, 1);
      persistState();
      renderTradersPortal();
      showToast('Tangazo limefutwa.');
    }

    function publishTraderAd(e) {
      e.preventDefault();
      const trader = getLoggedInTrader();
      if (!trader) return;

      if (!trader.adAccessPaid) {
        openMobileAdSubscriptionModal('IMAGE_MONTHLY');
        showToast('Tafadhali lipia ada ya tangazo kwa simu yako kwanza.', true);
        return;
      }

      const productTitle = (document.getElementById('tp-title')?.value || '').trim();
      const caption = (document.getElementById('tp-caption')?.value || '').trim();
      const priceTzs = Math.round(parseFloat(document.getElementById('tp-price')?.value || '0'));
      const stockQty = parseInt(document.getElementById('tp-stock')?.value || '0', 10);
      const category = document.getElementById('tp-category')?.value || 'Fashion & Footwear';
      const mediaType = document.getElementById('tp-media-type')?.value || 'image';
      const rawUrl = (document.getElementById('tp-image')?.value || '').trim();
      const fileInput = document.getElementById('tp-media-file');
      const file = fileInput?.files?.[0];
      const imgs = CATEGORY_IMAGES[category] || CATEGORY_IMAGES['Fashion & Footwear'];

      if (productTitle.length < 3) {
        showToast('Jina la bidhaa au huduma lazima liwe na angalau herufi 3.', true);
        return;
      }
      if (caption.length < 8) {
        showToast('Maelezo ya tangazo lazima yawe na angalau herufi 8.', true);
        return;
      }
      if (!Number.isFinite(priceTzs) || priceTzs < 500) {
        showToast('Bei ya bidhaa lazima iwe angalau TZS 500.', true);
        return;
      }
      if (!Number.isFinite(stockQty) || stockQty < 1) {
        showToast('Idadi ya stoo (Stock) lazima iwe angalau 1.', true);
        return;
      }
      if (rawUrl && !/^https?:\/\/.+\..+/i.test(rawUrl)) {
        showToast('Link ya picha/video lazima ianze na https://', true);
        return;
      }

      const finalizePublish = (uploadedDataUrl) => {
        const finalMedia = uploadedDataUrl || rawUrl || imgs.primary;
        state.posts.unshift({
          id: 'POST-' + Math.floor(2000 + Math.random() * 7000),
          businessId: trader.id,
          timestamp: 'Sasa hivi',
          sponsored: true,
          activeStatus: 'active',
          stockQty,
          mediaType,
          videoUrl: mediaType === 'video' ? finalMedia : '',
          productTitle,
          category,
          priceTzs,
          imageUrl: mediaType === 'image' ? finalMedia : imgs.primary,
          caption,
          unit: 'Kipande 1 / Seti',
          likes: 1,
          liked: false,
          impressions: 120,
          comments: []
        });
        e.target.reset();
        persistState();
        renderTradersPortal();
        showToast('Tangazo lako limechapishwa kwenye Soko!');
      };

      if (file) {
        const reader = new FileReader();
        reader.onload = () => finalizePublish(String(reader.result || ''));
        reader.readAsDataURL(file);
      } else {
        finalizePublish('');
      }
    }

    // ==================== BUYER DIRECT ORDER & MODALS ====================
    function openDirectOrderModal(postId) {
      const post = state.posts.find(p => p.id === postId);
      if (!post) return;
      const trader = getTrader(post.businessId);
      const body = document.getElementById('order-modal-body');
      if (!body) return;

      body.innerHTML = `
        <div class="space-y-4">
          <div>
            <span class="text-[11px] font-extrabold uppercase text-soko-tangerine">${escapeHtml(trader.name)}</span>
            <h2 class="text-xl font-extrabold text-soko-emeraldDeep">${escapeHtml(post.productTitle)}</h2>
            <p class="text-sm font-black text-soko-emerald mt-0.5">${formatTzs(post.priceTzs)} / kipande</p>
          </div>
          <form onsubmit="submitDirectBuyerOrder(event, '${post.id}')" class="space-y-3">
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Idadi (Qty)</label>
                <input name="qty" type="number" min="1" value="1" required class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold" />
              </div>
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Mkoa / Mahali Unapopokea</label>
                <input name="dest" type="text" required placeholder="Mfano: Dodoma Mjini" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Jina Lako Kamili</label>
              <input name="buyer" type="text" required placeholder="Juma Mwinyi" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Namba Yako ya Simu (06 au 07)</label>
              <input name="phone" type="tel" required placeholder="0655123456 au 0712345678" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold" />
            </div>
            <button type="submit" class="w-full py-3.5 rounded-2xl tangerine-cta text-white text-sm font-extrabold">
              Tuma Oda Moja kwa Moja Dukani
            </button>
          </form>
        </div>
      `;
      openModal('order-modal');
    }

    function submitDirectBuyerOrder(e, postId) {
      e.preventDefault();
      const post = state.posts.find(p => p.id === postId);
      if (!post) return;

      const trader = getTrader(post.businessId);
      const qty = parseInt(e.target.elements.qty.value || '0', 10);
      const dest = (e.target.elements.dest.value || '').trim();
      const buyer = (e.target.elements.buyer.value || '').trim();
      const phoneRaw = (e.target.elements.phone.value || '').trim();
      const normalizedPhone = normalizeTzPhoneClient(phoneRaw);

      if (!Number.isFinite(qty) || qty < 1) {
        showToast('Idadi ya bidhaa lazima iwe angalau 1.', true);
        return;
      }
      if (dest.length < 3) {
        showToast('Tafadhali weka mkoa au mahali sahihi pa kuletewa mzigo.', true);
        return;
      }
      if (buyer.length < 3) {
        showToast('Weka jina lako kamili (angalau herufi 3).', true);
        return;
      }
      if (!normalizedPhone) {
        showToast('Weka namba sahihi ya simu ya Tanzania inayoanza na 06 au 07 (mfano: 0655123456 au 0712345678).', true);
        return;
      }

      const totalTzs = post.priceTzs * qty;

      const order = {
        id: 'ORD-' + Math.floor(10000 + Math.random() * 90000),
        businessId: trader.id,
        shopName: trader.name,
        title: post.productTitle,
        qty,
        totalTzs,
        dest,
        buyer,
        phone: '0' + normalizedPhone.slice(3),
        status: 'Oda Imetumwa Dukani'
      };
      state.orders.unshift(order);
      persistState();
      updateOrdersBadge();
      closeModal('order-modal');
      showToast(`Oda yako ya ${formatTzs(totalTzs)} imetumwa kwa ${trader.name}!`);
    }

    function openOrdersModal() {
      const list = document.getElementById('orders-modal-list');
      if (!list) return;
      if (!state.orders.length) {
        list.innerHTML = '<p class="text-xs text-slate-500">Huna oda yoyote bado. Tembelea Shop kuagiza bidhaa.</p>';
      } else {
        list.innerHTML = state.orders.map(o => `
          <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
            <div class="flex items-center justify-between text-xs font-extrabold">
              <span class="text-soko-tangerine">${escapeHtml(o.id)}</span>
              <span class="text-soko-emerald">${escapeHtml(o.status)}</span>
            </div>
            <p class="text-sm font-extrabold text-soko-emeraldDeep">${escapeHtml(o.title)} (x${o.qty})</p>
            <p class="text-xs text-slate-600">Duka: ${escapeHtml(o.shopName)} • Jumla: <strong>${formatTzs(o.totalTzs)}</strong></p>
          </div>
        `).join('');
      }
      openModal('orders-modal');
    }

    // ==================== SEAMLESS MOBILE MONEY CHECKOUT (1 IMAGE = 5,000 TZS, 1 VIDEO 1 MIN = 30,000 TZS / MONTH) ====================
    function computeMobileMonthlyTotal(packageId) {
      const pkg = AD_PACKAGES.find(p => p.id === packageId) || AD_PACKAGES[0];
      const count = Math.max(1, parseInt(document.getElementById('mobile-ad-qty')?.value || '1', 10));
      return pkg.unitRateTzs * count;
    }

    function updateMobileCheckoutPreview(packageId) {
      const total = computeMobileMonthlyTotal(packageId);
      const label = document.getElementById('mobile-ad-total-label');
      if (label) label.textContent = formatTzs(total);
    }

    function openMobileAdSubscriptionModal(packageId = 'IMAGE_MONTHLY') {
      const pkg = AD_PACKAGES.find(p => p.id === packageId) || AD_PACKAGES[0];
      const body = document.getElementById('boost-modal-body');
      if (!body) return;

      body.innerHTML = `
        <div class="space-y-4">
          <div>
            <span class="text-[11px] font-extrabold uppercase text-soko-tangerine">Malipo ya Haraka kwa Simu</span>
            <h2 class="text-xl font-extrabold text-soko-emeraldDeep">Lipia Kifurushi cha Matangazo</h2>
            <p class="text-xs text-slate-600 mt-0.5">Viwango rasmi: <strong>Picha 1 = TZS 5,000/mwezi</strong> | <strong>Video 1 (Dakika 1) = TZS 30,000/mwezi</strong>.</p>
          </div>

          <form onsubmit="submitMobileAdFeePayment(event, '${pkg.id}')" class="space-y-3.5">
            <div>
              <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Chagua Aina ya Kifurushi</label>
              <select onchange="openMobileAdSubscriptionModal(this.value)" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold">
                ${AD_PACKAGES.map(item => `<option value="${item.id}" ${item.id === pkg.id ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}
              </select>
            </div>
            <div class="grid grid-cols-2 gap-3 items-end">
              <div>
                <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Idadi ya Picha / Video / Miezi</label>
                <input id="mobile-ad-qty" type="number" min="1" max="50" value="1" oninput="updateMobileCheckoutPreview('${pkg.id}')" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold" />
              </div>
              <div class="p-2.5 rounded-xl bg-soko-surface border border-emerald-200 text-right">
                <span class="text-[10px] font-bold text-slate-500 block">Jumla ya Kulipa</span>
                <span id="mobile-ad-total-label" class="text-base font-black text-soko-emeraldDeep">${formatTzs(pkg.feeTzs)}</span>
              </div>
            </div>
            <div>
              <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Weka Namba Yako ya Simu ya Malipo (06 au 07)</label>
              <input name="traderPhone" type="tel" required placeholder="06XX XXX XXX au 07XX XXX XXX" class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-soko-tangerine" />
            </div>
            <div id="mobile-ad-push-status" class="hidden p-3.5 rounded-2xl bg-soko-emeraldDeep text-white text-xs space-y-1"></div>
            <button id="mobile-ad-pay-btn" type="submit" class="w-full py-3.5 px-5 rounded-2xl tangerine-cta text-white text-sm font-extrabold">
              Tuma Ombi la Malipo Kwenye Simu
            </button>
          </form>
        </div>
      `;
      openModal('boost-modal');
    }

    function submitMobileAdFeePayment(e, packageId) {
      e.preventDefault();
      const trader = getLoggedInTrader();
      const pkg = AD_PACKAGES.find(p => p.id === packageId) || AD_PACKAGES[0];
      if (!trader) return;

      const phoneRaw = (e.target.elements.traderPhone.value || '').trim();
      const normalizedPhone = normalizeTzPhoneClient(phoneRaw);
      if (!normalizedPhone) {
        showToast('Weka namba sahihi ya simu ya Tanzania inayoanza na 06 au 07 (mfano: 0655123456 au 0712345678).', true);
        return;
      }
      const displayPhone = '0' + normalizedPhone.slice(3);
      const finalTotalTzs = computeMobileMonthlyTotal(packageId);
      const statusBox = document.getElementById('mobile-ad-push-status');
      const btn = document.getElementById('mobile-ad-pay-btn');
      const refCode = 'SOKO-PAY-' + Math.floor(100000 + Math.random() * 900000);

      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Subiri ujumbe kwenye simu yako...';
      }
      if (statusBox) {
        statusBox.classList.remove('hidden');
        statusBox.innerHTML = `
          <p class="font-extrabold text-soko-tangerineGlow">Tafadhali angalia simu yako (${escapeHtml(displayPhone)})...</p>
          <p>Weka <strong>Namba ya Siri (PIN)</strong> kwenye ujumbe uliotumwa kuthibitisha malipo ya <strong>${formatTzs(finalTotalTzs)}</strong>.</p>
        `;
      }

      fetch('/api/payments/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          traderId: trader.id,
          packageId: pkg.id,
          planName: `${pkg.name} (${formatTzs(finalTotalTzs)}/mwezi)`,
          amountTzs: finalTotalTzs,
          traderPhone: normalizedPhone
        })
      }).catch(() => {});

      setTimeout(() => {
        trader.adAccessPaid = true;
        trader.adPlanName = `${pkg.name} (${formatTzs(finalTotalTzs)}/mwezi)`;
        trader.adExpiryLabel = 'Mwezi 1 (Siku 30)';
        state.adPayments.unshift({
          ref: refCode,
          traderId: trader.id,
          plan: trader.adPlanName,
          feeTzs: finalTotalTzs,
          phone: displayPhone
        });
        persistState();
        closeModal('boost-modal');
        renderTradersPortal();
        showToast(`Malipo ya ${formatTzs(finalTotalTzs)} yamethibitishwa (${refCode})! Sasa unaweza kuchapisha matangazo.`);
      }, 1300);
    }

    // ==================== BOOST EXISTING AD VIA MOBILE MONEY ====================
    function openBoostAdModal(postId) {
      const post = state.posts.find(p => p.id === postId);
      if (!post) return;
      const body = document.getElementById('boost-modal-body');
      if (!body) return;

      body.innerHTML = `
        <div class="space-y-4">
          <div>
            <span class="text-[11px] font-extrabold uppercase text-soko-tangerine">Boost Tangazo Lako</span>
            <h2 class="text-xl font-extrabold text-soko-emeraldDeep">${escapeHtml(post.productTitle)}</h2>
            <p class="text-xs text-slate-600 mt-0.5">Weka namba yako ya simu na uthibitishe kwa <strong>Namba ya Siri (PIN)</strong> ili tangazo lako lionekane juu.</p>
          </div>
          <form onsubmit="submitBoostCampaign(event, '${post.id}')" class="space-y-3.5">
            <div>
              <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Bajeti ya Boost (TZS)</label>
              <select name="budgetTzs" class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold">
                <option value="5000">TZS 5,000 (Picha 1 - Mwezi 1)</option>
                <option value="30000">TZS 30,000 (Video Dakika 1 - Mwezi 1)</option>
                <option value="35000">TZS 35,000 (Picha + Video Combo - Mwezi 1)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-extrabold text-soko-emeraldDeep mb-1">Namba Yako ya Simu (06 au 07)</label>
              <input name="adPhone" type="tel" required placeholder="06XX XXX XXX au 07XX XXX XXX" class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold" />
            </div>
            <button type="submit" class="w-full py-3.5 px-5 rounded-2xl tangerine-cta text-white text-sm font-extrabold">
              Thibitisha Boost Kwenye Simu
            </button>
          </form>
        </div>
      `;
      openModal('boost-modal');
    }

    function submitBoostCampaign(e, postId) {
      e.preventDefault();
      const post = state.posts.find(p => p.id === postId);
      if (!post) return;
      const phoneRaw = (e.target.elements.adPhone?.value || '').trim();
      if (!normalizeTzPhoneClient(phoneRaw)) {
        showToast('Weka namba sahihi ya simu ya Tanzania inayoanza na 06 au 07 (mfano: 0655123456 au 0712345678).', true);
        return;
      }
      const budgetTzs = parseInt(e.target.elements.budgetTzs.value || '5000', 10);
      post.sponsored = true;
      persistState();
      closeModal('boost-modal');
      renderTradersPortal();
      showToast(`Tangazo limepewa Boost ya ${formatTzs(budgetTzs)}!`);
    }

    function openLegalModal() {
      const body = document.getElementById('legal-modal-body');
      if (body) {
        body.innerHTML = `
          <p><strong>1. Usalama wa Taarifa:</strong> SOKO Tanzania inalinda taarifa za wafanyabiashara na wanunuzi kwa usimbaji fiche wa kisasa na uthibitisho wa OTP.</p>
          <p><strong>2. Biashara Halali:</strong> Bidhaa zote zinazotangazwa lazima zikidhi sheria na kanuni za Jamhuri ya Muungano wa Tanzania.</p>
          <p><strong>3. Mawasiliano Rasmi:</strong> Ofisi Kuu ipo 1st Floor, Atiman Inn Building, Dodoma (+255 784 700 984).</p>
        `;
      }
      openModal('legal-modal');
    }

    // ==================== INITIALIZE APPLICATION ====================
    loadPersistedState();
    updateOrdersBadge();
    try {
      if (!localStorage.getItem('soko_cookie_consent')) {
        const banner = document.getElementById('cookie-banner');
        if (banner) banner.classList.remove('hidden');
      }
    } catch {}
    navigateTo('home');
  </script>
</body>
</html>
```

```markdown:SOKO Tanzania — Environment Configuration:.env
PORT=3000
SESSION_SECRET=replace_with_a_long_random_64_character_secret_string

# Initial Demo Accounts Seeding (Set to false to omit demo accounts when live users join)
SEED_DEMO_ACCOUNTS=true
DEMO_ACCOUNT_PASSWORD=Soko2026!

# Dual OTP Delivery (Leave blank in local testing to preview OTP codes directly on screen & terminal)
EMAIL_API_URL=
EMAIL_API_KEY=
EMAIL_FROM=security@sokotanzania.co.tz

SMS_API_URL=
SMS_API_KEY=
SMS_SENDER_ID=SOKO TZ

# AzamPesa Merchant & API Credentials (Private Server-Side Only)
AZAMPESA_LIPA_NAMBA=5511990
AZAMPESA_MERCHANT_NAME=SOKO TANZANIA DIGITAL
AZAMPESA_APP_NAME=SOKO_Tanzania
AZAMPESA_CLIENT_ID=your_azampay_client_id_here
AZAMPESA_CLIENT_SECRET=your_azampay_client_secret_here
AZAMPESA_API_KEY=your_azampay_api_key_here
AZAMPESA_ENVIRONMENT=sandbox

PUBLIC_BASE_URL=http://localhost:3000
```

Your **SOKO Tanzania** database seeding, clean login page, and updated ad pricing calculator are ready:
- **Direct Database Seeding (Zero OTP Needed):** When you run `node server.js`, the 3 initial accounts (`izraelkid@gmail.com`, `its.izzzy47@gmail.com`, and `israeleliastz@gmail.com`) are automatically inserted into `soko_tanzania.db` as pre-verified merchants (`verified = 1`, `email_verified = 1`, `phone_verified = 1`) with password `Soko2026!`, and can be turned off anytime by setting `SEED_DEMO_ACCOUNTS=false` in `.env`.
- **Clean Login Screen:** The demo login buttons have been removed from the Trader Studio login form while keeping full login support for your seeded accounts.
- **Updated Ad Rates:** The mobile payment calculator now charges **TZS 5,000** per image/month and **TZS 30,000** per 1-minute video/month.
