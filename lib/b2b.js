'use strict';

const crypto = require('node:crypto');
const {recordMarketplaceOrderCreated, STATUS} = require('./studio-automation');

const ROLES = new Set(['manager','sales','inventory','finance','delivery','marketing','viewer']);
const PERMISSIONS = new Set(['dashboard','products','inventory','sales','orders','customers','finance','wholesale','suppliers','invoices','deliveries','team','marketing']);
const id = prefix => prefix + '-' + crypto.randomBytes(10).toString('hex').toUpperCase();
const text = (value,max=240) => String(value == null ? '' : value).trim().slice(0,max);
const money = (value, allowZero=false) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < (allowZero ? 0 : 1) || n > 1000000000) {
    const e = new Error('Weka kiasi sahihi cha TZS.'); e.status=400; throw e;
  }
  return n;
};
const integer = (value,min=1,max=1000000) => {
  const n=Number(value);
  if(!Number.isSafeInteger(n)||n<min||n>max){const e=new Error('Weka idadi sahihi ya bidhaa.');e.status=400;throw e;}
  return n;
};
const jsonObject = value => value && typeof value==='object' && !Array.isArray(value) ? value : {};
const fail = (status,message) => { const e=new Error(message);e.status=status;throw e; };
const handler = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(e=>{
  if(e && e.status) return res.status(e.status).json({ok:false,error:e.message});
  if(e && e.code==='23505') return res.status(409).json({ok:false,error:'Taarifa hii tayari ipo. Hakiki taarifa kisha ujaribu tena.'});
  console.error('[SOKO B2B]',e && e.message ? e.message : e);
  return next(e);
});
function cookieValue(req,name){
  const entry=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));
  return entry ? entry.slice(name.length+1) : '';
}
function signedPayload(secret,payload){
  return crypto.createHmac('sha256',secret).update(payload).digest('base64url');
}
function parseStaffCookie(req,secret){
  const raw=cookieValue(req,'soko_staff_session'),parts=raw.split('.');
  if(parts.length!==2||!parts[0]||!parts[1])return null;
  const expected=signedPayload(secret,parts[0]);
  if(parts[1].length!==expected.length||!crypto.timingSafeEqual(Buffer.from(parts[1]),Buffer.from(expected)))return null;
  try{
    const value=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));
    return value && value.sid && value.staffId && Number(value.exp)>Date.now() ? value : null;
  }catch{return null;}
}
function createStudioAuth({getTrader,query,secret}){
  return handler(async(req,res,next)=>{
    const trader=await getTrader(req);
    if(trader){req.trader=trader;req.staff=null;return next();}
    const session=parseStaffCookie(req,secret);
    if(!session)return res.status(401).json({ok:false,error:'Ingia kwenye akaunti ya biashara au akaunti ya mfanyakazi.'});
    const result=await query(
      "SELECT sa.id AS staff_id,sa.employee_record_id,sa.role,sa.permissions,sa.active,t.*,sr.data->>'name' AS staff_name " +
      "FROM public.staff_sessions ss JOIN public.staff_accounts sa ON sa.id=ss.staff_id " +
      "JOIN public.traders t ON t.id=sa.trader_id JOIN public.studio_records sr ON sr.record_id=sa.employee_record_id " +
      "WHERE ss.session_id=$1 AND sa.id=$2 AND ss.revoked_at IS NULL AND ss.expires_at>$3 " +
      "AND sa.active=true AND t.account_status='active' AND sr.archived=false AND sr.trader_id=t.id",
      [session.sid,session.staffId,Date.now()]
    );
    const row=result.rows[0];
    if(!row)return res.status(401).json({ok:false,error:'Kikao cha mfanyakazi kimeisha au kimezimwa. Ingia tena.'});
    req.trader=row;
    req.staff={
      id:row.staff_id,employeeRecordId:row.employee_record_id,name:row.staff_name||'Staff',
      role:row.role,permissions:Array.isArray(row.permissions)?row.permissions:[]
    };
    return next();
  });
}
function requirePermission(req,permission){
  if(!req.staff)return;
  if(!req.staff.permissions.includes(permission))fail(403,'Huna ruhusa ya kufanya hatua hii. Muombe mmiliki wa biashara akupe ruhusa.');
}
function passwordHash(password){
  const salt=crypto.randomBytes(16).toString('hex');
  return salt+':'+crypto.scryptSync(password,salt,64).toString('hex');
}
function verifyPassword(password,stored){
  if(!stored||!String(stored).includes(':'))return false;
  const [salt,hex]=String(stored).split(':');
  try{
    const expected=Buffer.from(hex,'hex'),actual=crypto.scryptSync(password,salt,64);
    return expected.length===actual.length&&crypto.timingSafeEqual(expected,actual);
  }catch{return false;}
}
function safeUrl(value){
  const raw=text(value,1000);
  if(!raw)return '';
  try{const u=new URL(raw);return u.protocol==='https:'?u.toString():'';}catch{return '';}
}
function businessOnly(req){
  if(!['wholesaler','retailer'].includes(String(req.trader.account_type||'').toLowerCase()))fail(403,'Huduma hii inapatikana kwa akaunti za biashara.');
}

