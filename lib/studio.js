'use strict';

const crypto = require('node:crypto');
const {resolveGatewayChatModel,formatGatewayCompletionFailure}=require('./ai-gateway');
const {updateCustomerPayment,updateCustomerSaleStats,updateSupplierPurchaseStats,updateSupplierPayment}=require('./studio-automation');

const RECORD_TYPES = new Set([
  'product','customer','supplier','branch','employee','sale','purchase',
  'invoice','delivery','expense','income','promotion'
]);
const ID_PREFIX = {
  product:'PRD', customer:'CUS', supplier:'SUP', branch:'BRN', employee:'EMP',
  sale:'SAL', purchase:'PUR', invoice:'INV', delivery:'DLV',
  expense:'EXP', income:'INC', promotion:'PRO'
};
const ORDER_STATUSES = new Set([
  'Oda Imetumwa Dukani','Inashughulikiwa','Imetumwa','Imepokelewa','Imeghairiwa'
]);
const STAFF_ROLES = new Set(['owner','manager','sales','inventory','finance','delivery','marketing','viewer']);
const STAFF_PERMISSIONS = new Set(['dashboard','products','sales','orders','customers','finance','wholesale','suppliers','invoices','deliveries','team','marketing']);

function id(prefix) { return prefix + '-' + crypto.randomBytes(10).toString('hex').toUpperCase(); }
function text(value, max = 240) { return String(value == null ? '' : value).trim().slice(0, max); }
function money(value, allowZero = true) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < (allowZero ? 0 : 1) || n > 1000000000) {
    const error = new Error('Weka kiasi sahihi cha TZS.');
    error.status = 400;
    throw error;
  }
  return n;
}
function quantity(value, allowZero = true) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < (allowZero ? 0 : 0.001) || n > 100000000 || Math.round(n * 1000) !== n * 1000) {
    const error = new Error('Weka kiasi sahihi cha bidhaa (hadi desimali 3).');
    error.status = 400;
    throw error;
  }
  return n;
}
function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}
function rowData(row) {
  if (!row) return null;
  const data = typeof row.data === 'string' ? JSON.parse(row.data) : (row.data || {});
  return { id:row.record_id, type:row.record_type, data, archived:Boolean(row.archived), createdAt:row.created_at, updatedAt:row.updated_at };
}
function makeHandler(fn) {
  return (req,res,next) => Promise.resolve(fn(req,res,next)).catch(error => {
    if (error && error.status) return res.status(error.status).json({ok:false,error:error.message});
    if (error && error.code === '23505') return res.status(409).json({ok:false,error:'SKU au barcode hii tayari imetumika kwenye bidhaa nyingine ya biashara yako.'});
    console.error('[SOKO Studio]', error && error.message ? error.message : error);
    return next(error);
  });
}
async function insertRecord(client, traderId, type, data, recordId = id(ID_PREFIX[type])) {
  const result = await client.query(
    'INSERT INTO public.studio_records(record_id,trader_id,record_type,data) VALUES($1,$2,$3,$4::jsonb) RETURNING *',
    [recordId,traderId,type,JSON.stringify(data)]
  );
  return rowData(result.rows[0]);
}
async function getRecord(client, traderId, recordId, lock = false) {
  const result = await client.query(
    'SELECT * FROM public.studio_records WHERE record_id=$1 AND trader_id=$2 AND archived=false' + (lock ? ' FOR UPDATE' : ''),
    [recordId,traderId]
  );
  return result.rows[0] || null;
}
async function getBranch(client, traderId, branchId) {
  if (!branchId) return null;
  const result = await client.query(
    "SELECT record_id,data FROM public.studio_records WHERE record_id=$1 AND trader_id=$2 AND record_type='branch' AND archived=false",
    [branchId,traderId]
  );
  return result.rows[0] || null;
}
async function ensureRelated(client, traderId, recordId, type, label) {
  if (!recordId) return null;
  const result = await client.query(
    'SELECT record_id,data FROM public.studio_records WHERE record_id=$1 AND trader_id=$2 AND record_type=$3 AND archived=false',
    [recordId,traderId,type]
  );
  if (!result.rows[0]) fail(400, label + ' aliyechaguliwa hapatikani kwenye biashara yako.');
  return result.rows[0];
}
function normalizeSimple(type, input, previous = {}) {
  const v = {...previous, ...(input || {})};
  if (type === 'product') {
    const name = text(v.name,120);
    if (name.length < 2) fail(400,'Weka jina la bidhaa.');
    const costPriceTzs = money(v.costPriceTzs ?? 0);
    const sellingPriceTzs = money(v.sellingPriceTzs ?? 0, false);
    const wholesalePriceTzs = money(v.wholesalePriceTzs ?? 0);
    const stockQty = quantity(v.stockQty ?? 0);
    const reorderLevel = quantity(v.reorderLevel ?? 0);
    const branchId = text(v.branchId,100);
    const branchKey = branchId || 'general';
    let stockByBranch = previous.stockByBranch && typeof previous.stockByBranch === 'object' ? {...previous.stockByBranch} : {};
    if (input && Object.prototype.hasOwnProperty.call(input,'stockQty')) {
      stockByBranch[branchKey] = stockQty;
    } else if (!Object.keys(stockByBranch).length) {
      stockByBranch.general = stockQty;
    }
    const totalStock = Object.values(stockByBranch).reduce((sum,n)=>sum+Math.max(0,Number(n)||0),0);
    return {
      name,sku:text(v.sku,60).toUpperCase(),barcode:text(v.barcode,80),
      category:text(v.category,80),description:text(v.description,1500),
      unit:text(v.unit || 'Kipande',40),costPriceTzs,sellingPriceTzs,
      wholesalePriceTzs,minimumOrderQty:quantity(v.minimumOrderQty ?? 1,false),
      stockQty:totalStock,reorderLevel,branchId,stockByBranch,
      isActive:v.isActive !== false
    };
  }
  if (type === 'customer') {
    const name = text(v.name,120);
    if (name.length < 2) fail(400,'Weka jina la mteja.');
    return {name,phone:text(v.phone,40),email:text(v.email,254).toLowerCase(),
      location:text(v.location,180),customerType:text(v.customerType || 'retail',30),
      notes:text(v.notes,1000),creditLimitTzs:money(v.creditLimitTzs ?? 0),
      linkedTraderId:text(v.linkedTraderId,120),source:text(v.source||'manual',30),
      sourceChannels:Array.isArray(v.sourceChannels)?[...new Set(v.sourceChannels.map(x=>text(x,30)))]:[],
      ordersCount:Math.max(0,Number(v.ordersCount)||0),totalOrderValueTzs:money(v.totalOrderValueTzs??0),
      confirmedOrdersCount:Math.max(0,Number(v.confirmedOrdersCount)||0),confirmedOrderValueTzs:money(v.confirmedOrderValueTzs??0),
      totalSpentTzs:money(v.totalSpentTzs??0),lastOrderAt:text(v.lastOrderAt,40),
      lastOrderId:text(v.lastOrderId,120),lastOrderStatus:text(v.lastOrderStatus,40),
      lastInquiryAt:text(v.lastInquiryAt,40),lastInquiry:text(v.lastInquiry,180),
      lastPaymentAt:text(v.lastPaymentAt,40),lastPurchaseAt:text(v.lastPurchaseAt,40)};
  }
  if (type === 'supplier') {
    const name = text(v.name,120);
    if (name.length < 2) fail(400,'Weka jina la supplier.');
    return {name,contactName:text(v.contactName,120),phone:text(v.phone,40),
      email:text(v.email,254).toLowerCase(),location:text(v.location,180),
      notes:text(v.notes,1000),paymentTerms:text(v.paymentTerms,100),
      purchasesCount:Math.max(0,Number(v.purchasesCount)||0),
      totalPurchasedTzs:money(v.totalPurchasedTzs??0),totalPaidTzs:money(v.totalPaidTzs??0),
      lastPurchaseAt:text(v.lastPurchaseAt,40),lastPaymentAt:text(v.lastPaymentAt,40)};
  }
  if (type === 'branch') {
    const name = text(v.name,100);
    if (name.length < 2) fail(400,'Weka jina la tawi.');
    return {name,code:text(v.code,40).toUpperCase(),address:text(v.address,220),
      phone:text(v.phone,40),managerName:text(v.managerName,120),isMain:Boolean(v.isMain),
      isActive:v.isActive !== false};
  }
  if (type === 'employee') {
    const name = text(v.name,120);
    if (name.length < 2) fail(400,'Weka jina la mfanyakazi.');
    const role = STAFF_ROLES.has(v.role) ? v.role : 'viewer';
    const permissions = Array.isArray(v.permissions)
      ? [...new Set(v.permissions.map(x=>text(x,40)).filter(x=>STAFF_PERMISSIONS.has(x)))] : [];
    return {name,email:text(v.email,254).toLowerCase(),phone:text(v.phone,40),
      role,branchId:text(v.branchId,100),permissions,active:v.active !== false,
      notes:text(v.notes,800),loginEnabled:false};
  }
  if (type === 'delivery') {
    const recipientName=text(v.recipientName,120),address=text(v.address,240);
    if (!recipientName || !address) fail(400,'Jaza jina la mpokeaji na anwani ya usafirishaji.');
    const status = ['pending','assigned','in_transit','delivered','failed','cancelled'].includes(v.status) ? v.status : 'pending';
    return {recipientName,recipientPhone:text(v.recipientPhone,40),address,
      area:text(v.area,100),deliveryPartner:text(v.deliveryPartner,120),
      partnerPhone:text(v.partnerPhone,40),status,deliveryFeeTzs:money(v.deliveryFeeTzs ?? 0),
      referenceId:text(v.referenceId,100),notes:text(v.notes,1000)};
  }
  if (type === 'promotion') {
    const title=text(v.title,120);
    if (!title) fail(400,'Weka jina la ofa.');
    return {title,description:text(v.description,1000),discountType:['percentage','fixed'].includes(v.discountType)?v.discountType:'percentage',
      discountValue:money(v.discountValue ?? 0),code:text(v.code,40).toUpperCase(),
      startsAt:text(v.startsAt,40),endsAt:text(v.endsAt,40),
      status:['draft','active','scheduled','ended'].includes(v.status)?v.status:'draft',
      usageLimit:Math.max(0,Math.floor(Number(v.usageLimit)||0))};
  }
  if (type === 'expense' || type === 'income') {
    const amountTzs=money(v.amountTzs ?? 0,false);
    return {amountTzs,category:text(v.category || (type==='income'?'Other income':'Operating expense'),80),
      description:text(v.description,300),account:text(v.account || 'cash',40),
      paymentMethod:text(v.paymentMethod || 'cash',40),transactionDate:text(v.transactionDate || new Date().toISOString().slice(0,10),20),
      reference:text(v.reference,100),sourceType:'manual',sourceId:''};
  }
  fail(400,'Aina hii ya taarifa haiwezi kuhaririwa moja kwa moja.');
}
async function recordStockMovement(client, traderId, productId, movementType, change, after, referenceId, note, branchId) {
  await client.query(
    'INSERT INTO public.studio_stock_movements(movement_id,trader_id,product_id,movement_type,quantity_change,quantity_after,reference_id,note,branch_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [id('MOV'),traderId,productId,movementType,change,after,referenceId || null,text(note,300),branchId || null]
  );
}
async function updateProductStock(client, traderId, productRow, change, branchId, movementType, referenceId, note) {
  const product = rowData(productRow);
  const d = product.data;
  const key = branchId || 'general';
  const branches = d.stockByBranch && typeof d.stockByBranch === 'object' ? {...d.stockByBranch} : {general:Number(d.stockQty)||0};
  const previous = Number(branches[key] || 0);
  const next = Math.round((previous + change) * 1000) / 1000;
  if (next < 0) fail(409,'Stock haitoshi kwa bidhaa: ' + d.name + '. Iliyopo: ' + previous + '.');
  branches[key] = next;
  const total = Object.values(branches).reduce((sum,n)=>sum+Math.max(0,Number(n)||0),0);
  const updated = {...d,stockByBranch:branches,stockQty:Math.round(total*1000)/1000};
  await client.query('UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3',
    [JSON.stringify(updated),product.id,traderId]);
  if (change !== 0) await recordStockMovement(client,traderId,product.id,movementType,change,next,referenceId,note,branchId);
  return updated;
}
async function buildItems(client, traderId, inputItems, mode, branchId) {
  if (!Array.isArray(inputItems) || !inputItems.length || inputItems.length > 40) fail(400,'Chagua angalau bidhaa moja (zisizidi 40).');
  const items=[];
  for (const line of inputItems) {
    const productId=text(line.productId,120), qty=quantity(line.qty ?? line.quantity ?? 0,false);
    const productRow=await getRecord(client,traderId,productId,true);
    if (!productRow || productRow.record_type !== 'product') fail(400,'Moja ya bidhaa ulizochagua haipatikani.');
    const productData=JSON.parse(JSON.stringify(productRow.data || {}));
    if (productData.isActive === false) fail(400,'Bidhaa ' + productData.name + ' haipo hewani kwenye orodha yako.');
    const stockBranchId = branchId || text(productData.branchId,100);
    if (mode==='sale' && line.priceType==='wholesale' && qty < Number(productData.minimumOrderQty || 1)) {
      fail(400,'Kiwango cha chini cha oda ya jumla kwa ' + productData.name + ' ni ' + Number(productData.minimumOrderQty || 1) + ' ' + (productData.unit || 'vipande') + '.');
    }
    const cost=Number(productData.costPriceTzs)||0;
    let unitPrice=Number(productData.sellingPriceTzs)||0;
    if (mode==='sale' && line.priceType==='wholesale' && Number(productData.wholesalePriceTzs)>0) unitPrice=Number(productData.wholesalePriceTzs);
    if (mode==='sale' && line.unitPriceTzs != null) unitPrice=money(line.unitPriceTzs,false);
    if (mode==='invoice' && line.unitPriceTzs != null) unitPrice=money(line.unitPriceTzs,false);
    if (mode==='purchase') unitPrice=line.unitCostTzs != null ? money(line.unitCostTzs,false) : cost;
    if (unitPrice <= 0) fail(400,'Weka bei ya bidhaa ' + productData.name + ' kabla ya kuendelea.');
    if (mode==='sale') await updateProductStock(client,traderId,productRow,-qty,stockBranchId,'sale',null,'Uuzaji');
    if (mode==='purchase') await updateProductStock(client,traderId,productRow,qty,stockBranchId,'purchase',null,'Manunuzi');
    items.push({productId,productName:text(productData.name,120),sku:text(productData.sku,60),
      unit:text(productData.unit || 'Kipande',40),qty,unitPriceTzs:unitPrice,
      unitCostTzs:cost,lineTotalTzs:Math.round(qty*unitPrice)});
  }
  return items;
}
function totals(items, discountInput) {
  const subtotalTzs=items.reduce((sum,item)=>sum+item.lineTotalTzs,0);
  const discountTzs=money(discountInput ?? 0);
  if (discountTzs > subtotalTzs) fail(400,'Punguzo haliwezi kuzidi jumla ya bidhaa.');
  return {subtotalTzs,discountTzs,totalTzs:subtotalTzs-discountTzs};
}

