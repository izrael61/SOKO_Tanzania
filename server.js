/**
 * ============================================================================
 * SOKO TANZANIA — PRODUCTION BACKEND SERVER & DATABASE API
 * Uses Node.js Built-in SQLite (node:sqlite) — Zero C++ Build Tools Needed!
 * ============================================================================
 */
require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname)));

// Initialize Built-in SQLite Database (creates soko_tanzania.db automatically)
const db = new DatabaseSync(path.join(__dirname, 'soko_tanzania.db'));
db.exec('PRAGMA journal_mode = WAL;');

// Run schema.sql on startup
const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schemaSql);

// Helper: Secure password hashing using built-in Node crypto
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const keyBuffer = Buffer.from(key, 'hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(keyBuffer, derivedKey);
}

// ============================================================================
// 1. TRADER REGISTRATION & LOGIN ENDPOINTS
// ============================================================================
app.post('/api/traders/register', (req, res) => {
  try {
    const { name, handle, email, password, country, industry, whatsapp, logoUrl } = req.body;
    if (!name || !handle || !email || !password || password.length < 6) {
      return res.status(400).json({ error: 'Jaza taarifa zote na nywila yenye angalau herufi 6.' });
    }

    const cleanHandle = handle.toLowerCase().replace(/[^a-z0-9_]/g, '');
    const exists = db.prepare('SELECT id FROM traders WHERE handle = ? OR email = ?').get(cleanHandle, email.toLowerCase());
    if (exists) {
      return res.status(409).json({ error: 'Akaunti yenye @handle au email hii tayari ipo.' });
    }

    const id = 'BIZ-' + Math.floor(200 + Math.random() * 8000);
    const passwordHash = hashPassword(password);

    db.prepare(`
      INSERT INTO traders (id, name, handle, email, password_hash, country, city, industry, whatsapp, logo_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, name.trim(), cleanHandle, email.trim().toLowerCase(), passwordHash, country || 'Dar es Salaam', country || 'Dar es Salaam', industry || 'Fashion & Footwear', whatsapp || '', logoUrl || '');

    const trader = db.prepare('SELECT id, name, handle, email, country, industry, whatsapp, logo_url, verified, ad_access_paid, ad_plan_name, followers FROM traders WHERE id = ?').get(id);
    res.status(201).json({ ok: true, trader });
  } catch (err) {
    res.status(500).json({ error: 'Hitilafu ya kusajili duka: ' + err.message });
  }
});

app.post('/api/traders/login', (req, res) => {
  try {
    const { identifier, password } = req.body;
    const cleanId = String(identifier || '').trim().toLowerCase().replace(/^@/, '');
    const row = db.prepare('SELECT * FROM traders WHERE handle = ? OR email = ?').get(cleanId, cleanId);

    if (!row || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ error: 'Handle/Email au nywila si sahihi.' });
    }

    delete row.password_hash;
    res.json({ ok: true, trader: row });
  } catch (err) {
    res.status(500).json({ error: 'Hitilafu ya kuingia: ' + err.message });
  }
});

// ============================================================================
// 2. PRODUCTS & VIDEO/IMAGE ADS ENDPOINTS
// ============================================================================
app.get('/api/posts', (req, res) => {
  const posts = db.prepare(`
    SELECT p.*, t.name AS trader_name, t.handle AS trader_handle, t.country AS trader_country, t.logo_url AS trader_logo, t.whatsapp AS trader_whatsapp
    FROM posts p
    JOIN traders t ON p.business_id = t.id
    ORDER BY p.sponsored DESC, p.created_at DESC
  `).all();
  res.json({ ok: true, posts });
});

app.post('/api/posts', (req, res) => {
  try {
    const { businessId, productTitle, category, priceTzs, caption, mediaType, imageUrl, videoUrl } = req.body;
    const trader = db.prepare('SELECT * FROM traders WHERE id = ?').get(businessId);
    if (!trader) return res.status(404).json({ error: 'Mfanyabiashara hajapatikana.' });
    if (!trader.ad_access_paid) {
      return res.status(403).json({ error: 'Lipia ada ya matangazo kupitia AzamPesa kwanza.' });
    }

    const id = 'POST-' + Math.floor(1000 + Math.random() * 90000);
    db.prepare(`
      INSERT INTO posts (id, business_id, product_title, category, price_tzs, caption, media_type, image_url, video_url, sponsored, impressions)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1200)
    `).run(id, businessId, productTitle, category, Number(priceTzs), caption, mediaType || 'image', imageUrl || '', videoUrl || '');

    res.status(201).json({ ok: true, id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// 3. BUYER ORDERS ENDPOINT (TZS)
// ============================================================================
app.post('/api/orders', (req, res) => {
  try {
    const { postId, businessId, shopName, title, qty, totalTzs, destination, buyerName, buyerPhone } = req.body;
    const id = 'ORD-' + Math.floor(10000 + Math.random() * 90000);

    db.prepare(`
      INSERT INTO orders (id, post_id, business_id, shop_name, title, qty, total_tzs, destination, buyer_name, buyer_phone)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, postId, businessId, shopName, title, Number(qty), Number(totalTzs), destination, buyerName, buyerPhone);

    res.status(201).json({ ok: true, orderId: id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// 4. AZAMPESA AUTO-PAY INITIATION & CALLBACK WEBHOOK (TRADER AD FEES)
// ============================================================================
app.post('/api/azampesa/initiate', async (req, res) => {
  try {
    const { traderId, packageId, planName, amountTzs, traderPhone } = req.body;
    const refCode = 'AZM-AD-' + Date.now();
    const lipaNamba = process.env.AZAMPESA_LIPA_NAMBA || '5511990';

    db.prepare(`
      INSERT INTO azampesa_payments (ref_code, trader_id, package_id, plan_name, amount_tzs, trader_phone, lipa_namba, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')
    `).run(refCode, traderId, packageId, planName, Number(amountTzs), traderPhone, lipaNamba);

    res.json({
      ok: true,
      refCode,
      lipaNamba,
      message: 'USSD Push imetumwa kwa AzamPesa. Ikithibitishwa akaunti yako itafunguliwa moja kwa moja.'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Official AzamPesa Webhook Callback URL (Give this URL to AzamPesa team: https://yourdomain.com/api/azampesa/callback)
app.post('/api/azampesa/callback', (req, res) => {
  try {
    const { utilityref, transactionstatus, transid } = req.body;
    const payment = db.prepare('SELECT * FROM azampesa_payments WHERE ref_code = ?').get(utilityref);

    if (!payment) {
      return res.status(404).json({ message: 'Reference not found' });
    }

    if (String(transactionstatus).toLowerCase() === 'success') {
      db.prepare(`
        UPDATE azampesa_payments
        SET status = 'SUCCESS', external_tx_id = ?, confirmed_at = CURRENT_TIMESTAMP
        WHERE ref_code = ?
      `).run(transid || '', utilityref);

      db.prepare(`
        UPDATE traders
        SET ad_access_paid = 1,
            ad_plan_name = ?,
            ad_expires_at = datetime('now', '+30 days')
        WHERE id = ?
      `).run(payment.plan_name, payment.trader_id);
    } else {
      db.prepare(`UPDATE azampesa_payments SET status = 'FAILED' WHERE ref_code = ?`).run(utilityref);
    }

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Serve index.html for all frontend routes
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`SOKO Tanzania Server & Database zinafanya kazi kwenye http://localhost:${PORT}`);
});