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
assert.ok(server.includes("app.get(/^\\/rebuild(?:\\/.*)?$/"), 'deep links under /rebuild must resolve to the new app shell');
assert.match(html, /\/rebuild\/app\.mjs/, 'new shell must load the rebuild app');
assert.match(api, /\/api\/auth\/session/, 'new app must resolve the authenticated session');
const studioRoute = server.slice(server.indexOf("app.get('/rebuild/studio'"), server.indexOf('app.get(/^\\\\/rebuild'));
assert.match(studioRoute, /getTrader\\(req\\)/, 'Studio route must resolve the signed server session');
assert.match(studioRoute, /retailer.*wholesaler|wholesaler.*retailer/, 'Studio route must be limited to traders');
const homeSource = app.slice(app.indexOf('async function homePage'), app.indexOf('async function shopPage'));
assert.doesNotMatch(homeSource, /category-filters|CATEGORIES/, 'product categories must remain inside the shopping section');
assert.match(app, /\/api\/orders/, 'new app must use the existing marketplace order API');
assert.match(app, /\/api\/conversations/, 'new app must use the existing messages API');
assert.match(app, /\/api\/rfqs/, 'new app must use the existing wholesale request API');
assert.match(app, /category-filters/, 'category filters must be confined to the shopping view');
assert.match(studio, /\/api\/studio\/summary/, 'Trader Studio must use the existing summary API');
assert.match(studio, /\/api\/studio\/records/, 'Trader Studio must use the existing business records API');
assert.match(studio, /\/api\/studio\/records\/.*stock-adjustments/, 'stock adjustments must use the audited stock movement API');
assert.match(studio, /\/api\/studio\/ai\/assistant/, 'Trader Studio must call the existing SOKO AI API');
assert.match(api, /credentials:'same-origin'/, 'authenticated same-origin cookies must be sent');
assert.match(api, /localStorage\.getItem\('soko:cart'\)/, 'shopping cart may persist locally but private account data must not');
console.log('SOKO rebuild shell, route protection integration and API contracts: OK');
