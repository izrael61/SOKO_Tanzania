'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = file => fs.readFileSync(file, 'utf8');

const server = read('server.js');
const html = read('rebuild/index.html');
const app = read('rebuild/app.mjs');
const studio = read('rebuild/studio.mjs');
const api = read('rebuild/api.mjs');

assert.ok(server.includes("app.use('/rebuild',express.static(path.join(__dirname,'rebuild')"), 'rebuild static directory must be mounted');
assert.ok(server.includes("app.get(/^") && server.includes("rebuild(?:"), 'deep links under /rebuild must resolve to the new app shell');
assert.ok(html.includes('/rebuild/app.mjs'), 'new shell must load the rebuild app');
assert.ok(api.includes('/api/auth/session'), 'new app must resolve the authenticated session');

const guardStatement = server.indexOf('const trader=await getTrader(req);');
const studioStart = server.lastIndexOf('app.get(', guardStatement);
const studioEnd = server.indexOf('}));', guardStatement) + 4;
assert.ok(studioStart >= 0 && studioEnd > studioStart, 'protected Studio route must be registered before the SPA fallback');
const studioRoute = server.slice(studioStart, studioEnd);
assert.ok(studioRoute.includes('getTrader(req)'), 'Studio route must resolve the signed server session');
assert.ok(studioRoute.includes('account_type') && studioRoute.includes('retailer') && studioRoute.includes('wholesaler'), 'Studio route must be limited to trader accounts');

const homeStart = app.indexOf('async function homePage');
const shopStart = app.indexOf('async function shopPage', homeStart);
assert.ok(homeStart >= 0 && shopStart > homeStart, 'home and shopping views must remain separate');
const homeSource = app.slice(homeStart, shopStart);
assert.ok(!homeSource.includes('CATEGORIES') && !homeSource.includes('category-filters'), 'product categories must stay out of the homepage');
assert.ok(app.includes('category-filters'), 'shopping view must contain the category filters');
assert.ok(app.includes('/api/orders'), 'new app must use the existing marketplace order API');
assert.ok(app.includes('/api/conversations'), 'new app must use the existing messages API');
assert.ok(app.includes('/api/rfqs'), 'new app must use the existing wholesale request API');
assert.ok(app.includes('/api/payments/initiate'), 'new app must retain Snippe advertising payment initiation');
assert.ok(app.includes('IMAGE_MONTHLY') && app.includes('VIDEO_MONTHLY') && app.includes('COMBO_MONTHLY'), 'new app must expose the three existing ad packages');
assert.ok(app.includes('/api/advertising/subscriptions'), 'new app must read existing ad subscription slots');
assert.ok(app.includes('/api/posts/') && app.includes('/like'), 'new app must use existing product like API');
assert.ok(app.includes('/comments'), 'new app must use existing product comment API');
assert.ok(api.includes('soko:wish'), 'wishlist must persist using the existing SOKO key');
assert.ok(app.includes("route==='advertise'") && app.includes("route==='wishlist'"), 'advertising and wishlist views must be registered');

assert.ok(studio.includes('/api/studio/summary'), 'Trader Studio must use the existing summary API');
assert.ok(studio.includes('/api/studio/records'), 'Trader Studio must use the existing business records API');
assert.ok(studio.includes('/stock-adjustments'), 'stock adjustments must use the audited stock movement API');
assert.ok(studio.includes('/api/studio/ai/assistant'), 'Trader Studio must call the existing SOKO AI API');
assert.ok(api.includes("credentials:'same-origin'"), 'authenticated same-origin cookies must be sent');
assert.ok(api.includes("localStorage.getItem('soko:cart')"), 'shopping cart state must persist locally');
assert.ok(server.includes("/rebuild/advertise?payment="), 'Snippe must return sellers to the new advertising page');

console.log('SOKO rebuild shell, route protection integration and API contracts: OK');
