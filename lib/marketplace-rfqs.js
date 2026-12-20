'use strict';
const crypto = require('node:crypto');

function makeId(prefix) { return prefix + '-' + crypto.randomBytes(10).toString('hex').toUpperCase(); }
function clean(value, max = 500) { return String(value == null ? '' : value).trim().slice(0, max); }
function fail(status, message) { const e = new Error(message); e.status = status; throw e; }
function handler(fn) { return (req,res,next) => Promise.resolve(fn(req,res,next)).catch(e => {
  if (e.status) return res.status(e.status).json({ok:false,error:e.message});
  if (e.code === '23505') return res.status(409).json({ok:false,error:'Tayari umetuma bei kwa ombi hili.'});
  console.error('[SOKO RFQ]',e.message); return next(e);
}); }

function registerRfqRoutes(app,{auth,query,transaction,rateLimit}) {
  const writeLimit=rateLimit({windowMs:60000,max:20,keyPrefix:'rfq_write'});
  app.get('/api/rfqs',auth,handler(async(req,res)=>{
    const mine=req.query.mine==='1';
    const rows=mine
      ? await query(`SELECT r.*, (SELECT COUNT(*)::int FROM public.marketplace_rfq_quotes q WHERE q.rfq_id=r.id) quote_count
          FROM public.marketplace_rfqs r WHERE r.buyer_id=$1 ORDER BY r.created_at DESC LIMIT 100`,[req.trader.id])
      : await query(`SELECT r.id,r.product_name,r.category,r.quantity,r.unit,r.details,r.region,r.district,r.status,r.expires_at,r.created_at,
          t.name AS buyer_name,t.handle AS buyer_handle,
          (SELECT COUNT(*)::int FROM public.marketplace_rfq_quotes q WHERE q.rfq_id=r.id) quote_count
          FROM public.marketplace_rfqs r JOIN public.traders t ON t.id=r.buyer_id
          WHERE r.status IN ('open','quoted') AND r.expires_at>now() AND r.buyer_id<>$1
          ORDER BY r.created_at DESC LIMIT 100`,[req.trader.id]);
    return res.json({ok:true,requests:rows.rows});
  }));

  app.post('/api/rfqs',auth,writeLimit,handler(async(req,res)=>{
    const b=req.body||{},name=clean(b.productName,160),category=clean(b.category,80);
    const qty=Number(b.quantity),unit=clean(b.unit||'piece',32),region=clean(b.region,80);
    const district=clean(b.district,80),details=clean(b.details,2000);
    const days=Math.max(1,Math.min(30,Number.parseInt(b.validDays,10)||7));
    if(name.length<2)fail(400,'Weka jina la bidhaa unayotafuta.');
    if(!Number.isFinite(qty)||qty<=0||qty>100000000||Math.round(qty*1000)!==qty*1000)fail(400,'Weka kiasi sahihi cha bidhaa.');
    if(!region)fail(400,'Chagua mkoa wa kupokea bidhaa.');
    const id=makeId('RFQ');
    const row=(await query(`INSERT INTO public.marketplace_rfqs(id,buyer_id,product_name,category,quantity,unit,details,region,district,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+($10::int * interval '1 day')) RETURNING *`,
      [id,req.trader.id,name,category,qty,unit,details,region,district,days])).rows[0];
    return res.status(201).json({ok:true,request:row});
  }));

  app.post('/api/rfqs/:id/quotes',auth,writeLimit,handler(async(req,res)=>{
    const b=req.body||{},price=Number(b.unitPriceTzs),available=Number(b.availableQuantity);
    if(!Number.isSafeInteger(price)||price<=0||price>1000000000)fail(400,'Weka bei sahihi kwa TZS kwa kila kipimo.');
    if(!Number.isFinite(available)||available<=0||available>100000000)fail(400,'Weka kiasi unachoweza kusambaza.');
    const days=b.deliveryDays==null||b.deliveryDays===''?null:Number(b.deliveryDays);
    if(days!==null&&(!Number.isInteger(days)||days<0||days>365))fail(400,'Weka muda sahihi wa usafirishaji.');
    const result=await transaction(async client=>{
      const rfq=(await client.query("SELECT * FROM public.marketplace_rfqs WHERE id=$1 AND status IN ('open','quoted') AND expires_at>now() FOR UPDATE",[req.params.id])).rows[0];
      if(!rfq)fail(404,'Ombi halipo au muda wake umeisha.');
      if(rfq.buyer_id===req.trader.id)fail(403,'Huwezi kujitumia nukuu kwa ombi lako mwenyewe.');
      if(available<Number(rfq.quantity))fail(400,'Kiasi unachoweza kusambaza ni kidogo kuliko kiasi kilichoombwa.');
      const id=makeId('QTE');
      const quote=(await client.query(`INSERT INTO public.marketplace_rfq_quotes(id,rfq_id,seller_id,unit_price_tzs,available_quantity,delivery_days,terms,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,LEAST($8::timestamptz,now()+interval '30 days')) RETURNING *`,
        [id,rfq.id,req.trader.id,price,available,days,clean(b.terms,1500),rfq.expires_at])).rows[0];
      await client.query("UPDATE public.marketplace_rfqs SET status='quoted',updated_at=now() WHERE id=$1",[rfq.id]);
      return quote;
    });
    return res.status(201).json({ok:true,quote:result});
  }));

  app.get('/api/rfqs/:id/quotes',auth,handler(async(req,res)=>{
    const rfq=(await query('SELECT id,buyer_id FROM public.marketplace_rfqs WHERE id=$1',[req.params.id])).rows[0];
    if(!rfq)return res.status(404).json({ok:false,error:'Ombi halipo.'});
    if(rfq.buyer_id!==req.trader.id){
      const own=(await query('SELECT 1 FROM public.marketplace_rfq_quotes WHERE rfq_id=$1 AND seller_id=$2',[rfq.id,req.trader.id])).rows[0];
      if(!own)return res.status(403).json({ok:false,error:'Huna ruhusa ya kuona nukuu za ombi hili.'});
      const row=(await query('SELECT * FROM public.marketplace_rfq_quotes WHERE rfq_id=$1 AND seller_id=$2',[rfq.id,req.trader.id])).rows;
      return res.json({ok:true,quotes:row});
    }
    const rows=await query('SELECT q.*,t.name AS seller_name,t.handle AS seller_handle,t.logo_url AS seller_logo FROM public.marketplace_rfq_quotes q JOIN public.traders t ON t.id=q.seller_id WHERE q.rfq_id=$1 ORDER BY q.unit_price_tzs ASC,q.created_at ASC',[rfq.id]);
    return res.json({ok:true,quotes:rows.rows});
  }));

  app.post('/api/rfqs/:id/quotes/:quoteId/accept',auth,writeLimit,handler(async(req,res)=>{
    const accepted=await transaction(async client=>{
      const rfq=(await client.query('SELECT * FROM public.marketplace_rfqs WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];
      if(!rfq)return null;
      if(rfq.buyer_id!==req.trader.id)fail(403,'Ni mnunuzi aliyeanzisha ombi pekee anayeweza kukubali nukuu.');
      if(!['open','quoted'].includes(rfq.status))fail(409,'Ombi hili tayari limefungwa.');
      const quote=(await client.query("SELECT * FROM public.marketplace_rfq_quotes WHERE id=$1 AND rfq_id=$2 AND status='pending' FOR UPDATE",[req.params.quoteId,rfq.id])).rows[0];
      if(!quote)fail(404,'Nukuu haipatikani.');
      await client.query("UPDATE public.marketplace_rfq_quotes SET status=CASE WHEN id=$1 THEN 'accepted' ELSE 'rejected' END,updated_at=now() WHERE rfq_id=$2 AND status='pending'",[quote.id,rfq.id]);
      await client.query("UPDATE public.marketplace_rfqs SET status='accepted',accepted_quote_id=$1,updated_at=now() WHERE id=$2",[quote.id,rfq.id]);
      return quote;
    });
    if(!accepted)return res.status(404).json({ok:false,error:'Ombi halipo.'});
    return res.json({ok:true,quote:accepted,message:'Nukuu imekubaliwa. Wasiliana na muuzaji kupanga oda na malipo.'});
  }));
}
module.exports={registerRfqRoutes};