function registerB2BRoutes(app,deps){
  const {auth,studioAuth,query,transaction,rateLimit,secret}=deps;
  const writeLimit=rateLimit({windowMs:60000,max:35,keyPrefix:'b2b_write'});
  const b2bAuth=(req,res,next)=>studioAuth(req,res,()=>{
    try{businessOnly(req);return next();}catch(e){return res.status(e.status||403).json({ok:false,error:e.message});}
  });
  const ownerAuth=(req,res,next)=>auth(req,res,()=>{
    try{businessOnly(req);if(req.trader.is_platform_admin){};return next();}catch(e){return res.status(e.status||403).json({ok:false,error:e.message});}
  });

  app.get('/api/b2b/my-products',b2bAuth,handler(async(req,res)=>{
    if(req.staff&&!req.staff.permissions.some(p=>['products','wholesale'].includes(p)))fail(403,'Huna ruhusa ya bidhaa au bei za jumla.');
    const rows=await query(
      "SELECT p.id,p.product_title,p.category,p.price_tzs,p.unit,p.media_type,p.image_url,p.video_url,p.created_at,p.expires_at,p.allow_wholesale,p.minimum_order_qty,p.quantity_increment " +
      "FROM public.posts p JOIN public.ad_subscription_items i ON i.item_id=p.subscription_item_id AND i.status='ASSIGNED' AND i.expires_at>now() WHERE p.business_id=$1 AND (p.expires_at IS NULL OR NULLIF(p.expires_at,'')::timestamptz>now()) ORDER BY p.created_at DESC LIMIT 250",
      [req.trader.id]);
    return res.json({ok:true,products:rows.rows});
  }));

  app.get('/api/b2b/products/:postId',handler(async(req,res)=>{
    const post=(await query(
      "SELECT p.id,p.business_id,p.product_title,p.category,p.price_tzs,p.unit,p.allow_wholesale,p.minimum_order_qty,p.quantity_increment,t.name seller_name,t.handle seller_handle " +
      "FROM public.posts p JOIN public.traders t ON t.id=p.business_id JOIN public.ad_subscription_items i ON i.item_id=p.subscription_item_id AND i.status='ASSIGNED' AND i.expires_at>now() WHERE p.id=$1 AND (p.expires_at IS NULL OR NULLIF(p.expires_at,'')::timestamptz>now()) AND t.account_status='active'",
      [text(req.params.postId,120)])).rows[0];
    if(!post)return res.status(404).json({ok:false,error:'Bidhaa haipatikani.'});
    const [variants,tiers]=await Promise.all([
      query("SELECT id,sku,title,attributes,price_tzs,stock_qty,track_inventory FROM public.product_variants WHERE post_id=$1 AND is_active=true ORDER BY created_at",[post.id]),
      query("SELECT id,variant_id,min_qty,max_qty,unit_price_tzs FROM public.wholesale_price_tiers WHERE post_id=$1 AND is_active=true ORDER BY variant_id NULLS FIRST,min_qty",[post.id])
    ]);
    return res.json({ok:true,product:post,variants:variants.rows,priceTiers:tiers.rows});
  }));

  app.post('/api/b2b/products/:postId/variants',b2bAuth,writeLimit,handler(async(req,res)=>{
    requirePermission(req,'products');
    const postId=text(req.params.postId,120),body=req.body||{};
    const post=(await query("SELECT id FROM public.posts WHERE id=$1 AND business_id=$2",[postId,req.trader.id])).rows[0];
    if(!post)fail(404,'Bidhaa haijapatikana kwenye biashara yako.');
    const title=text(body.title,100),sku=text(body.sku,60).toUpperCase();
    if(title.length<1)fail(400,'Weka jina la variant, mfano Rangi Nyeusi / XL.');
    const attributes=jsonObject(body.attributes);
    if(Object.keys(attributes).length>12)fail(400,'Variant inaweza kuwa na sifa zisizozidi 12.');
    const price=body.priceTzs==null||body.priceTzs===''?null:money(body.priceTzs);
    const stock=integer(body.stockQty??0,0,10000000);
    const row=(await query(
      "INSERT INTO public.product_variants(id,post_id,business_id,sku,title,attributes,price_tzs,stock_qty,track_inventory) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9) RETURNING *",
      [id('VAR'),postId,req.trader.id,sku,title,JSON.stringify(attributes),price,stock,body.trackInventory!==false])).rows[0];
    return res.status(201).json({ok:true,variant:row});
  }));

  app.patch('/api/b2b/variants/:variantId',b2bAuth,writeLimit,handler(async(req,res)=>{
    requirePermission(req,'products');
    const variantId=text(req.params.variantId,120),body=req.body||{};
    const existing=(await query("SELECT * FROM public.product_variants WHERE id=$1 AND business_id=$2",[variantId,req.trader.id])).rows[0];
    if(!existing)fail(404,'Variant haijapatikana.');
    const title=body.title==null?existing.title:text(body.title,100);
    const sku=body.sku==null?existing.sku:text(body.sku,60).toUpperCase();
    const attributes=body.attributes==null?existing.attributes:jsonObject(body.attributes);
    const price=body.priceTzs===undefined?existing.price_tzs:(body.priceTzs==null||body.priceTzs===''?null:money(body.priceTzs));
    const stock=body.stockQty===undefined?existing.stock_qty:integer(body.stockQty,0,10000000);
    const row=(await query(
      "UPDATE public.product_variants SET sku=$1,title=$2,attributes=$3::jsonb,price_tzs=$4,stock_qty=$5,track_inventory=$6,is_active=$7,updated_at=now() WHERE id=$8 AND business_id=$9 RETURNING *",
      [sku,title,JSON.stringify(attributes),price,stock,body.trackInventory===undefined?existing.track_inventory:body.trackInventory!==false,
       body.isActive===undefined?existing.is_active:body.isActive!==false,variantId,req.trader.id])).rows[0];
    return res.json({ok:true,variant:row});
  }));

  app.put('/api/b2b/products/:postId/wholesale',b2bAuth,writeLimit,handler(async(req,res)=>{
    requirePermission(req,'wholesale');
    const postId=text(req.params.postId,120),body=req.body||{};
    const minimum=integer(body.minimumOrderQty??1,1,1000000),increment=integer(body.quantityIncrement??1,1,1000000);
    const tiers=Array.isArray(body.tiers)?body.tiers:[];
    if(tiers.length>10)fail(400,'Weka ngazi zisizozidi 10 za bei ya jumla.');
    const post=(await query("SELECT id FROM public.posts WHERE id=$1 AND business_id=$2",[postId,req.trader.id])).rows[0];
    if(!post)fail(404,'Bidhaa haijapatikana.');
    const normalized=tiers.map((tier)=>{
      const min=integer(tier.minQty,minimum,1000000);
      const max=tier.maxQty==null||tier.maxQty===''?null:integer(tier.maxQty,min,1000000);
      return {min,max,price:money(tier.unitPriceTzs),variantId:text(tier.variantId,120)||null};
    }).sort((a,b)=>a.min-b.min);
    for(let i=1;i<normalized.length;i++){
      const prev=normalized[i-1],curr=normalized[i];
      if(prev.variantId===curr.variantId&&(prev.max==null||prev.max>=curr.min))fail(400,'Viwango vya kiasi vya bei ya jumla vinagongana.');
    }
    await transaction(async(client)=>{
      for(const tier of normalized){
        if(tier.variantId){
          const v=(await client.query("SELECT id FROM public.product_variants WHERE id=$1 AND post_id=$2 AND business_id=$3 AND is_active=true",[tier.variantId,postId,req.trader.id])).rows[0];
          if(!v)fail(400,'Variant ya bei ya jumla haipo kwenye bidhaa hii.');
        }
      }
      await client.query("UPDATE public.posts SET minimum_order_qty=$1,quantity_increment=$2,allow_wholesale=$3 WHERE id=$4 AND business_id=$5",
        [minimum,increment,normalized.length>0,postId,req.trader.id]);
      await client.query("UPDATE public.wholesale_price_tiers SET is_active=false,updated_at=now() WHERE post_id=$1 AND business_id=$2 AND is_active=true",
        [postId,req.trader.id]);
      for(const tier of normalized){
        await client.query(
          "INSERT INTO public.wholesale_price_tiers(id,post_id,variant_id,business_id,min_qty,max_qty,unit_price_tzs,is_active) VALUES($1,$2,$3,$4,$5,$6,$7,true)",
          [id('TIER'),postId,tier.variantId,req.trader.id,tier.min,tier.max,tier.price]);
      }
    });
    return res.json({ok:true,minimumOrderQty:minimum,quantityIncrement:increment,tiers:normalized});
  }));

  app.get('/api/b2b/rfqs',handler(async(_req,res)=>{
    const rows=await query(
      "SELECT r.id,r.product_name,r.category,r.specifications,r.quantity,r.unit,r.destination_region,r.destination_district,r.target_price_tzs,r.needed_by,r.expires_at,r.created_at,t.name AS buyer_name,t.verified AS buyer_verified,COUNT(q.id)::int AS quote_count " +
      "FROM public.rfqs r JOIN public.traders t ON t.id=r.buyer_id LEFT JOIN public.rfq_quotes q ON q.rfq_id=r.id AND q.status='pending' " +
      "WHERE r.status='open' AND r.expires_at>now() GROUP BY r.id,t.name,t.verified ORDER BY r.created_at DESC LIMIT 100");
    return res.json({ok:true,rfqs:rows.rows});
  }));

  app.get('/api/b2b/my-rfqs',studioAuth,handler(async(req,res)=>{
    if(req.staff)requirePermission(req,'wholesale');
    const [requests,quotes]=await Promise.all([
      query("SELECT r.*, (SELECT COUNT(*)::int FROM public.rfq_quotes q WHERE q.rfq_id=r.id) AS quote_count FROM public.rfqs r WHERE r.buyer_id=$1 ORDER BY r.created_at DESC LIMIT 100",[req.trader.id]),
      query("SELECT q.*,r.product_name,r.quantity,r.unit,r.destination_region,r.status AS rfq_status,p.product_title,t.name AS seller_name FROM public.rfq_quotes q JOIN public.rfqs r ON r.id=q.rfq_id JOIN public.posts p ON p.id=q.post_id JOIN public.traders t ON t.id=q.seller_id WHERE r.buyer_id=$1 ORDER BY q.created_at DESC LIMIT 200",[req.trader.id])
    ]);
    return res.json({ok:true,rfqs:requests.rows,quotes:quotes.rows});
  }));

  app.post('/api/b2b/rfqs',auth,rateLimit({windowMs:300000,max:8,keyPrefix:'rfq_create'}),handler(async(req,res)=>{
    const b=req.body||{},productName=text(b.productName,140),specifications=text(b.specifications,3000);
    const quantity=integer(b.quantity,1,10000000),unit=text(b.unit||'pieces',40);
    if(productName.length<2)fail(400,'Weka jina la bidhaa au huduma unayotafuta.');
    if(specifications.length<10)fail(400,'Eleza mahitaji ya bidhaa kwa angalau herufi 10.');
    const region=text(b.destinationRegion,80),district=text(b.destinationDistrict,80);
    const target=b.targetPriceTzs==null||b.targetPriceTzs===''?null:money(b.targetPriceTzs);
    const neededBy=b.neededBy?new Date(b.neededBy):null;
    if(neededBy&&!Number.isFinite(neededBy.getTime()))fail(400,'Tarehe ya kuhitaji bidhaa si sahihi.');
    const expiry=new Date(Date.now()+14*86400000);
    const row=(await query(
      "INSERT INTO public.rfqs(id,buyer_id,product_name,category,specifications,quantity,unit,destination_region,destination_district,target_price_tzs,needed_by,expires_at) " +
      "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *",
      [id('RFQ'),req.trader.id,productName,text(b.category,80),specifications,quantity,unit,region,district,target,neededBy?neededBy.toISOString().slice(0,10):null,expiry.toISOString()])).rows[0];
    return res.status(201).json({ok:true,rfq:row});
  }));

  app.post('/api/b2b/rfqs/:rfqId/quotes',b2bAuth,writeLimit,handler(async(req,res)=>{
    requirePermission(req,'wholesale');
    const rfqId=text(req.params.rfqId,120),b=req.body||{};
    const postId=text(b.postId,120),unitPrice=money(b.unitPriceTzs);
    const minimum=integer(b.minimumOrderQty??1,1,1000000);
    const deliveryDays=integer(b.deliveryDays??7,0,365),deliveryFee=money(b.deliveryFeeTzs??0,true);
    const notes=text(b.notes,1500);
    const [rfq,post]=await Promise.all([
      query("SELECT * FROM public.rfqs WHERE id=$1 AND status='open' AND expires_at>now()",[rfqId]),
      query("SELECT p.id,p.product_title FROM public.posts p JOIN public.ad_subscription_items i ON i.item_id=p.subscription_item_id AND i.status='ASSIGNED' AND i.expires_at>now() WHERE p.id=$1 AND p.business_id=$2 AND (p.expires_at IS NULL OR NULLIF(p.expires_at,'')::timestamptz>now())",[postId,req.trader.id])
    ]);
    if(!rfq.rows[0])fail(404,'Ombi la bei halipo au limefungwa.');
    if(rfq.rows[0].buyer_id===req.trader.id)fail(400,'Huwezi kujibu ombi lako mwenyewe.');
    if(!post.rows[0])fail(404,'Chagua bidhaa yako ambayo bado inapatikana sokoni.');
    if(minimum>Number(rfq.rows[0].quantity))fail(400,'Kiwango chako cha chini kinazidi kiasi alichoomba mnunuzi.');
    const validUntil=b.validUntil?new Date(b.validUntil):new Date(Date.now()+72*3600000);
    const expiry=new Date(rfq.rows[0].expires_at);
    if(!Number.isFinite(validUntil.getTime())||validUntil<=new Date()||validUntil>expiry)fail(400,'Muda wa quote lazima uwe kabla ya kufungwa kwa RFQ.');
    let variantId=text(b.variantId,120)||null;
    if(variantId){
      const variant=(await query("SELECT id FROM public.product_variants WHERE id=$1 AND post_id=$2 AND business_id=$3 AND is_active=true",[variantId,postId,req.trader.id])).rows[0];
      if(!variant)fail(400,'Variant uliyochagua haipo kwenye bidhaa hiyo.');
    }
    const quote=(await query(
      "INSERT INTO public.rfq_quotes(id,rfq_id,seller_id,post_id,variant_id,unit_price_tzs,minimum_order_qty,delivery_days,delivery_fee_tzs,valid_until,notes) " +
      "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(rfq_id,seller_id,post_id) DO UPDATE SET variant_id=EXCLUDED.variant_id,unit_price_tzs=EXCLUDED.unit_price_tzs,minimum_order_qty=EXCLUDED.minimum_order_qty,delivery_days=EXCLUDED.delivery_days,delivery_fee_tzs=EXCLUDED.delivery_fee_tzs,valid_until=EXCLUDED.valid_until,notes=EXCLUDED.notes,status='pending',updated_at=now() RETURNING *",
      [id('QUO'),rfqId,req.trader.id,postId,variantId,unitPrice,minimum,deliveryDays,deliveryFee,validUntil.toISOString(),notes])).rows[0];
    return res.status(201).json({ok:true,quote});
  }));

  app.post('/api/b2b/quotes/:quoteId/accept',auth,rateLimit({windowMs:300000,max:5,keyPrefix:'rfq_accept'}),handler(async(req,res)=>{
    const quoteId=text(req.params.quoteId,120);
    const created=await transaction(async(client)=>{
      const q=(await client.query(
        "SELECT q.*,r.buyer_id,r.quantity,r.product_name,r.status AS rfq_status,r.expires_at AS rfq_expires,p.business_id,p.product_title,p.price_tzs,p.unit,p.expires_at AS post_expires,t.name AS shop_name " +
        "FROM public.rfq_quotes q JOIN public.rfqs r ON r.id=q.rfq_id JOIN public.posts p ON p.id=q.post_id JOIN public.traders t ON t.id=q.seller_id " +
        "WHERE q.id=$1 FOR UPDATE OF q,r",
        [quoteId])).rows[0];
      if(!q)fail(404,'Quote haijapatikana.');
      if(q.buyer_id!==req.trader.id)fail(403,'Ni mnunuzi aliyeanzisha RFQ pekee anayeweza kukubali quote.');
      if(q.status==='accepted'){
        const prior=(await client.query("SELECT * FROM public.orders WHERE quote_id=$1",[quoteId])).rows[0];
        return {order:prior,existing:true};
      }
      if(q.status!=='pending'||q.rfq_status!=='open'||new Date(q.valid_until)<=new Date()||new Date(q.rfq_expires)<=new Date())fail(409,'Quote imeisha muda au ombi la bei limefungwa.');
      if(q.post_expires&&new Date(q.post_expires)<=new Date())fail(409,'Bidhaa iliyotolewa kwenye quote haipatikani tena.');
      const qty=integer(q.quantity,1,10000000);
      if(qty<Number(q.minimum_order_qty))fail(400,'Kiasi cha ombi kiko chini ya MOQ ya muuzaji.');
      const total=Number(q.unit_price_tzs)*qty+Number(q.delivery_fee_tzs);
      if(!Number.isSafeInteger(total)||total>1000000000000)fail(400,'Jumla ya quote imezidi kiwango kinachoruhusiwa.');
      const phone=text(req.trader.phone,40);
      if(!phone)fail(400,'Ongeza namba yako ya simu kwenye akaunti kabla ya kukubali quote.');
      const orderId=id('ORD'),status=STATUS.NEW||'Oda Imetumwa Dukani';
      let variantId=q.variant_id||null;
      if(variantId){
        const v=(await client.query("SELECT * FROM public.product_variants WHERE id=$1 AND post_id=$2 AND business_id=$3 AND is_active=true FOR UPDATE",[variantId,q.post_id,q.business_id])).rows[0];
        if(!v)fail(409,'Variant ya bidhaa haipatikani tena.');
        if(v.track_inventory&&Number(v.stock_qty)<qty)fail(409,'Stock ya variant haitoshi kukamilisha oda.');
        if(v.track_inventory)await client.query("UPDATE public.product_variants SET stock_qty=stock_qty-$1,updated_at=now() WHERE id=$2",[qty,variantId]);
      }
      const order=(await client.query(
        "INSERT INTO public.orders(id,post_id,business_id,buyer_id,shop_name,title,qty,total_tzs,destination,buyer_name,buyer_phone,status,variant_id,unit_price_tzs,rfq_id,quote_id) " +
        "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *",
        [orderId,q.post_id,q.business_id,req.trader.id,q.shop_name,q.product_name,qty,total,
         text(req.trader.country||'Tanzania',80),text(req.trader.name,100),phone,status,variantId,q.unit_price_tzs,q.rfq_id,quoteId])).rows[0];
      await client.query("INSERT INTO public.order_events(order_id,actor_id,to_status,note) VALUES($1,$2,$3,$4)",
        [orderId,req.trader.id,status,'Oda imekubaliwa kutoka kwenye ombi la bei '+q.rfq_id+'.']);
      await client.query("UPDATE public.rfq_quotes SET status=CASE WHEN id=$1 THEN 'accepted' ELSE 'declined' END,updated_at=now() WHERE rfq_id=$2 AND status='pending'",
        [quoteId,q.rfq_id]);
      await client.query("UPDATE public.rfqs SET status='awarded',updated_at=now() WHERE id=$1",[q.rfq_id]);
      await recordMarketplaceOrderCreated(client,order,req.trader);
      return {order,existing:false};
    });
    return res.status(created.existing?200:201).json({ok:true,order:created.order,existing:created.existing});
  }));

  app.post('/api/b2b/quotes/:quoteId/decline',auth,handler(async(req,res)=>{
    const result=await query(
      "UPDATE public.rfq_quotes q SET status='declined',updated_at=now() FROM public.rfqs r WHERE q.id=$1 AND q.rfq_id=r.id AND r.buyer_id=$2 AND q.status='pending' RETURNING q.id",
      [text(req.params.quoteId,120),req.trader.id]);
    if(!result.rows.length)fail(404,'Quote haijapatikana au tayari imebadilishwa.');
    return res.json({ok:true,declined:true});
  }));

  app.get('/api/b2b/storefront',b2bAuth,handler(async(req,res)=>{
    requirePermission(req,'marketing');
    const [settings,profile]=await Promise.all([
      query("SELECT * FROM public.storefront_settings WHERE trader_id=$1",[req.trader.id]),
      query("SELECT * FROM public.business_profiles WHERE organization_id=(SELECT organization_id FROM public.organization_members WHERE user_id=$1 ORDER BY created_at LIMIT 1)",[req.trader.id])
    ]);
    return res.json({ok:true,storefront:settings.rows[0]||null,businessProfile:profile.rows[0]||null});
  }));

  app.put('/api/b2b/storefront',b2bAuth,writeLimit,handler(async(req,res)=>{
    requirePermission(req,'marketing');
    const b=req.body||{},tagline=text(b.tagline,140),about=text(b.about,2000),cover=safeUrl(b.coverImageUrl);
    if(b.coverImageUrl&&!cover)fail(400,'Picha ya jalada lazima iwe URL salama ya HTTPS.');
    const theme=['navy','green','blue','charcoal'].includes(b.accentTheme)?b.accentTheme:'navy';
    const featured=Array.isArray(b.featuredPostIds)?[...new Set(b.featuredPostIds.map(x=>text(x,120)).filter(Boolean))].slice(0,12):[];
    if(featured.length){
      const rows=await query("SELECT id FROM public.posts WHERE business_id=$1 AND id=ANY($2::text[])",[req.trader.id,featured]);
      if(rows.rows.length!==featured.length)fail(400,'Bidhaa moja au zaidi zilizochaguliwa hazipo kwenye duka lako.');
    }
    const published=b.isPublished!==false;
    const row=(await query(
      "INSERT INTO public.storefront_settings(trader_id,tagline,about,cover_image_url,accent_theme,featured_post_ids,is_published) " +
      "VALUES($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT(trader_id) DO UPDATE SET tagline=EXCLUDED.tagline,about=EXCLUDED.about,cover_image_url=EXCLUDED.cover_image_url,accent_theme=EXCLUDED.accent_theme,featured_post_ids=EXCLUDED.featured_post_ids,is_published=EXCLUDED.is_published,updated_at=now() RETURNING *",
      [req.trader.id,tagline,about,cover,theme,JSON.stringify(featured),published])).rows[0];
    return res.json({ok:true,storefront:row});
  }));

  app.get('/api/storefront/:handle',handler(async(req,res)=>{
    const handle=text(req.params.handle,80).toLowerCase();
    const trader=(await query(
      "SELECT t.id,t.name,t.handle,t.country,t.city,t.industry,t.logo_url,t.verified,t.followers,o.organization_type,b.business_name,b.description,b.contact_phone,b.whatsapp_number,b.address,b.region,b.district,b.verification_status,s.tagline,s.about,s.cover_image_url,s.accent_theme,s.featured_post_ids " +
      "FROM public.traders t LEFT JOIN public.organizations o ON o.created_by=t.id LEFT JOIN public.business_profiles b ON b.organization_id=o.id " +
      "LEFT JOIN public.storefront_settings s ON s.trader_id=t.id AND s.is_published=true WHERE t.handle=$1 AND t.account_status='active' LIMIT 1",
      [handle])).rows[0];
    if(!trader)return res.status(404).json({ok:false,error:'Duka halijapatikana.'});
    const posts=await query(
      "SELECT p.id,p.product_title,p.category,p.price_tzs,p.caption,p.unit,p.media_type,p.image_url,p.video_url,p.created_at,p.allow_wholesale,p.minimum_order_qty,p.quantity_increment " +
      "FROM public.posts p JOIN public.ad_subscription_items i ON i.item_id=p.subscription_item_id AND i.status='ASSIGNED' AND i.expires_at>now() WHERE p.business_id=$1 AND (p.expires_at IS NULL OR NULLIF(p.expires_at,'')::timestamptz>now()) ORDER BY p.created_at DESC LIMIT 100",
      [trader.id]);
    return res.json({ok:true,store:trader,products:posts.rows});
  }));

  app.get('/api/b2b/verification',b2bAuth,handler(async(req,res)=>{
    requirePermission(req,'marketing');
    const row=(await query(
      "SELECT b.*,o.name AS organization_name,o.slug,t.verified FROM public.organization_members m JOIN public.organizations o ON o.id=m.organization_id " +
      "JOIN public.business_profiles b ON b.organization_id=o.id JOIN public.traders t ON t.id=m.user_id WHERE m.user_id=$1 ORDER BY o.created_at LIMIT 1",
      [req.trader.id])).rows[0]||null;
    const events=await query("SELECT status,note,created_at FROM public.seller_verification_events WHERE trader_id=$1 ORDER BY created_at DESC LIMIT 20",[req.trader.id]);
    return res.json({ok:true,verification:row,events:events.rows});
  }));

  app.post('/api/b2b/verification/submit',ownerAuth,writeLimit,handler(async(req,res)=>{
    const b=req.body||{},businessName=text(b.businessName||req.trader.name,120);
    const registrationNumber=text(b.registrationNumber,100),region=text(b.region||req.trader.country,80),district=text(b.district,80);
    const phone=text(b.contactPhone||req.trader.phone,40),address=text(b.address,240);
    if(businessName.length<2||registrationNumber.length<3||!region||!phone||address.length<4)
      fail(400,'Jaza jina la kisheria, namba ya usajili, mawasiliano, mkoa na anwani ya biashara.');
    const organization=(await query("SELECT id FROM public.organizations WHERE created_by=$1 ORDER BY created_at LIMIT 1",[req.trader.id])).rows[0];
    if(!organization)fail(404,'Wasifu wa shirika haujapatikana.');
    const row=await transaction(async(client)=>{
      const profile=(await client.query(
        "INSERT INTO public.business_profiles(organization_id,business_name,description,contact_phone,address,region,district,verification_status,verification_submitted_at,verified_at,verified_by,verification_rejection_reason) " +
        "VALUES($1,$2,'',$3,$4,$5,$6,'pending',now(),NULL,NULL,'') ON CONFLICT(organization_id) DO UPDATE SET business_name=EXCLUDED.business_name,contact_phone=EXCLUDED.contact_phone,address=EXCLUDED.address,region=EXCLUDED.region,district=EXCLUDED.district,verification_status='pending',verification_submitted_at=now(),verified_at=NULL,verified_by=NULL,verification_rejection_reason='',updated_at=now() RETURNING *",
        [organization.id,businessName,phone,address,region,district])).rows[0];
      await client.query("INSERT INTO public.seller_verification_events(trader_id,actor_id,status,note) VALUES($1,$1,'submitted',$2)",
        [req.trader.id,'Seller submitted business registration reference: '+registrationNumber]);
      await client.query("UPDATE public.traders SET verified=0,updated_at=now() WHERE id=$1",[req.trader.id]);
      return profile;
    });
    return res.status(202).json({ok:true,verification:row});
  }));

  app.get('/api/b2b/admin/verifications',auth,handler(async(req,res)=>{
    if(Number(req.trader.is_platform_admin)!==1)fail(403,'Sehemu hii ni ya wasimamizi wa SOKO pekee.');
    const rows=await query(
      "SELECT b.*,o.name AS organization_name,t.id AS trader_id,t.name AS trader_name,t.handle,t.email,t.phone,t.created_at AS account_created " +
      "FROM public.business_profiles b JOIN public.organizations o ON o.id=b.organization_id JOIN public.traders t ON t.id=o.created_by " +
      "WHERE b.verification_status='pending' ORDER BY b.verification_submitted_at NULLS FIRST LIMIT 200");
    return res.json({ok:true,requests:rows.rows});
  }));

  app.patch('/api/b2b/admin/verifications/:traderId',auth,writeLimit,handler(async(req,res)=>{
    if(Number(req.trader.is_platform_admin)!==1)fail(403,'Sehemu hii ni ya wasimamizi wa SOKO pekee.');
    const traderId=text(req.params.traderId,120),status=String(req.body.status||'');
    if(!['verified','rejected'].includes(status))fail(400,'Chagua verified au rejected.');
    const note=text(req.body.note,1000);
    const result=await transaction(async(client)=>{
      const profile=(await client.query(
        "UPDATE public.business_profiles b SET verification_status=$1,verified_at=CASE WHEN $1='verified' THEN now() ELSE NULL END,verified_by=$2,verification_rejection_reason=CASE WHEN $1='rejected' THEN $3 ELSE '' END,updated_at=now() " +
        "FROM public.organizations o WHERE b.organization_id=o.id AND o.created_by=$4 RETURNING b.organization_id,b.verification_status,b.business_name",
        [status,req.trader.id,note,traderId])).rows[0];
      if(!profile)return null;
      await client.query("UPDATE public.traders SET verified=CASE WHEN $1='verified' THEN 1 ELSE 0 END,updated_at=now() WHERE id=$2",[status,traderId]);
      await client.query("INSERT INTO public.seller_verification_events(trader_id,actor_id,status,note) VALUES($1,$2,$3,$4)",
        [traderId,req.trader.id,status,note]);
      return profile;
    });
    if(!result)fail(404,'Ombi la uthibitishaji halijapatikana.');
    return res.json({ok:true,verification:result});
  }));

  app.get('/api/b2b/staff/session',studioAuth,handler(async(req,res)=>{
    if(!req.staff)return res.status(404).json({ok:false,error:'Hakuna kikao cha mfanyakazi.'});
    return res.json({ok:true,trader:{id:req.trader.id,name:req.trader.name,handle:req.trader.handle,accountType:req.trader.account_type,country:req.trader.country,city:req.trader.city,logoUrl:req.trader.logo_url||''},
      staff:{id:req.staff.id,name:req.staff.name,role:req.staff.role,permissions:req.staff.permissions}});
  }));

  app.get('/api/b2b/staff',ownerAuth,handler(async(req,res)=>{
    const rows=await query(
      "SELECT sa.id,sa.employee_record_id,sa.email,sa.role,sa.permissions,sa.active,sa.last_login_at,sa.created_at,sr.data->>'name' AS name,sr.data->>'phone' AS phone " +
      "FROM public.staff_accounts sa JOIN public.studio_records sr ON sr.record_id=sa.employee_record_id " +
      "WHERE sa.trader_id=$1 ORDER BY sa.created_at DESC",[req.trader.id]);
    return res.json({ok:true,staff:rows.rows});
  }));

  app.put('/api/b2b/staff/:employeeId/access',ownerAuth,writeLimit,handler(async(req,res)=>{
    const employeeId=text(req.params.employeeId,120),b=req.body||{};
    const employee=(await query(
      "SELECT record_id,data FROM public.studio_records WHERE record_id=$1 AND trader_id=$2 AND record_type='employee' AND archived=false",
      [employeeId,req.trader.id])).rows[0];
    if(!employee)fail(404,'Mfanyakazi hajapatikana kwenye biashara yako.');
    const email=text(b.email,254).toLowerCase(),password=String(b.password||'');
    const role=ROLES.has(b.role)?b.role:'viewer';
    if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(email))fail(400,'Weka barua pepe sahihi ya mfanyakazi.');
    if(password.length<10)fail(400,'Nywila ya mfanyakazi iwe na angalau herufi 10.');
    const permissions=Array.isArray(b.permissions)?[...new Set(b.permissions.map(x=>text(x,40)).filter(x=>PERMISSIONS.has(x)))]:[];
    if(!permissions.length)fail(400,'Mpe mfanyakazi angalau ruhusa moja.');
    const existing=(await query("SELECT id FROM public.staff_accounts WHERE employee_record_id=$1 AND trader_id=$2",[employeeId,req.trader.id])).rows[0];
    const accountId=existing?.id||id('STAFF'),hash=passwordHash(password);
    await transaction(async(client)=>{
      if(existing){
        await client.query("UPDATE public.staff_accounts SET email=$1,password_hash=$2,role=$3,permissions=$4::jsonb,active=true,updated_at=now() WHERE id=$5 AND trader_id=$6",
          [email,hash,role,JSON.stringify(permissions),accountId,req.trader.id]);
      }else{
        await client.query("INSERT INTO public.staff_accounts(id,trader_id,employee_record_id,email,password_hash,role,permissions) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)",
          [accountId,req.trader.id,employeeId,email,hash,role,JSON.stringify(permissions)]);
      }
      const data={...(employee.data||{}),loginEnabled:true,email,role,permissions};
      await client.query("UPDATE public.studio_records SET data=$1::jsonb,updated_at=now() WHERE record_id=$2 AND trader_id=$3",
        [JSON.stringify(data),employeeId,req.trader.id]);
    });
    return res.json({ok:true,staff:{id:accountId,employeeRecordId:employeeId,email,role,permissions,active:true}});
  }));

  app.post('/api/b2b/staff/login',rateLimit({windowMs:900000,max:8,keyPrefix:'staff_login'}),handler(async(req,res)=>{
    const handle=text(req.body.businessHandle,80).toLowerCase(),email=text(req.body.email,254).toLowerCase(),password=String(req.body.password||'');
    if(!handle||!email||password.length<10)fail(400,'Weka business handle, barua pepe na nywila ya mfanyakazi.');
    const row=(await query(
      "SELECT sa.*,t.id AS owner_id,t.name AS owner_name,t.handle,t.account_type,t.account_status,sr.data->>'name' AS staff_name " +
      "FROM public.staff_accounts sa JOIN public.traders t ON t.id=sa.trader_id JOIN public.studio_records sr ON sr.record_id=sa.employee_record_id " +
      "WHERE t.handle=$1 AND lower(sa.email)=$2 AND sa.active=true AND t.account_status='active' AND sr.archived=false AND sr.trader_id=t.id",
      [handle,email])).rows[0];
    if(!row||!verifyPassword(password,row.password_hash))return res.status(401).json({ok:false,error:'Taarifa za kuingia si sahihi.'});
    if(!['wholesaler','retailer'].includes(String(row.account_type).toLowerCase()))return res.status(403).json({ok:false,error:'Akaunti hii si akaunti ya biashara.'});
    const sid=crypto.randomBytes(32).toString('hex'),expires=Date.now()+12*60*60*1000;
    await query("INSERT INTO public.staff_sessions(session_id,staff_id,expires_at) VALUES($1,$2,$3)",[sid,row.id,expires]);
    await query("UPDATE public.staff_accounts SET last_login_at=now() WHERE id=$1",[row.id]);
    const payload=Buffer.from(JSON.stringify({sid,staffId:row.id,exp:expires})).toString('base64url');
    const sig=signedPayload(secret,payload);
    res.setHeader('Set-Cookie','soko_staff_session='+payload+'.'+sig+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200'+(process.env.NODE_ENV==='production'?'; Secure':''));
    return res.json({ok:true,trader:{id:row.owner_id,name:row.owner_name,handle:row.handle,accountType:row.account_type,country:row.country,city:row.city,logoUrl:row.logo_url||''},staff:{id:row.id,name:row.staff_name||'Staff',role:row.role,permissions:row.permissions,ownerName:row.owner_name}});
  }));

  app.post('/api/b2b/staff/logout',handler(async(req,res)=>{
    const session=parseStaffCookie(req,secret);
    if(session)await query("UPDATE public.staff_sessions SET revoked_at=$1 WHERE session_id=$2",[Date.now(),session.sid]);
    res.setHeader('Set-Cookie','soko_staff_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'+(process.env.NODE_ENV==='production'?'; Secure':''));
    return res.json({ok:true});
  }));
}

module.exports={registerB2BRoutes,createStudioAuth,PERMISSIONS};