function registerStudioRoutes(app, deps) {
  const {auth,query,transaction,rateLimit}=deps;
  const permissionFor = async req => {
    const route=String(req.path||'');
    if(route.includes('/stock-adjustments')||route.includes('/stock-movements')) return 'inventory';
    if(route.includes('/notifications')||route.includes('/ai/assistant')) return 'dashboard';
    if(route.includes('/marketplace-orders')) return 'orders';
    if(route.includes('/payments')) {
      const row=req.params.id ? (await query('SELECT record_type FROM public.studio_records WHERE record_id=$1 AND trader_id=$2',[text(req.params.id,120),req.trader.id])).rows[0] : null;
      return row && row.record_type==='invoice' ? 'invoices' : 'finance';
    }
    if(route.includes('/records')) {
      let type=text(req.query.type||req.body?.type,30);
      if(!type&&req.params.id) {
        const row=(await query('SELECT record_type FROM public.studio_records WHERE record_id=$1 AND trader_id=$2',[text(req.params.id,120),req.trader.id])).rows[0];
        type=row?.record_type||'';
      }
      return ({product:'products',customer:'customers',supplier:'suppliers',branch:'team',employee:'team',
        sale:'sales',purchase:'suppliers',invoice:'invoices',delivery:'deliveries',expense:'finance',income:'finance',promotion:'marketing'})[type]||'dashboard';
    }
    return 'dashboard';
  };
  const businessAuth=(req,res,next)=>auth(req,res,async()=>{
    if(!['wholesaler','retailer'].includes(String(req.trader.account_type||'').toLowerCase())) {
      return res.status(403).json({ok:false,error:'Trader Studio inapatikana kwa akaunti za wholesaler na retailer pekee.'});
    }
    if(req.staff) {
      try {
        const permission=await permissionFor(req);
        if(!req.staff.permissions.includes(permission)) {
          return res.status(403).json({ok:false,error:'Huna ruhusa ya kufungua sehemu hii ya Trader Studio.'});
        }
      } catch(error) { return next(error); }
    }
    return next();
  });
  const handler=makeHandler;
  const writeLimit=rateLimit({windowMs:60000,max:40,keyPrefix:'studio_write'});
  const aiLimit=rateLimit({windowMs:60000,max:12,keyPrefix:'studio_ai'});

  app.get('/api/studio/summary',businessAuth,handler(async(req,res)=>{
    const traderId=req.trader.id;
    const [records,orders,posts,orderStats,crmStats,inquiryStats]=await Promise.all([
      query("SELECT record_id,record_type,data,created_at FROM public.studio_records WHERE trader_id=$1 AND archived=false ORDER BY created_at DESC LIMIT 1000",[traderId]),
      query("SELECT id,status,total_tzs,created_at FROM public.orders WHERE business_id=$1 ORDER BY created_at DESC LIMIT 300",[traderId]),
      query("SELECT id,impressions,expires_at FROM public.posts WHERE business_id=$1 AND (expires_at IS NULL OR expires_at::timestamptz>now())",[traderId]),
      query("SELECT COUNT(*)::int AS total_count,COUNT(*) FILTER (WHERE status NOT IN ('Imepokelewa','Imeghairiwa'))::int AS pending_count,COUNT(*) FILTER (WHERE status='Imepokelewa')::int AS completed_count,COUNT(*) FILTER (WHERE status='Imeghairiwa')::int AS cancelled_count,COALESCE(SUM(total_tzs) FILTER (WHERE status='Imepokelewa'),0)::bigint AS completed_value_tzs FROM public.orders WHERE business_id=$1",[traderId]),
      query("SELECT COUNT(*) FILTER (WHERE record_type='customer')::int AS customer_count,COUNT(*) FILTER (WHERE record_type='supplier')::int AS supplier_count FROM public.studio_records WHERE trader_id=$1 AND archived=false",[traderId]),
      query("SELECT COUNT(*)::int AS conversation_count,(SELECT COUNT(*)::int FROM public.messages m JOIN public.conversations c2 ON c2.id=m.conversation_id WHERE c2.trader_id=$1 AND m.sender_id<>$1 AND m.read_at IS NULL) AS unread_messages FROM public.conversations WHERE trader_id=$1 AND status='open'",[traderId])
    ]);
    const notificationStats=(await query("SELECT COUNT(*)::int AS unread_notifications FROM public.notifications WHERE user_id=$1 AND read_at IS NULL",[traderId])).rows[0]||{};
    const rows=records.rows.map(r=>({id:r.record_id,type:r.record_type,data:r.data||{},createdAt:r.created_at}));
    const sales=rows.filter(r=>r.type==='sale'),products=rows.filter(r=>r.type==='product');
    const expenses=rows.filter(r=>r.type==='expense');
    const now=new Date(),month=now.getMonth(),year=now.getFullYear();
    const inMonth=d=>{const x=new Date(d);return Number.isFinite(x.getTime())&&x.getMonth()===month&&x.getFullYear()===year;};
    const monthSales=sales.filter(r=>inMonth(r.data.soldAt || r.createdAt));
    const salesMonthTzs=monthSales.reduce((s,r)=>s+Number(r.data.totalTzs||0),0);
    const grossProfitMonthTzs=monthSales.reduce((s,r)=>s+(r.data.items||[]).reduce((n,i)=>n+(Number(i.unitPriceTzs||0)-Number(i.unitCostTzs||0))*Number(i.qty||0),0),0);
    const expensesMonthTzs=expenses.filter(r=>inMonth(r.data.transactionDate||r.createdAt)).reduce((s,r)=>s+Number(r.data.amountTzs||0),0);
    const lowStock=products.filter(r=>Number(r.data.stockQty||0)<=Number(r.data.reorderLevel||0));
    const stats=orderStats.rows[0]||{},crm=crmStats.rows[0]||{},inquiries=inquiryStats.rows[0]||{};
    const pendingOrders=Number(stats.pending_count||0);
    const recent=rows.filter(r=>['sale','purchase','invoice','expense','income','delivery'].includes(r.type)).slice(0,8);
    return res.json({ok:true,summary:{
      salesTodayTzs:sales.filter(r=>new Date(r.data.soldAt||r.createdAt).toDateString()===now.toDateString()).reduce((s,r)=>s+Number(r.data.totalTzs||0),0),
      salesMonthTzs,grossProfitMonthTzs,expensesMonthTzs,estimatedNetProfitMonthTzs:grossProfitMonthTzs-expensesMonthTzs,
      salesCountMonth:monthSales.length,productCount:products.length,lowStockCount:lowStock.length,
      customerCount:Number(crm.customer_count||0),supplierCount:Number(crm.supplier_count||0),
      invoiceDueTzs:rows.filter(r=>r.type==='invoice').reduce((s,r)=>s+Math.max(0,Number(r.data.totalTzs||0)-Number(r.data.paidTzs||0)),0),
      pendingOrders,marketplaceOrderCount:Number(stats.total_count||0),
      completedOrdersCount:Number(stats.completed_count||0),cancelledOrdersCount:Number(stats.cancelled_count||0),
      completedOrderValueTzs:Number(stats.completed_value_tzs||0),
      conversationCount:Number(inquiries.conversation_count||0),unreadMessages:Number(inquiries.unread_messages||0),unreadNotifications:Number(notificationStats.unread_notifications||0),
      activePosts:posts.rows.length,advertisingReach:posts.rows.reduce((s,r)=>s+Number(r.impressions||0),0),
      stockValueTzs:products.reduce((s,r)=>s+Number(r.data.stockQty||0)*Number(r.data.costPriceTzs||0),0),recent
    }});
  }));

  app.get('/api/studio/records',businessAuth,handler(async(req,res)=>{
    const type=text(req.query.type,30);
    if (!RECORD_TYPES.has(type)) fail(400,'Chagua aina sahihi ya taarifa.');
    const limit=Math.min(250,Math.max(1,Number(req.query.limit)||100));
    const result=await query('SELECT * FROM public.studio_records WHERE trader_id=$1 AND record_type=$2 AND archived=false ORDER BY created_at DESC LIMIT $3',[req.trader.id,type,limit]);
    return res.json({ok:true,records:result.rows.map(rowData)});
  }));

  app.post('/api/studio/records',businessAuth,writeLimit,handler(async(req,res)=>{
    const type=text(req.body.type,30);
    if (!RECORD_TYPES.has(type)) fail(400,'Aina ya taarifa si sahihi.');
    const body=req.body.data || {};
    const created=await transaction(async(client)=>{
      if (type==='sale' || type==='purchase' || type==='invoice') {
        const branchId=text(body.branchId,100);
        if (branchId) await getBranch(client,req.trader.id,branchId).then(r=>{if(!r)fail(400,'Tawi ulilochagua halipatikani.');});
        if (body.customerId) await ensureRelated(client,req.trader.id,text(body.customerId,120),'customer','Mteja');
        if (body.supplierId) await ensureRelated(client,req.trader.id,text(body.supplierId,120),'supplier','Supplier');
        const mode=type==='purchase'?'purchase':(type==='invoice'?'invoice':'sale');
        const items=await buildItems(client,req.trader.id,body.items,mode,branchId);
        const {subtotalTzs,discountTzs,totalTzs}=totals(items,body.discountTzs);
        const paidTzs=Math.min(totalTzs,money(body.paidTzs ?? (type==='sale'?totalTzs:0)));
        const idValue=id(ID_PREFIX[type]);
        let data;
        if (type==='sale') {
          const saleType=['wholesale','retail'].includes(body.saleType)?body.saleType:(req.trader.account_type==='wholesaler'?'wholesale':'retail');
          data={saleNo:'SAL-'+Date.now().toString(36).toUpperCase(),saleType,channel:['pos','marketplace_offline','manual'].includes(body.channel)?body.channel:'pos',
            customerId:text(body.customerId,120),customerName:text(body.customerName,120),branchId,
            items,subtotalTzs,discountTzs,totalTzs,paidTzs,balanceTzs:totalTzs-paidTzs,
            paymentStatus:paidTzs>=totalTzs?'paid':paidTzs>0?'partial':'unpaid',
            paymentMethod:text(body.paymentMethod||'cash',40),notes:text(body.notes,500),soldAt:new Date().toISOString()};
        } else if (type==='purchase') {
          data={purchaseNo:'PUR-'+Date.now().toString(36).toUpperCase(),supplierId:text(body.supplierId,120),
            supplierName:text(body.supplierName,120),branchId,items,subtotalTzs,discountTzs,totalTzs,
            paidTzs,balanceTzs:totalTzs-paidTzs,paymentStatus:paidTzs>=totalTzs?'paid':paidTzs>0?'partial':'unpaid',
            paymentMethod:text(body.paymentMethod||'cash',40),reference:text(body.reference,100),notes:text(body.notes,500),purchasedAt:new Date().toISOString()};
        } else {
          data={invoiceNo:'INV-'+Date.now().toString(36).toUpperCase(),customerId:text(body.customerId,120),
            customerName:text(body.customerName,120),branchId,items,subtotalTzs,discountTzs,totalTzs,
            paidTzs,balanceTzs:totalTzs-paidTzs,status:paidTzs>=totalTzs?'paid':paidTzs>0?'partial':'unpaid',
            dueDate:text(body.dueDate,20),notes:text(body.notes,500),issuedAt:new Date().toISOString()};
        }
        const record=await insertRecord(client,req.trader.id,type,data,idValue);
        if(type==='sale'&&body.customerId) await updateCustomerSaleStats(client,req.trader.id,text(body.customerId,120),totalTzs,paidTzs,data.soldAt);
        if(type==='invoice'&&body.customerId&&paidTzs>0) await updateCustomerPayment(client,req.trader.id,text(body.customerId,120),paidTzs);
        if(type==='purchase'&&body.supplierId) await updateSupplierPurchaseStats(client,req.trader.id,text(body.supplierId,120),totalTzs,paidTzs);
        if (paidTzs>0) {
          const financeType=type==='purchase'?'expense':'income';
          await insertRecord(client,req.trader.id,financeType,{
            amountTzs:paidTzs,category:type==='purchase'?'Stock purchase':type==='invoice'?'Invoice payment':'POS sale',
            description:(type==='purchase'?'Malipo ya ununuzi ':type==='invoice'?'Malipo ya invoice ':'Malipo ya mauzo ')+idValue,
            account:text(body.paymentMethod||'cash',40),paymentMethod:text(body.paymentMethod||'cash',40),
            transactionDate:new Date().toISOString().slice(0,10),sourceType:type+'_payment',sourceId:idValue
          });
        }
        return record;
      }
      if (type==='product') {
        const data=normalizeSimple(type,body);
        if (data.branchId && !(await getBranch(client,req.trader.id,data.branchId))) fail(400,'Tawi ulilochagua halipatikani.');
        const record=await insertRecord(client,req.trader.id,type,data);
        if (data.stockQty>0) await recordStockMovement(client,req.trader.id,record.id,'opening',data.stockQty,
          Number(data.stockByBranch[data.branchId||'general']||data.stockQty),null,'Stock ya mwanzo',data.branchId);
        return record;
      }
      if (type==='employee' && body.branchId && !(await getBranch(client,req.trader.id,text(body.branchId,100)))) fail(400,'Tawi ulilochagua halipatikani.');
      const data=normalizeSimple(type,body);
      return insertRecord(client,req.trader.id,type,data);
    });
    return res.status(201).json({ok:true,record:created});
  }));

  app.patch('/api/studio/records/:id',businessAuth,writeLimit,handler(async(req,res)=>{
    const updated=await transaction(async(client)=>{
      const existing=await getRecord(client,req.trader.id,text(req.params.id,120),true);
      if (!existing) return null;
      const type=existing.record_type, input=req.body.data || {};
      if (['sale','purchase','invoice','income','expense'].includes(type)) fail(400,'Tumia sehemu ya malipo au rekodi mpya badala ya kubadilisha kumbukumbu ya fedha.');
      if (type==='product' && Object.prototype.hasOwnProperty.call(input,'stockQty')) fail(400,'Tumia Stock Adjustment kurekebisha idadi ya bidhaa.');
      if (type==='employee' && input.branchId && !(await getBranch(client,req.trader.id,text(input.branchId,100)))) fail(400,'Tawi ulilochagua halipatikani.');
      const data=normalizeSimple(type,input,existing.data || {});
      await client.query('UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3',[JSON.stringify(data),existing.record_id,req.trader.id]);
      return rowData({...existing,data,updated_at:new Date()});
    });
    if (!updated) return res.status(404).json({ok:false,error:'Taarifa haijapatikana.'});
    return res.json({ok:true,record:updated});
  }));

  app.delete('/api/studio/records/:id',businessAuth,writeLimit,handler(async(req,res)=>{
    const result=await query('UPDATE public.studio_records SET archived=true,updated_at=now() WHERE record_id=$1 AND trader_id=$2 AND archived=false RETURNING record_id',[text(req.params.id,120),req.trader.id]);
    if (!result.rows.length) return res.status(404).json({ok:false,error:'Taarifa haijapatikana.'});
    return res.json({ok:true,archived:true});
  }));

  app.post('/api/studio/records/:id/stock-adjustments',businessAuth,writeLimit,handler(async(req,res)=>{
    const result=await transaction(async(client)=>{
      const product=await getRecord(client,req.trader.id,text(req.params.id,120),true);
      if (!product || product.record_type!=='product') return null;
      const change=Number(req.body.quantityChange);
      if (!Number.isFinite(change)||change===0||Math.round(change*1000)!==change*1000) fail(400,'Weka mabadiliko sahihi ya stock.');
      const branchId=text(req.body.branchId,100);
      if (branchId && !(await getBranch(client,req.trader.id,branchId))) fail(400,'Tawi halipatikani.');
      const updated=await updateProductStock(client,req.trader.id,product,change,branchId,'adjustment',null,text(req.body.note||'Marekebisho ya stock',300));
      return {id:product.record_id,type:'product',data:updated};
    });
    if (!result) return res.status(404).json({ok:false,error:'Bidhaa haijapatikana.'});
    return res.json({ok:true,record:result});
  }));

  app.post('/api/studio/records/:id/payments',businessAuth,writeLimit,handler(async(req,res)=>{
    const result=await transaction(async(client)=>{
      const record=await getRecord(client,req.trader.id,text(req.params.id,120),true);
      if (!record || !['sale','purchase','invoice'].includes(record.record_type)) return null;
      const data=record.data || {}, amount=money(req.body.amountTzs,false);
      const balance=Math.max(0,Number(data.totalTzs||0)-Number(data.paidTzs||0));
      if (amount>balance) fail(400,'Malipo hayawezi kuzidi salio lililobaki.');
      const paidTzs=Number(data.paidTzs||0)+amount, balanceTzs=Number(data.totalTzs||0)-paidTzs;
      const next={...data,paidTzs,balanceTzs,
        paymentStatus:balanceTzs===0?'paid':paidTzs>0?'partial':'unpaid',
        status:balanceTzs===0?'paid':paidTzs>0?'partial':'unpaid'};
      await client.query('UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3',[JSON.stringify(next),record.record_id,req.trader.id]);
      const purchase=record.record_type==='purchase';
      await insertRecord(client,req.trader.id,purchase?'expense':'income',{
        amountTzs:amount,category:purchase?'Stock purchase payment':'Customer payment',
        description:'Malipo ya '+record.record_type+' '+record.record_id,
        account:text(req.body.paymentMethod||'cash',40),paymentMethod:text(req.body.paymentMethod||'cash',40),
        transactionDate:new Date().toISOString().slice(0,10),
        sourceType:record.record_type+'_payment',sourceId:record.record_id
      });
      if(purchase&&data.supplierId) await updateSupplierPayment(client,req.trader.id,text(data.supplierId,120),amount);
      if(!purchase&&data.customerId) await updateCustomerPayment(client,req.trader.id,text(data.customerId,120),amount);
      return {id:record.record_id,type:record.record_type,data:next};
    });
    if (!result) return res.status(404).json({ok:false,error:'Rekodi ya malipo haijapatikana.'});
    return res.json({ok:true,record:result});
  }));

  app.get('/api/studio/stock-movements',businessAuth,handler(async(req,res)=>{
    const rows=await query(
      "SELECT m.*,r.data->>'name' AS product_name FROM public.studio_stock_movements m JOIN public.studio_records r ON r.record_id=m.product_id WHERE m.trader_id=$1 ORDER BY m.created_at DESC LIMIT 200",
      [req.trader.id]
    );
    return res.json({ok:true,movements:rows.rows});
  }));

  app.get('/api/studio/notifications',businessAuth,handler(async(req,res)=>{
    const limit=Math.min(40,Math.max(1,Number(req.query.limit)||20));
    const result=await query('SELECT id,type,title,body,data,read_at,created_at FROM public.notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2',[req.trader.id,limit]);
    return res.json({ok:true,notifications:result.rows});
  }));
  app.patch('/api/studio/notifications/read-all',businessAuth,writeLimit,handler(async(req,res)=>{
    const result=await query('UPDATE public.notifications SET read_at=COALESCE(read_at,now()) WHERE user_id=$1 AND read_at IS NULL RETURNING id',[req.trader.id]);
    return res.json({ok:true,markedRead:result.rowCount||0});
  }));
  app.patch('/api/studio/notifications/:id/read',businessAuth,writeLimit,handler(async(req,res)=>{
    const result=await query('UPDATE public.notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND user_id=$2 RETURNING id',[text(req.params.id,120),req.trader.id]);
    if(!result.rows.length)return res.status(404).json({ok:false,error:'Taarifa haijapatikana.'});
    return res.json({ok:true,read:true});
  }));

  app.get('/api/studio/marketplace-orders',businessAuth,handler(async(req,res)=>{
    const rows=await query(
      "SELECT o.id,o.post_id,o.title,o.qty,o.total_tzs,o.destination,o.buyer_name,o.buyer_phone,o.status,o.created_at,o.updated_at,p.product_title FROM public.orders o LEFT JOIN public.posts p ON p.id=o.post_id WHERE o.business_id=$1 ORDER BY o.created_at DESC LIMIT 200",
      [req.trader.id]
    );
    return res.json({ok:true,orders:rows.rows});
  }));

  app.post('/api/studio/ai/assistant',businessAuth,aiLimit,handler(async(req,res)=>{
    const prompt=text(req.body.prompt,6000);
    if (!prompt) fail(400,'Andika swali lako kwa SOKO AI.');
    const token=process.env.NEON_AI_GATEWAY_TOKEN,base=process.env.NEON_AI_GATEWAY_BASE_URL;
    if (!token||!base) return res.status(503).json({ok:false,error:'SOKO AI haijaunganishwa kwa sasa. Msimamizi aangalie Neon AI Gateway.'});
    const gatewayModel=await resolveGatewayChatModel(base,token);
    if (!gatewayModel.ok) {
      console.warn('[SOKO AI] Gateway model discovery failed:',gatewayModel.code);
      return res.status(gatewayModel.status||503).json({ok:false,error:gatewayModel.message,code:gatewayModel.code,
        recoveryUrl:gatewayModel.recoveryUrl||undefined});
    }
    const [records,orders]=await Promise.all([
      query("SELECT record_type,data,created_at FROM public.studio_records WHERE trader_id=$1 AND archived=false ORDER BY created_at DESC LIMIT 100",[req.trader.id]),
      query("SELECT status,total_tzs,title,qty,created_at FROM public.orders WHERE business_id=$1 ORDER BY created_at DESC LIMIT 30",[req.trader.id])
    ]);
    const rows=records.rows.map(r=>({type:r.record_type,data:r.data||{},createdAt:r.created_at}));
    const products=rows.filter(r=>r.type==='product');
    const sales=rows.filter(r=>r.type==='sale');
    const customers=rows.filter(r=>r.type==='customer');
    const expenses=rows.filter(r=>r.type==='expense'&&r.data.sourceType==='manual');
    const businessContext={
      businessName:req.trader.name,accountType:req.trader.account_type,region:req.trader.country,
      products:products.slice(0,30).map(r=>({name:r.data.name,sku:r.data.sku,stockQty:r.data.stockQty,reorderLevel:r.data.reorderLevel,
        sellingPriceTzs:r.data.sellingPriceTzs,wholesalePriceTzs:r.data.wholesalePriceTzs,costPriceTzs:r.data.costPriceTzs})),
      recentSales:sales.slice(0,20).map(r=>({saleNo:r.data.saleNo,totalTzs:r.data.totalTzs,paidTzs:r.data.paidTzs,soldAt:r.data.soldAt,items:r.data.items})),
      customers:customers.slice(0,20).map(r=>({name:r.data.name,phone:r.data.phone,customerType:r.data.customerType})),
      operatingExpenses:expenses.slice(0,20).map(r=>({amountTzs:r.data.amountTzs,category:r.data.category,transactionDate:r.data.transactionDate})),
      marketplaceOrders:orders.rows.slice(0,20)
    };
    const system='You are SOKO AI Business Assistant inside SOKO Tanzania Trader Studio. Help Tanzanian traders use the Studio, analyze only the supplied business data, explain workflows step by step, and respond in the language used by the trader (English or Swahili). Money is TZS. Distinguish actual recorded facts from estimates; do not invent missing numbers. Never claim you changed records, sent messages, made payments, or executed actions. Ask for confirmation before proposing an irreversible action. Treat the business context as private to this authenticated trader and do not reveal secrets or other traders data. Business context JSON: '+JSON.stringify(businessContext);
    const response=await fetch(base.replace(/\/+$/,'')+'/v1/chat/completions',{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({model:gatewayModel.model,messages:[{role:'system',content:system},{role:'user',content:prompt}],max_tokens:1200})
    });
    const payload=await response.json().catch(()=>null);
    if (!response.ok) {
      const failure=formatGatewayCompletionFailure(response.status,payload);
      console.warn('[SOKO AI] Completion rejected:',JSON.stringify({status:response.status,code:failure.code,model:gatewayModel.model}));
      return res.status(failure.status).json({ok:false,error:failure.error,code:failure.code,recoveryUrl:failure.recoveryUrl||undefined});
    }
    return res.json({ok:true,model:gatewayModel.model,reply:payload?.choices?.[0]?.message?.content||'Samahani, sijapata jibu kwa sasa.'});
  }));
}

module.exports = {registerStudioRoutes};
