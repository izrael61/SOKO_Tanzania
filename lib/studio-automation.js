'use strict';

const crypto = require('node:crypto');

const STATUS = Object.freeze({
  NEW: 'Oda Imetumwa Dukani',
  PROCESSING: 'Inashughulikiwa',
  SHIPPED: 'Imetumwa',
  RECEIVED: 'Imepokelewa',
  CANCELLED: 'Imeghairiwa'
});
const NEXT_STATUS = Object.freeze({
  [STATUS.NEW]: STATUS.PROCESSING,
  [STATUS.PROCESSING]: STATUS.SHIPPED,
  [STATUS.SHIPPED]: STATUS.RECEIVED
});

function makeId(prefix) {
  return prefix + '-' + crypto.randomBytes(10).toString('hex').toUpperCase();
}
function obj(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
function num(value) {
  const valueNum = Number(value);
  return Number.isFinite(valueNum) ? valueNum : 0;
}
function transitionError(from, to, actorRole = 'seller') {
  if (from === to) return null;
  if ([STATUS.RECEIVED, STATUS.CANCELLED].includes(from)) return 'Oda hii tayari imefungwa na haiwezi kubadilishwa.';
  if (to === STATUS.CANCELLED) {
    if (from === STATUS.SHIPPED) return 'Oda iliyokwisha tumwa haiwezi kughairiwa hapa. Rekodi urejeshaji wa bidhaa badala yake.';
    return null;
  }
  if (actorRole === 'buyer') {
    if (from === STATUS.SHIPPED && to === STATUS.RECEIVED) return null;
    return 'Mnunuzi anaweza kuthibitisha kupokea oda iliyotumwa au kughairi kabla ya kutumwa.';
  }
  if (actorRole !== 'seller' && actorRole !== 'admin') return 'Huna ruhusa ya kubadilisha hali ya oda.';
  if (NEXT_STATUS[from] !== to) return 'Badilisha hali ya oda kwa hatua inayofuata: ' + (NEXT_STATUS[from] || 'hakuna hatua nyingine') + '.';
  return null;
}
function customerData(previous, input, options = {}) {
  const old = obj(previous);
  const now = options.now || new Date().toISOString();
  const next = {
    ...old,
    name: String(input.name || old.name || 'Mteja wa SOKO').trim().slice(0, 120),
    phone: String(input.phone || old.phone || '').trim().slice(0, 40),
    email: String(input.email || old.email || '').trim().slice(0, 254).toLowerCase(),
    location: String(input.location || old.location || '').trim().slice(0, 180),
    customerType: old.customerType || 'retail',
    source: old.source || 'marketplace',
    linkedTraderId: String(input.linkedTraderId || old.linkedTraderId || ''),
    sourceChannels: [...new Set([...(Array.isArray(old.sourceChannels) ? old.sourceChannels : []), options.channel || 'marketplace'])],
    firstSeenAt: old.firstSeenAt || now,
    lastContactAt: now,
    ordersCount: num(old.ordersCount),
    totalOrderValueTzs: num(old.totalOrderValueTzs),
    confirmedOrdersCount: num(old.confirmedOrdersCount),
    confirmedOrderValueTzs: num(old.confirmedOrderValueTzs),
    totalSpentTzs: num(old.totalSpentTzs),
    notes: String(old.notes || '').slice(0, 1000)
  };
  if (options.order) {
    next.ordersCount += 1;
    next.totalOrderValueTzs += num(options.order.totalTzs);
    next.lastOrderAt = now;
    next.lastOrderId = options.order.id;
    next.lastOrderValueTzs = num(options.order.totalTzs);
    next.lastOrderStatus = options.order.status || STATUS.NEW;
  }
  if (options.inquiry) {
    next.lastInquiryAt = now;
    next.lastInquiry = String(options.inquiry.subject || options.inquiry.body || '').trim().slice(0, 180);
  }
  if (options.confirmedOrder) {
    next.confirmedOrdersCount += 1;
    next.confirmedOrderValueTzs += num(options.confirmedOrder.totalTzs);
    next.lastPurchaseAt = now;
    next.lastOrderStatus = STATUS.RECEIVED;
  }
  if (options.paymentTzs) {
    next.totalSpentTzs += num(options.paymentTzs);
    next.lastPaymentAt = now;
  }
  return next;
}
function marketplaceSaleData(order, customer, inventory) {
  const total = num(order.total_tzs);
  const qty = Math.max(1, num(order.qty));
  const product = inventory && inventory.product ? inventory.product : null;
  const productData = product ? obj(product.data) : {};
  return {
    saleNo: 'SAL-' + Date.now().toString(36).toUpperCase(),
    saleType: 'retail',
    channel: 'marketplace',
    marketplaceOrderId: order.id,
    customerId: customer ? customer.record_id : null,
    customerName: order.buyer_name,
    customerPhone: order.buyer_phone,
    items: [{
      productId: product ? product.record_id : null,
      productName: String(order.title || 'Bidhaa ya sokoni').slice(0, 120),
      sku: String(productData.sku || '').slice(0, 60),
      unit: String(productData.unit || 'Kipande').slice(0, 40),
      qty,
      unitPriceTzs: Math.round(total / qty),
      unitCostTzs: num(productData.costPriceTzs),
      lineTotalTzs: total
    }],
    subtotalTzs: total,
    discountTzs: 0,
    totalTzs: total,
    paidTzs: 0,
    balanceTzs: total,
    paymentStatus: 'unpaid',
    paymentMethod: '',
    inventorySyncStatus: inventory && inventory.synced ? 'synced' : 'not_linked',
    notes: 'Imeundwa moja kwa moja baada ya mnunuzi kuthibitisha kupokea oda.',
    soldAt: new Date().toISOString()
  };
}
function marketplaceInvoiceData(order, sale) {
  return {
    invoiceNo: 'INV-' + Date.now().toString(36).toUpperCase(),
    marketplaceOrderId: order.id,
    customerId: sale.customerId,
    customerName: order.buyer_name,
    customerPhone: order.buyer_phone,
    items: sale.items,
    subtotalTzs: num(order.total_tzs),
    discountTzs: 0,
    totalTzs: num(order.total_tzs),
    paidTzs: 0,
    balanceTzs: num(order.total_tzs),
    status: 'unpaid',
    dueDate: '',
    notes: 'Invoice iliyoundwa moja kwa moja kutoka oda ya SOKO Marketplace.',
    issuedAt: new Date().toISOString()
  };
}
async function notify(client, userId, type, title, body, data = {}) {
  if (!userId) return;
  await client.query(
    'INSERT INTO public.notifications(id,user_id,type,title,body,data) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [makeId('NTF'), userId, type, title, body, JSON.stringify(data)]
  );
}
async function upsertMarketplaceCustomer(client, options) {
  const traderId = options.traderId;
  const linkedTraderId = options.linkedTraderId || '';
  const phone = String(options.phone || '').replace(/\D/g, '');
  const lockKey = linkedTraderId || phone || String(options.name || 'unknown');
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [traderId, lockKey]);

  let existing = null;
  if (linkedTraderId) {
    existing = (await client.query(
      "SELECT * FROM public.studio_records WHERE trader_id=$1 AND record_type='customer' AND archived=false AND data->>'linkedTraderId'=$2 ORDER BY created_at LIMIT 1 FOR UPDATE",
      [traderId, linkedTraderId]
    )).rows[0] || null;
  }
  if (!existing && phone) {
    existing = (await client.query(
      "SELECT * FROM public.studio_records WHERE trader_id=$1 AND record_type='customer' AND archived=false AND regexp_replace(COALESCE(data->>'phone',''),'\\D','','g')=$2 ORDER BY created_at LIMIT 1 FOR UPDATE",
      [traderId, phone]
    )).rows[0] || null;
  }

  const data = customerData(existing ? obj(existing.data) : {}, {
    name: options.name, phone: options.phone, email: options.email,
    location: options.location, linkedTraderId
  }, {
    channel: options.channel || 'marketplace',
    order: options.order, inquiry: options.inquiry,
    confirmedOrder: options.confirmedOrder, paymentTzs: options.paymentTzs
  });
  if (existing) {
    await client.query(
      'UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3',
      [JSON.stringify(data), existing.record_id, traderId]
    );
    return {record_id: existing.record_id, data};
  }
  const recordId = makeId('CUS');
  const inserted = await client.query(
    "INSERT INTO public.studio_records(record_id,trader_id,record_type,data) VALUES($1,$2,'customer',$3::jsonb) RETURNING record_id,data",
    [recordId, traderId, JSON.stringify(data)]
  );
  return inserted.rows[0];
}
async function recordMarketplaceOrderCreated(client, order, buyer) {
  const customer = await upsertMarketplaceCustomer(client, {
    traderId: order.business_id, linkedTraderId: order.buyer_id,
    name: order.buyer_name || buyer.name, phone: order.buyer_phone || buyer.phone,
    email: buyer.email, location: order.destination || buyer.city,
    channel: 'marketplace',
    order: {id: order.id, totalTzs: order.total_tzs, status: order.status}
  });
  await notify(
    client, order.business_id, 'new_order', 'Oda mpya imeingia',
    order.buyer_name + ' ameagiza ' + order.title + ' (x' + order.qty + ') — TZS ' + num(order.total_tzs).toLocaleString('en-US') + '.',
    {orderId: order.id, buyerId: order.buyer_id, source: 'marketplace'}
  );
  return customer;
}
async function linkMarketplacePostToInventory(client, traderId, post) {
  const matches = await client.query(
    "SELECT record_id,data FROM public.studio_records WHERE trader_id=$1 AND record_type='product' AND archived=false AND lower(btrim(COALESCE(data->>'name','')))=lower(btrim($2)) ORDER BY created_at DESC LIMIT 2 FOR UPDATE",
    [traderId, post.product_title]
  );
  if (matches.rows.length !== 1) return null;
  const row = matches.rows[0];
  const data = {...obj(row.data), marketplacePostId: post.id, marketplaceLinkedAt: new Date().toISOString()};
  await client.query(
    'UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3',
    [JSON.stringify(data), row.record_id, traderId]
  );
  return row.record_id;
}
async function findOrderInventoryProduct(client, order) {
  const linked = await client.query(
    "SELECT record_id,data FROM public.studio_records WHERE trader_id=$1 AND record_type='product' AND archived=false AND data->>'marketplacePostId'=$2 LIMIT 1 FOR UPDATE",
    [order.business_id, order.post_id]
  );
  if (linked.rows[0]) return linked.rows[0];
  const matches = await client.query(
    "SELECT record_id,data FROM public.studio_records WHERE trader_id=$1 AND record_type='product' AND archived=false AND lower(btrim(COALESCE(data->>'name','')))=lower(btrim($2)) ORDER BY created_at DESC LIMIT 2 FOR UPDATE",
    [order.business_id, order.title]
  );
  return matches.rows.length === 1 ? matches.rows[0] : null;
}
function selectStockBranch(productData, requiredQty) {
  const data = obj(productData);
  const required = num(requiredQty);
  const explicit = String(data.branchId || '').trim();
  const hasBranchMap = data.stockByBranch && typeof data.stockByBranch === 'object' && !Array.isArray(data.stockByBranch);
  const stocks = hasBranchMap
    ? {...data.stockByBranch}
    : {[explicit || 'general']: num(data.stockQty)};
  let key = '';
  if (explicit) {
    key = explicit;
  } else if (Object.prototype.hasOwnProperty.call(stocks,'general')) {
    key = 'general';
  } else {
    const enough = Object.keys(stocks).filter(function (branch) {
      return num(stocks[branch]) >= required;
    }).sort(function (a,b) {
      return num(stocks[b]) - num(stocks[a]) || a.localeCompare(b);
    });
    key = enough[0] || Object.keys(stocks).sort(function (a,b) {
      return num(stocks[b]) - num(stocks[a]) || a.localeCompare(b);
    })[0] || 'general';
  }
  const available = num(stocks[key]);
  const total = Object.values(stocks).reduce(function (sum,value) { return sum + Math.max(0,num(value)); },0);
  return {
    ok: available >= required,
    key,
    branchId: key === 'general' ? '' : key,
    availableQty: available,
    totalAvailableQty: total
  };
}
async function dispatchMarketplaceOrder(client, order) {
  const alreadyMoved = await client.query(
    "SELECT m.product_id,r.data FROM public.studio_stock_movements m JOIN public.studio_records r ON r.record_id=m.product_id WHERE m.trader_id=$1 AND m.reference_id=$2 AND m.movement_type='sale' LIMIT 1",
    [order.business_id, order.id]
  );
  let inventory = {synced: false, product: null};
  if (alreadyMoved.rows[0]) {
    inventory = {synced: true, product: {record_id: alreadyMoved.rows[0].product_id, data: alreadyMoved.rows[0].data}};
  } else {
    const product = await findOrderInventoryProduct(client, order);
    if (product) {
      const data = obj(product.data);
      const qty = num(order.qty);
      const selected = selectStockBranch(data,qty);
      const branchId = selected.branchId;
      const key = selected.key;
      const branchStocks = data.stockByBranch && typeof data.stockByBranch === 'object' && !Array.isArray(data.stockByBranch)
        ? {...data.stockByBranch} : {[key]:num(data.stockQty)};
      const before = selected.availableQty;
      if (!selected.ok) {
        return {ok:false, status:409, error:'Stock haitoshi kutuma ' + order.title + '. Stock kwenye tawi ' + (branchId||'kuu') + ': ' + before + ', jumla ya matawi: ' + selected.totalAvailableQty + ', inayohitajika: ' + qty + '. Ongeza stock au chagua bidhaa/tawi sahihi.'};
      }
      const after = Math.round((before - qty) * 1000) / 1000;
      branchStocks[key] = after;
      const totalStock = Object.values(branchStocks).reduce((sum, value) => sum + Math.max(0, num(value)), 0);
      const updated = {...data, stockByBranch: branchStocks, stockQty: Math.round(totalStock * 1000) / 1000};
      await client.query(
        'UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3',
        [JSON.stringify(updated), product.record_id, order.business_id]
      );
      await client.query(
        "INSERT INTO public.studio_stock_movements(movement_id,trader_id,product_id,movement_type,quantity_change,quantity_after,reference_id,note,branch_id) VALUES($1,$2,$3,'sale',$4,$5,$6,$7,$8)",
        [makeId('MOV'), order.business_id, product.record_id, -qty, after, order.id, 'Oda ya Marketplace imetumwa', branchId || null]
      );
      inventory = {synced:true, branchId, product:{record_id:product.record_id,data:updated}};
      if (after <= num(updated.reorderLevel)) {
        await notify(client, order.business_id, 'low_stock', 'Tahadhari ya stock', updated.name + ' imefikia kiwango cha chini (' + after + ').', {productId:product.record_id,orderId:order.id});
      }
    }
  }

  const delivery = await client.query(
    "SELECT record_id,data FROM public.studio_records WHERE trader_id=$1 AND record_type='delivery' AND data->>'marketplaceOrderId'=$2 AND archived=false LIMIT 1 FOR UPDATE",
    [order.business_id, order.id]
  );
  const deliveryData = {
    recipientName: order.buyer_name, recipientPhone: order.buyer_phone,
    address: order.destination, area: order.destination,
    deliveryPartner: '', partnerPhone: '', status: 'in_transit',
    deliveryFeeTzs: 0, referenceId: order.id, marketplaceOrderId: order.id,
    inventorySyncStatus: inventory.synced ? 'synced' : 'not_linked',
    branchId: inventory.synced ? (inventory.branchId || '') : '',
    productName: order.title, quantity: num(order.qty),
    notes: 'Imetengenezwa moja kwa moja wakati oda ilipoandikwa imetumwa.'
  };
  if (delivery.rows[0]) {
    await client.query('UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3',
      [JSON.stringify({...obj(delivery.rows[0].data),...deliveryData}), delivery.rows[0].record_id, order.business_id]);
  } else {
    await client.query(
      "INSERT INTO public.studio_records(record_id,trader_id,record_type,data) VALUES($1,$2,'delivery',$3::jsonb)",
      [makeId('DLV'),order.business_id,JSON.stringify(deliveryData)]
    );
  }
  if (!inventory.synced) await notify(client, order.business_id, 'inventory_not_linked', 'Bidhaa haijaunganishwa na inventory', 'Oda ya ' + order.title + ' imetumwa, lakini hakuna bidhaa moja ya Studio iliyolingana na tangazo. Stock haijapunguzwa kiotomatiki; hakiki inventory.', {orderId:order.id,postId:order.post_id});
  await notify(client, order.buyer_id, 'order_shipped', 'Oda yako imetumwa', 'Muuzaji ametuma ' + order.title + '. Utaarifiwa hatua inayofuata.', {orderId:order.id,status:STATUS.SHIPPED});
  return {ok:true,inventory};
}
async function completeMarketplaceOrder(client, order) {
  const customer = await upsertMarketplaceCustomer(client, {
    traderId: order.business_id, linkedTraderId: order.buyer_id,
    name: order.buyer_name, phone: order.buyer_phone,
    location: order.destination, channel: 'marketplace',
    confirmedOrder: {id:order.id,totalTzs:order.total_tzs}
  });
  const existingSale = await client.query(
    "SELECT record_id,data FROM public.studio_records WHERE trader_id=$1 AND record_type='sale' AND archived=false AND data->>'marketplaceOrderId'=$2 LIMIT 1 FOR UPDATE",
    [order.business_id,order.id]
  );
  let saleData;
  if (existingSale.rows[0]) {
    saleData = obj(existingSale.rows[0].data);
  } else {
    const movement = await client.query(
      "SELECT m.product_id,r.data FROM public.studio_stock_movements m JOIN public.studio_records r ON r.record_id=m.product_id WHERE m.trader_id=$1 AND m.reference_id=$2 AND m.movement_type='sale' LIMIT 1",
      [order.business_id,order.id]
    );
    saleData = marketplaceSaleData(order, customer, movement.rows[0] ? {synced:true,product:{record_id:movement.rows[0].product_id,data:movement.rows[0].data}} : {synced:false,product:null});
    await client.query(
      "INSERT INTO public.studio_records(record_id,trader_id,record_type,data) VALUES($1,$2,'sale',$3::jsonb)",
      [makeId('SAL'),order.business_id,JSON.stringify(saleData)]
    );
  }
  const existingInvoice = await client.query(
    "SELECT record_id FROM public.studio_records WHERE trader_id=$1 AND record_type='invoice' AND archived=false AND data->>'marketplaceOrderId'=$2 LIMIT 1 FOR UPDATE",
    [order.business_id,order.id]
  );
  if (!existingInvoice.rows[0]) {
    await client.query(
      "INSERT INTO public.studio_records(record_id,trader_id,record_type,data) VALUES($1,$2,'invoice',$3::jsonb)",
      [makeId('INV'),order.business_id,JSON.stringify(marketplaceInvoiceData(order,saleData))]
    );
  }
  await client.query(
    "UPDATE public.studio_records SET data=jsonb_set(data,'{status}','\"delivered\"'::jsonb),updated_at=now() WHERE trader_id=$1 AND record_type='delivery' AND data->>'marketplaceOrderId'=$2 AND archived=false",
    [order.business_id,order.id]
  );
  await notify(client, order.business_id, 'order_received', 'Oda imekamilika', order.title + ' imepokelewa na mnunuzi. Sale na invoice zimeongezwa kwenye Studio.', {orderId:order.id});
  await notify(client, order.buyer_id, 'order_received', 'Umethibitisha kupokea oda', 'Asante. Oda yako ya ' + order.title + ' imefungwa.', {orderId:order.id});
  return {customer,saleData};
}
async function updateCustomerPayment(client, traderId, customerId, amount) {
  if (!customerId || num(amount) <= 0) return;
  const row = (await client.query(
    "SELECT record_id,data FROM public.studio_records WHERE trader_id=$1 AND record_type='customer' AND record_id=$2 AND archived=false FOR UPDATE",
    [traderId,customerId]
  )).rows[0];
  if (!row) return;
  const data = {...obj(row.data),totalSpentTzs:num(row.data.totalSpentTzs)+num(amount),lastPaymentAt:new Date().toISOString()};
  await client.query('UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3',
    [JSON.stringify(data),customerId,traderId]);
}
async function updateCustomerSaleStats(client, traderId, customerId, totalTzs, paidTzs, saleAt) {
  if (!customerId) return;
  const row = (await client.query(
    "SELECT record_id,data FROM public.studio_records WHERE trader_id=$1 AND record_type='customer' AND record_id=$2 AND archived=false FOR UPDATE",
    [traderId,customerId]
  )).rows[0];
  if (!row) return;
  const data = {...obj(row.data),
    ordersCount:num(row.data.ordersCount)+1,
    totalOrderValueTzs:num(row.data.totalOrderValueTzs)+num(totalTzs),
    totalSpentTzs:num(row.data.totalSpentTzs)+num(paidTzs),
    lastPurchaseAt:saleAt || new Date().toISOString()
  };
  await client.query('UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3',
    [JSON.stringify(data),customerId,traderId]);
}
async function updateSupplierPayment(client, traderId, supplierId, amount) {
  if (!supplierId || num(amount)<=0) return;
  const row=(await client.query("SELECT record_id,data FROM public.studio_records WHERE trader_id=$1 AND record_type='supplier' AND record_id=$2 AND archived=false FOR UPDATE",[traderId,supplierId])).rows[0];
  if(!row)return;
  const data={...obj(row.data),totalPaidTzs:num(row.data.totalPaidTzs)+num(amount),lastPaymentAt:new Date().toISOString()};
  await client.query('UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3',[JSON.stringify(data),supplierId,traderId]);
}
async function updateSupplierPurchaseStats(client, traderId, supplierId, totalTzs, paidTzs) {
  if (!supplierId) return;
  const row = (await client.query(
    "SELECT record_id,data FROM public.studio_records WHERE trader_id=$1 AND record_type='supplier' AND record_id=$2 AND archived=false FOR UPDATE",
    [traderId,supplierId]
  )).rows[0];
  if (!row) return;
  const data = {...obj(row.data),
    purchasesCount:num(row.data.purchasesCount)+1,
    totalPurchasedTzs:num(row.data.totalPurchasedTzs)+num(totalTzs),
    totalPaidTzs:num(row.data.totalPaidTzs)+num(paidTzs),
    lastPurchaseAt:new Date().toISOString()
  };
  await client.query('UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3',
    [JSON.stringify(data),supplierId,traderId]);
}
async function recordMarketplaceInquiry(client, conversation, customer, messageText) {
  const customerRecord = await upsertMarketplaceCustomer(client, {
    traderId: conversation.trader_id, linkedTraderId: conversation.customer_id,
    name: customer.name, phone: customer.phone, email: customer.email,
    location: customer.city, channel: 'messages',
    inquiry: {subject:conversation.subject,body:messageText}
  });
  await notify(client, conversation.trader_id, 'customer_message', 'Ujumbe mpya wa mteja',
    customer.name + ': ' + String(messageText || conversation.subject || 'Ameanzisha mazungumzo.').slice(0,180),
    {conversationId:conversation.id,customerId:customerRecord.record_id});
  return customerRecord;
}

module.exports = {
  STATUS, NEXT_STATUS, transitionError, customerData, marketplaceSaleData, marketplaceInvoiceData, selectStockBranch,
  recordMarketplaceOrderCreated, linkMarketplacePostToInventory,
  dispatchMarketplaceOrder, completeMarketplaceOrder,
  recordMarketplaceInquiry, updateCustomerPayment,
  updateCustomerSaleStats, updateSupplierPurchaseStats, updateSupplierPayment
};
