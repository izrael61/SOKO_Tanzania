'use strict';

const crypto = require('node:crypto');

function clean(value, max = 500) {
  return String(value == null ? '' : value).trim().slice(0, max);
}
function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}
function integer(value, min, max, message) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) fail(400, message);
  return parsed;
}
function validDateOnly(value) {
  const text = clean(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(text + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text;
}
function parseRfqInput(body, options) {
  const input = body && typeof body === 'object' ? body : {};
  const regions = options.regions, categories = options.categories;
  const today = options.today || new Date().toISOString().slice(0, 10);
  const productName = clean(input.productName, 160);
  const category = clean(input.category, 80);
  const specifications = clean(input.specifications, 2000);
  const quantity = integer(input.quantity, 1, 10000, 'Weka kiasi kizima kati ya 1 na 10,000.');
  const unit = clean(input.unit || 'piece', 32);
  const destinationRegion = clean(input.destinationRegion, 80);
  const destinationDistrict = clean(input.destinationDistrict, 80);
  const targetPriceTzs = input.targetPriceTzs == null || input.targetPriceTzs === ''
    ? null : integer(input.targetPriceTzs, 1, 1000000000000, 'Weka bajeti sahihi kwa TZS.');
  const validDays = integer(input.validDays == null || input.validDays === '' ? 7 : input.validDays, 1, 30, 'Ombi liwe halali kwa siku 1 hadi 30.');
  const neededBy = clean(input.neededBy, 10) || null;
  if (productName.length < 2) fail(400, 'Weka jina la bidhaa unayotafuta.');
  if (!categories.has(category)) fail(400, 'Chagua kundi sahihi la bidhaa.');
  if (!regions.has(destinationRegion)) fail(400, 'Chagua mkoa sahihi wa kupokea bidhaa.');
  if (!unit) fail(400, 'Weka kipimo cha bidhaa.');
  if (neededBy && (!validDateOnly(neededBy) || neededBy < today)) fail(400, 'Weka tarehe sahihi ya kuhitaji bidhaa (leo au baadaye).');
  return { productName, category, specifications, quantity, unit, destinationRegion, destinationDistrict, targetPriceTzs, neededBy, validDays };
}
function parseQuoteInput(body) {
  const input = body && typeof body === 'object' ? body : {};
  const postId = clean(input.postId, 120);
  const unitPriceTzs = integer(input.unitPriceTzs, 1, 1000000000000, 'Weka bei sahihi kwa TZS kwa kila kipimo.');
  const deliveryDays = integer(input.deliveryDays == null || input.deliveryDays === '' ? 7 : input.deliveryDays, 0, 365, 'Weka muda wa usafirishaji kati ya siku 0 hadi 365.');
  const deliveryFeeTzs = integer(input.deliveryFeeTzs == null || input.deliveryFeeTzs === '' ? 0 : input.deliveryFeeTzs, 0, 1000000000000, 'Weka gharama sahihi ya usafirishaji.');
  const validDays = integer(input.validDays == null || input.validDays === '' ? 7 : input.validDays, 1, 30, 'Nukuu iwe halali kwa siku 1 hadi 30.');
  const notes = clean(input.notes, 1500);
  if (!postId) fail(400, 'Chagua bidhaa yako unayotolea bei.');
  return { postId, unitPriceTzs, deliveryDays, deliveryFeeTzs, validDays, notes };
}
function calculateOrderTotal(unitPriceTzs, quantity, deliveryFeeTzs) {
  const itemsTotal = Number(unitPriceTzs) * Number(quantity);
  const total = itemsTotal + Number(deliveryFeeTzs);
  if (!Number.isSafeInteger(itemsTotal) || !Number.isSafeInteger(total) || total <= 0) {
    throw new RangeError('Jumla ya oda imezidi kiwango kinachoruhusiwa.');
  }
  return total;
}
function makeId(prefix) {
  return prefix + '-' + crypto.randomBytes(10).toString('hex').toUpperCase();
}
function handler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(error => {
    if (error.status) return res.status(error.status).json({ ok: false, error: error.message });
    if (error.code === '23505') return res.status(409).json({ ok: false, error: 'Ombi au nukuu hii tayari ipo.' });
    console.error('[SOKO RFQ]', error.message);
    return next(error);
  });
}
function validatePostQuantity(post, requestedQuantity) {
  const minimum = Math.max(1, Number(post.minimum_order_qty) || 1);
  const increment = Math.max(1, Number(post.quantity_increment) || 1);
  return requestedQuantity >= minimum && requestedQuantity % increment === 0;
}

function registerRfqRoutes(app, deps) {
  const auth = deps.auth, query = deps.query, transaction = deps.transaction;
  const rateLimit = deps.rateLimit, regions = deps.regions, categories = deps.categories;
  const status = deps.status, recordMarketplaceOrderCreated = deps.recordMarketplaceOrderCreated;
  const normalizePhone = deps.normalizePhone;
  const writeLimit = rateLimit({ windowMs: 60000, max: 20, keyPrefix: 'rfq_write' });

  app.get('/api/rfqs', auth, handler(async (req, res) => {
    const mine = req.query.mine === '1';
    if (mine) {
      const rows = await query(
        'SELECT r.*, (SELECT COUNT(*)::int FROM public.rfq_quotes q WHERE q.rfq_id=r.id) AS quote_count ' +
        'FROM public.rfqs r WHERE r.buyer_id=$1 ORDER BY r.created_at DESC LIMIT 100',
        [req.trader.id]
      );
      return res.json({ ok: true, requests: rows.rows });
    }
    const values = [req.trader.id];
    const filters = ["r.status='open'", 'r.expires_at>now()', 'r.buyer_id<>$1'];
    const category = clean(req.query.category, 80);
    const region = clean(req.query.region, 80);
    if (category && categories.has(category)) {
      values.push(category);
      filters.push('r.category=$' + values.length);
    }
    if (region && regions.has(region)) {
      values.push(region);
      filters.push('r.destination_region=$' + values.length);
    }
    const rows = await query(
      'SELECT r.id,r.buyer_id,r.product_name,r.category,r.specifications,r.quantity,r.unit,' +
      'r.destination_region,r.destination_district,r.target_price_tzs,r.needed_by,r.expires_at,r.status,r.created_at,' +
      't.name AS buyer_name,(SELECT COUNT(*)::int FROM public.rfq_quotes q WHERE q.rfq_id=r.id ' +
      "AND q.status='pending' AND q.valid_until>now()) AS quote_count " +
      'FROM public.rfqs r JOIN public.traders t ON t.id=r.buyer_id WHERE ' + filters.join(' AND ') +
      ' ORDER BY r.created_at DESC LIMIT 100',
      values
    );
    return res.json({ ok: true, requests: rows.rows });
  }));

  app.get('/api/my/rfq-quotes', auth, handler(async (req, res) => {
    const rows = await query(
      'SELECT q.id,q.rfq_id,q.post_id,q.variant_id,q.unit_price_tzs,q.minimum_order_qty,q.delivery_days,' +
      'q.delivery_fee_tzs,q.valid_until,q.notes,q.status,q.created_at,r.product_name,r.quantity,r.unit,' +
      'r.destination_region,r.destination_district,r.status AS rfq_status,p.product_title AS post_title ' +
      'FROM public.rfq_quotes q JOIN public.rfqs r ON r.id=q.rfq_id JOIN public.posts p ON p.id=q.post_id ' +
      'WHERE q.seller_id=$1 ORDER BY q.created_at DESC LIMIT 100',
      [req.trader.id]
    );
    return res.json({ ok: true, quotes: rows.rows });
  }));

  app.post('/api/rfqs', auth, writeLimit, handler(async (req, res) => {
    const value = parseRfqInput(req.body, { regions, categories });
    const id = makeId('RFQ');
    const row = (await query(
      'INSERT INTO public.rfqs(id,buyer_id,product_name,category,specifications,quantity,unit,' +
      'destination_region,destination_district,target_price_tzs,needed_by,expires_at) ' +
      'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::date,now()+($12::int * interval \'1 day\')) RETURNING *',
      [
        id, req.trader.id, value.productName, value.category, value.specifications, value.quantity,
        value.unit, value.destinationRegion, value.destinationDistrict, value.targetPriceTzs,
        value.neededBy, value.validDays
      ]
    )).rows[0];
    return res.status(201).json({ ok: true, request: row });
  }));

  app.post('/api/rfqs/:id/quotes', auth, writeLimit, handler(async (req, res) => {
    const value = parseQuoteInput(req.body);
    const quote = await transaction(async client => {
      const rfq = (await client.query(
        "SELECT * FROM public.rfqs WHERE id=$1 AND status='open' AND expires_at>now() FOR UPDATE",
        [req.params.id]
      )).rows[0];
      if (!rfq) fail(404, 'Ombi halipo au muda wake umeisha.');
      if (rfq.buyer_id === req.trader.id) fail(403, 'Huwezi kujitolea bei kwa ombi lako mwenyewe.');
      const post = (await client.query(
        'SELECT id,business_id,product_title,unit,minimum_order_qty,quantity_increment,allow_wholesale ' +
        'FROM public.posts WHERE id=$1 AND business_id=$2 AND allow_wholesale=true ' +
        'AND expires_at::timestamptz>now() FOR UPDATE',
        [value.postId, req.trader.id]
      )).rows[0];
      if (!post) fail(404, 'Bidhaa haipatikani, imeisha muda au haijawashwa kwa mauzo ya jumla.');
      if (!validatePostQuantity(post, Number(rfq.quantity))) {
        fail(400, 'Kiasi kilichoombwa hakifikii kiwango cha chini au ongezeko la oda la bidhaa yako.');
      }
      const id = makeId('QTE');
      const row = (await client.query(
        'INSERT INTO public.rfq_quotes(id,rfq_id,seller_id,post_id,variant_id,unit_price_tzs,minimum_order_qty,' +
        'delivery_days,delivery_fee_tzs,valid_until,notes) VALUES($1,$2,$3,$4,NULL,$5,$6,$7,$8,' +
        'LEAST(now()+($9::int * interval \'1 day\'),$10::timestamptz),$11) RETURNING *',
        [
          id, rfq.id, req.trader.id, post.id, value.unitPriceTzs,
          Number(post.minimum_order_qty) || 1, value.deliveryDays,
          value.deliveryFeeTzs, value.validDays, rfq.expires_at, value.notes
        ]
      )).rows[0];
      await client.query(
        "INSERT INTO public.notifications(id,user_id,type,title,body,data) VALUES($1,$2,'rfq_quote_received',$3,$4,$5::jsonb)",
        [
          makeId('NTF'), rfq.buyer_id, 'Umepokea nukuu mpya',
          req.trader.name + ' ametuma bei ya ' + rfq.product_name + '.',
          JSON.stringify({ rfqId: rfq.id, quoteId: row.id })
        ]
      );
      return row;
    });
    return res.status(201).json({ ok: true, quote });
  }));

  app.get('/api/rfqs/:id/quotes', auth, handler(async (req, res) => {
    const rfq = (await query(
      'SELECT id,buyer_id,product_name FROM public.rfqs WHERE id=$1',
      [req.params.id]
    )).rows[0];
    if (!rfq) return res.status(404).json({ ok: false, error: 'Ombi halipo.' });
    if (rfq.buyer_id !== req.trader.id) {
      const own = (await query(
        'SELECT 1 FROM public.rfq_quotes WHERE rfq_id=$1 AND seller_id=$2 LIMIT 1',
        [rfq.id, req.trader.id]
      )).rows[0];
      if (!own) return res.status(403).json({ ok: false, error: 'Huna ruhusa ya kuona nukuu za ombi hili.' });
      const ownRows = await query(
        'SELECT q.id,q.rfq_id,q.post_id,q.variant_id,q.unit_price_tzs,q.minimum_order_qty,q.delivery_days,' +
        'q.delivery_fee_tzs,q.valid_until,q.notes,q.status,q.created_at,p.product_title AS post_title,' +
        'p.unit AS post_unit,t.name AS seller_name,t.handle AS seller_handle ' +
        'FROM public.rfq_quotes q JOIN public.posts p ON p.id=q.post_id JOIN public.traders t ON t.id=q.seller_id ' +
        'WHERE q.rfq_id=$1 AND q.seller_id=$2 ORDER BY q.created_at DESC',
        [rfq.id, req.trader.id]
      );
      return res.json({ ok: true, quotes: ownRows.rows, request: rfq });
    }
    const rows = await query(
      'SELECT q.id,q.rfq_id,q.post_id,q.variant_id,q.unit_price_tzs,q.minimum_order_qty,q.delivery_days,' +
      'q.delivery_fee_tzs,q.valid_until,q.notes,q.status,q.created_at,p.product_title AS post_title,' +
      'p.unit AS post_unit,t.name AS seller_name,t.handle AS seller_handle ' +
      'FROM public.rfq_quotes q JOIN public.posts p ON p.id=q.post_id JOIN public.traders t ON t.id=q.seller_id ' +
      'WHERE q.rfq_id=$1 ORDER BY q.unit_price_tzs ASC,q.created_at ASC',
      [rfq.id]
    );
    return res.json({ ok: true, quotes: rows.rows, request: rfq });
  }));

  app.post('/api/rfqs/:id/quotes/:quoteId/accept', auth, writeLimit, handler(async (req, res) => {
    const result = await transaction(async client => {
      const rfq = (await client.query(
        'SELECT * FROM public.rfqs WHERE id=$1 FOR UPDATE',
        [req.params.id]
      )).rows[0];
      if (!rfq) return null;
      if (rfq.buyer_id !== req.trader.id) fail(403, 'Ni mnunuzi aliyeanzisha ombi pekee anayeweza kukubali nukuu.');
      const existing = (await client.query(
        'SELECT id,post_id,business_id,title,qty,total_tzs,status,created_at FROM public.orders WHERE quote_id=$1 AND rfq_id=$2 AND buyer_id=$3',
        [req.params.quoteId, rfq.id, req.trader.id]
      )).rows[0];
      if (existing) return { order: existing, alreadyAccepted: true };
      if (rfq.status !== 'open' || new Date(rfq.expires_at).getTime() <= Date.now()) {
        fail(409, 'Ombi hili limefungwa au muda wake umeisha.');
      }
      const quote = (await client.query(
        'SELECT q.*,p.product_title,p.unit,p.minimum_order_qty AS current_minimum_order_qty,' +
        'p.quantity_increment,p.allow_wholesale,p.expires_at AS post_expires_at,t.name AS shop_name ' +
        'FROM public.rfq_quotes q JOIN public.posts p ON p.id=q.post_id JOIN public.traders t ON t.id=q.seller_id ' +
        'WHERE q.id=$1 AND q.rfq_id=$2 AND q.status=\'pending\' AND q.valid_until>now() FOR UPDATE OF q,p',
        [req.params.quoteId, rfq.id]
      )).rows[0];
      if (!quote) fail(404, 'Nukuu haipatikani au muda wake umeisha.');
      if (new Date(quote.post_expires_at).getTime() <= Date.now()) {
        fail(409, 'Tangazo la muuzaji limeisha muda; nukuu haiwezi kubadilishwa kuwa oda.');
      }
      if (!validatePostQuantity(
        { minimum_order_qty: quote.current_minimum_order_qty, quantity_increment: quote.quantity_increment },
        Number(rfq.quantity)
      )) fail(409, 'Bidhaa imebadilisha kiwango cha chini au ongezeko la oda; wasiliana na muuzaji.');
      const buyerPhone = normalizePhone(req.trader.phone || req.trader.login_identifier);
      if (!buyerPhone) fail(400, 'Ongeza namba ya simu ya Tanzania kwenye akaunti kabla ya kukubali nukuu.');
      const totalTzs = calculateOrderTotal(quote.unit_price_tzs, rfq.quantity, quote.delivery_fee_tzs);
      const orderId = makeId('ORD');
      const destination = [rfq.destination_region, rfq.destination_district].filter(Boolean).join(', ');
      const title = rfq.product_name + ' (jumla)';
      const order = {
        id: orderId, post_id: quote.post_id, business_id: quote.seller_id,
        buyer_id: req.trader.id, shop_name: quote.shop_name, title, qty: Number(rfq.quantity),
        total_tzs: totalTzs, destination, buyer_name: req.trader.name,
        buyer_phone: buyerPhone, status: status.NEW
      };
      await client.query(
        'INSERT INTO public.orders(id,post_id,business_id,buyer_id,shop_name,title,qty,total_tzs,destination,' +
        'buyer_name,buyer_phone,status,unit_price_tzs,rfq_id,quote_id,variant_id) ' +
        'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)',
        [
          order.id, order.post_id, order.business_id, order.buyer_id, order.shop_name, order.title,
          order.qty, order.total_tzs, order.destination, order.buyer_name, order.buyer_phone,
          order.status, quote.unit_price_tzs, rfq.id, quote.id, quote.variant_id || null
        ]
      );
      await client.query(
        'INSERT INTO public.order_events(order_id,actor_id,to_status,note) VALUES($1,$2,$3,$4)',
        [order.id, req.trader.id, status.NEW, 'Oda ya jumla imeundwa baada ya mnunuzi kukubali nukuu.']
      );
      await client.query(
        'UPDATE public.rfq_quotes SET status=CASE WHEN id=$1 THEN \'accepted\' ELSE \'declined\' END,updated_at=now() ' +
        "WHERE rfq_id=$2 AND status='pending'",
        [quote.id, rfq.id]
      );
      await client.query(
        "UPDATE public.rfqs SET status='awarded',updated_at=now() WHERE id=$1",
        [rfq.id]
      );
      await recordMarketplaceOrderCreated(client, order, {
        id: req.trader.id, name: req.trader.name, phone: buyerPhone,
        email: req.trader.email, city: req.trader.city, country: req.trader.country
      });
      await client.query(
        'INSERT INTO public.notifications(id,user_id,type,title,body,data) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [
          makeId('NTF'), req.trader.id, 'rfq_order_created', 'Nukuu imekubaliwa — oda imeundwa',
          'Oda yako ya ' + title + ' imetumwa kwa muuzaji. Fuatilia hali ya oda kwenye Akaunti.',
          JSON.stringify({ orderId: order.id, rfqId: rfq.id, quoteId: quote.id })
        ]
      );
      return { order, alreadyAccepted: false };
    });
    if (!result) return res.status(404).json({ ok: false, error: 'Ombi halipo.' });
    return res.json({
      ok: true, order: result.order, alreadyAccepted: result.alreadyAccepted,
      message: result.alreadyAccepted ? 'Nukuu hii tayari imekubaliwa.' : 'Nukuu imekubaliwa na oda imeundwa.'
    });
  }));
}

module.exports = {
  parseRfqInput, parseQuoteInput, calculateOrderTotal, validDateOnly, validatePostQuantity,
  registerRfqRoutes
};
