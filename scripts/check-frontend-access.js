'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = file => fs.readFileSync(file, 'utf8');

const server = read('server.js');
const studio = read('lib/studio.js');
const core = read('site/core.js');
const pages = read('site/pages.js');
const home = read('index.html');
const shopping = read('site/bidhaa.html');
const account = read('site/akaunti.html');
const legacy = read('legacy.html');

const studioRouteStart = server.indexOf("app.get('/legacy.html'");
const studioRouteEnd = server.indexOf("app.get('/assets/soko-commerce-refresh.css'", studioRouteStart);
assert.ok(studioRouteStart >= 0 && studioRouteEnd > studioRouteStart, 'legacy Studio route must exist');
const studioRoute = server.slice(studioRouteStart, studioRouteEnd);
assert.match(studioRoute, /getTrader\(req\)/, 'Studio route must resolve the server session');
assert.match(studioRoute, /if\(!trader\).*?\/akaunti/s, 'guests must be redirected to account login');
assert.match(studioRoute, /retailer.*wholesaler|wholesaler.*retailer/, 'only trader account types may access Studio');
assert.match(studioRoute, /req\.query\.embed!=='studio'/, 'standalone Studio path must redirect into account');

const businessGuardStart = studio.indexOf('const businessAuth=');
const businessGuardEnd = studio.indexOf('const handler=', businessGuardStart);
const businessGuard = studio.slice(businessGuardStart, businessGuardEnd);
assert.match(businessGuard, /auth\(req,res/, 'Studio APIs must run session authentication');
assert.match(businessGuard, /retailer.*wholesaler|wholesaler.*retailer/, 'Studio APIs must require a trader account');

assert.match(pages, /const isBusiness=\['retailer','wholesaler'\]/, 'account page must distinguish trader accounts');
assert.match(pages, /wishSection\.hidden=true/, 'saved account content must be hidden until login');
assert.match(pages, /\/legacy\.html\?embed=studio#trader-studio/, 'Trader Studio must be embedded inside the account');
assert.match(pages, /const me=await getSession\(\)/, 'account page must resolve a signed-in session');
assert.match(account, /id="vipendwa" hidden/, 'wishlist block must not render to logged-out users');

assert.doesNotMatch(core, /Makundi|mega-btn|class="mega"/, 'global navigation must not show product categories');
assert.doesNotMatch(home, /Nunua kwa makundi|id="cats"|\/site\/img\//, 'homepage must not show category lists or cartoon assets');
assert.match(shopping, /id="shop-categories"/, 'product categories must be placed in the shopping area');
assert.match(pages, /#shop-categories/, 'shopping category chips must be controlled by the shopping page code');
assert.match(home, /images\.unsplash\.com/, 'homepage must use real market photography');
assert.match(legacy, /soko-studio-embed/, 'embedded Studio must hide the legacy storefront shell');
assert.match(legacy, /soko-studio-resize/, 'embedded Studio must report its content height to the account');

process.stdout.write('Professional commerce, account access, category placement and embedded Studio checks passed.\n');
