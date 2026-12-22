import {api,esc,money,dateLabel,CATEGORIES,REGIONS} from './api.mjs';

const TYPES = [
  ['dashboard','Muhtasari'],
  ['orders','Oda za SOKO'],
  ['product','Bidhaa na stoo'],
  ['stock','Historia ya stock'],
  ['sale','Mauzo / POS'],
  ['customer','Wateja'],
  ['invoice','Invoices'],
  ['purchase','Manunuzi'],
  ['supplier','Suppliers'],
  ['expense','Matumizi'],
  ['income','Mapato'],
  ['delivery','Uwasilishaji'],
  ['promotion','Matangazo na ofa'],
  ['wholesale','Biashara ya jumla'],
  ['branch','Matawi'],
  ['employee','Timu'],
  ['ai','SOKO AI'],
  ['notifications','Taarifa']
];
const TYPE_NAMES={product:'Bidhaa',customer:'Wateja',supplier:'Suppliers',branch:'Matawi',employee:'Timu',sale:'Mauzo',purchase:'Manunuzi',invoice:'Invoices',delivery:'Uwasilishaji',expense:'Matumizi',income:'Mapato',promotion:'Matangazo'};
const nextStatus={'Oda Imetumwa Dukani':'Inashughulikiwa','Inashughulikiwa':'Imetumwa','Imetumwa':'Imepokelewa'};
const statusLabel=value=>({'Oda Imetumwa Dukani':'Oda mpya','Inashughulikiwa':'Inashughulikiwa','Imetumwa':'Imetumwa','Imepokelewa':'Imepokelewa','Imeghairiwa':'Imeghairiwa'}[value]||value||'—');
let selected='dashboard',cache={},summary=null,orders=[],posts=[];

const field=(name,label,type='text',opts={})=>{
 if(type&&typeof type==='object'){opts=type;type='text';}
 const required=opts.required===false?'':' required';
 const attrs=(opts.attrs||'');
 if(type==='select')return '<label class="field"><span>'+label+'</span><select name="'+name+'"'+required+attrs+'>'+(opts.options||[]).map(x=>'<option value="'+esc(x[0])+'">'+esc(x[1])+'</option>').join('')+'</select></label>';
 if(type==='textarea')return '<label class="field '+(opts.full?'full':'')+'"><span>'+label+'</span><textarea name="'+name+'"'+required+attrs+' placeholder="'+esc(opts.placeholder||'')+'"></textarea></label>';
 return '<label class="field '+(opts.full?'full':'')+'"><span>'+label+'</span><input name="'+name+'" type="'+type+'"'+required+attrs+' placeholder="'+esc(opts.placeholder||'')+'" value="'+esc(opts.value||'')+'"></label>';
};
const options=(items,first)=>[[ '',first||'Chagua' ],...items.map(v=>[v,v])];
const defaultForm = type => {
 const n=field;
 if(type==='product')return n('name','Jina la bidhaa','text',{attrs:' maxlength="120"'})+n('sku','SKU (hiari)')+n('barcode','Barcode (hiari)')+n('category','Kundi','select',{options:options(CATEGORIES,'Chagua kundi')})+n('unit','Kipimo','text',{value:'Kipande'})+n('costPriceTzs','Bei ya kununua (TZS)','number',{value:'0',attrs:' min="0"'})+n('sellingPriceTzs','Bei ya kuuza (TZS)','number',{attrs:' min="1"'})+n('wholesalePriceTzs','Bei ya jumla (TZS)','number',{value:'0',attrs:' min="0"',required:false})+n('minimumOrderQty','Kiasi cha chini cha jumla','number',{value:'1',attrs:' min="1"'})+n('stockQty','Stock ya mwanzo','number',{value:'0',attrs:' min="0" step="0.001"'})+n('reorderLevel','Kiwango cha kuagiza tena','number',{value:'0',attrs:' min="0" step="0.001"'})+n('description','Maelezo','textarea',{full:true,required:false});
 if(type==='customer')return n('name','Jina la mteja')+n('phone','Simu','tel',{required:false})+n('email','Barua pepe','email',{required:false})+n('location','Eneo',{required:false})+n('creditLimitTzs','Kikomo cha mkopo (TZS)','number',{value:'0',attrs:' min="0"',required:false})+n('notes','Maelezo','textarea',{full:true,required:false});
 if(type==='supplier')return n('name','Jina la supplier')+n('contactName','Mtu wa mawasiliano',{required:false})+n('phone','Simu','tel',{required:false})+n('email','Barua pepe','email',{required:false})+n('location','Eneo',{required:false})+n('paymentTerms','Masharti ya malipo',{required:false})+n('notes','Maelezo','textarea',{full:true,required:false});
 if(type==='branch')return n('name','Jina la tawi')+n('code','Msimbo',{required:false})+n('address','Anwani',{full:true,required:false})+n('phone','Simu','tel',{required:false})+n('managerName','Meneja',{required:false});
 if(type==='employee')return n('name','Jina la mfanyakazi')+n('email','Barua pepe','email',{required:false})+n('phone','Simu','tel',{required:false})+n('role','Jukumu','select',{options:options(['manager','sales','inventory','finance','delivery','marketing','viewer','owner'],'Chagua jukumu')})+n('notes','Maelezo','textarea',{full:true,required:false});
 if(type==='delivery')return n('recipientName','Jina la mpokeaji')+n('recipientPhone','Simu ya mpokeaji','tel',{required:false})+n('address','Anwani', 'text',{full:true})+n('area','Eneo / mkoa',{required:false})+n('deliveryPartner','Mtoa huduma',{required:false})+n('partnerPhone','Simu ya mtoa huduma','tel',{required:false})+n('deliveryFeeTzs','Ada ya usafirishaji (TZS)','number',{value:'0',attrs:' min="0"',required:false})+n('referenceId','Namba ya rejea',{required:false})+n('notes','Maelezo','textarea',{full:true,required:false});
 if(type==='promotion')return n('title','Jina la ofa')+n('code','Msimbo wa ofa',{required:false})+n('discountType','Aina ya punguzo','select',{options:[['percentage','Asilimia'],['fixed','Kiasi maalum']]})+n('discountValue','Thamani ya punguzo','number',{attrs:' min="0"'})+n('startsAt','Tarehe ya kuanza','date',{required:false})+n('endsAt','Tarehe ya mwisho','date',{required:false})+n('description','Maelezo','textarea',{full:true,required:false});
 if(type==='expense'||type==='income')return n('amountTzs','Kiasi (TZS)','number',{attrs:' min="1"'})+n('category','Kategoria',{value:type==='income'?'Mauzo':'Matumizi ya biashara'})+n('account','Akaunti','select',{options:[['cash','Taslimu'],['bank','Benki'],['mobile_money','Mobile money'],['other','Nyingine']]})+n('paymentMethod','Njia ya malipo','select',{options:[['cash','Taslimu'],['bank','Benki'],['mobile_money','Mobile money'],['other','Nyingine']]})+n('transactionDate','Tarehe','date',{value:new Date().toISOString().slice(0,10)})+n('reference','Rejea',{required:false})+n('description','Maelezo','textarea',{full:true,required:false});
 return '';
};
function selectedData(type,record){
 const d=record?.data||{};
 const fields=type==='product'?['name','sku','category','unit','sellingPriceTzs','costPriceTzs','stockQty','reorderLevel']:
 type==='customer'?['name','phone','email','location','ordersCount','totalOrderValueTzs']:
 type==='supplier'?['name','contactName','phone','email','location','purchasesCount']:
 type==='sale'?['saleNo','customerName','totalTzs','paidTzs','paymentStatus','soldAt']:
 type==='purchase'?['purchaseNo','supplierName','totalTzs','paidTzs','paymentStatus','purchasedAt']:
 type==='invoice'?['invoiceNo','customerName','totalTzs','paidTzs','status','dueDate']:
 type==='expense'||type==='income'?['category','description','amountTzs','transactionDate','paymentMethod']:
 type==='delivery'?['recipientName','address','status','deliveryFeeTzs']:
 type==='branch'?['name','code','address','phone']:
 type==='employee'?['name','role','phone','active']:
 type==='promotion'?['title','code','discountValue','status']:Object.keys(d).slice(0,6);
 return fields.map(key=>{
  let value=d[key];
  if(value===undefined||value===null||value==='')return '';
  if(/Tzs$/.test(key)||/PriceTzs$/.test(key))value=money(value);
  if(key==='status'||key==='paymentStatus')value=String(value);
  return '<div><small>'+esc(key.replace(/([A-Z])/g,' $1'))+'</small><strong>'+esc(Array.isArray(value)?value.join(', '):value)+'</strong></div>';
 }).filter(Boolean).join('');
}
function recordRows(type,records){
 if(!records.length)return '<div class="empty-state"><h3>Bado hakuna '+esc(TYPE_NAMES[type]||'rekodi')+'</h3><p>Rekodi mpya utakazoongeza zitaonekana hapa.</p></div>';
 return '<div class="record-list">'+records.map(r=>{
  const d=r.data||{},financial=['sale','purchase','invoice'].includes(type),balance=Math.max(0,Number(d.totalTzs||0)-Number(d.paidTzs||0));
  const payment=financial&&balance>0?'<form class="studio-payment" data-payment-id="'+esc(r.id)+'"><input name="amountTzs" type="number" min="1" max="'+balance+'" placeholder="Malipo (TZS)" required><select name="paymentMethod"><option value="cash">Taslimu</option><option value="mobile_money">Mobile money</option><option value="bank">Benki</option><option value="other">Nyingine</option></select><button class="btn btn-outline btn-small">Rekodi malipo</button><p class="form-message"></p></form>':'';
  return '<div class="record-row"><div><strong>'+esc(d.name||d.title||d.productName||d.saleNo||d.invoiceNo||d.purchaseNo||d.category||r.id)+'</strong><small>'+esc(r.id)+' · '+dateLabel(r.createdAt)+'</small><div class="record-attributes">'+selectedData(type,r)+'</div>'+payment+'</div><span class="status-pill">'+esc(d.status||d.paymentStatus||'Haiwekwa')+'</span></div>';
 }).join('')+'</div>';
}
function kpi(label,value){return '<div class="kpi"><small>'+label+'</small><strong>'+value+'</strong></div>';}
function dashboardHtml(){
 const s=summary||{};
 return '<div class="studio-kpis">'+kpi('Mauzo leo',money(s.salesTodayTzs))+kpi('Mauzo mwezi huu',money(s.salesMonthTzs))+kpi('Faida ghafi iliyokadiriwa',money(s.grossProfitMonthTzs))+kpi('Matumizi mwezi huu',money(s.expensesMonthTzs))+kpi('Bidhaa',s.productCount||0)+kpi('Stock ya chini',s.lowStockCount||0)+kpi('Wateja',s.customerCount||0)+kpi('Oda zinazohitaji hatua',s.pendingOrders||0)+'</div>'+
 '<section class="surface studio-module"><div class="studio-module-head"><h2>Muhtasari wa biashara</h2><span class="status-pill">Taarifa kutoka SOKO</span></div><div class="studio-kpis">'+kpi('Neti iliyokadiriwa',money(s.estimatedNetProfitMonthTzs))+kpi('Thamani ya stock',money(s.stockValueTzs))+kpi('Madeni ya invoice',money(s.invoiceDueTzs))+kpi('Ujumbe mpya',s.unreadMessages||0)+'</div></section>'+
 '<section class="surface studio-module"><div class="studio-module-head"><h2>Hatua za haraka</h2></div><div class="hero-actions"><button class="btn btn-primary" data-studio-tab="sale">Rekodi mauzo</button><button class="btn btn-outline" data-studio-tab="product">Ongeza bidhaa</button><button class="btn btn-outline" data-studio-tab="orders">Angalia oda</button><button class="btn btn-outline" data-studio-tab="expense">Rekodi matumizi</button></div></section>';
}
function transactionForm(type,products,related){
 const pOptions=products.map(r=>[r.id,(r.data?.name||r.id)+' · Stock '+(r.data?.stockQty??0)]),customerOptions=(related.customers||[]).map(r=>[r.id,r.data.name]),supplierOptions=(related.suppliers||[]).map(r=>[r.id,r.data.name]);
 const f=field,productSelect=f('productId','Bidhaa','select',{options:[['','Chagua bidhaa'],...pOptions]}),qty=f('qty','Kiasi','number',{value:'1',attrs:' min="0.001" step="0.001"'});
 const price=type==='sale'?f('unitPriceTzs','Bei kwa kipimo (TZS)','number',{required:false,attrs:' min="1"'}):type==='invoice'?f('unitPriceTzs','Bei kwa kipimo (TZS)','number',{required:false,attrs:' min="1"'}):'';
 const relation=type==='purchase'?f('supplierId','Supplier','select',{options:[['','Chagua supplier'],...supplierOptions],required:false}):f('customerId','Mteja','select',{options:[['','Chagua mteja'],...customerOptions],required:false});
 const label=type==='sale'?'Rekodi mauzo / POS':type==='purchase'?'Rekodi manunuzi':'Tengeneza invoice';
 return '<form class="studio-form" data-record-form="'+type+'"><h3>'+label+'</h3><div class="form-grid">'+productSelect+qty+price+relation+
 f(type==='purchase'?'unitCostTzs':'paidTzs',type==='purchase'?'Gharama ya ununuzi (TZS)':'Kiasi kilicholipwa (TZS)','number',{value:'0',attrs:' min="0"',required:false})+
 f('discountTzs','Punguzo (TZS)','number',{value:'0',attrs:' min="0"',required:false})+
 f('paymentMethod','Njia ya malipo','select',{options:[['cash','Taslimu'],['mobile_money','Mobile money'],['bank','Benki'],['credit','Mkopo'],['other','Nyingine']],required:false})+
 f('customerName','Jina la mteja','text',{required:type!=='purchase'})+
 (type==='purchase'?f('supplierName','Jina la supplier','text',{required:false}):'')+
 (type==='invoice'?f('dueDate','Tarehe ya mwisho','date',{required:false}):'')+
 f('notes','Maelezo','textarea',{full:true,required:false})+
 '<div class="field full"><button class="btn btn-primary" type="submit">Hifadhi rekodi</button><p class="form-message"></p></div></div><p class="subtle-note">Stock husasishwa ndani ya transaction ya SOKO: mauzo hupunguza stock na manunuzi huongeza stock.</p></form>';
}
function recordModule(type,records,products,related){
 const title=TYPE_NAMES[type]||type;
 const forms=['sale','purchase','invoice'].includes(type)?transactionForm(type,products,related):
 '<form class="studio-form" data-record-form="'+type+'"><h3>Ongeza '+title.toLowerCase()+'</h3><div class="form-grid">'+defaultForm(type)+'<div class="field full"><button class="btn btn-primary" type="submit">Hifadhi '+title.toLowerCase()+'</button><p class="form-message"></p></div></div></form>';
 return '<section class="surface studio-module"><div class="studio-module-head"><div><h2>'+title+'</h2><p>Rekodi zako binafsi za biashara.</p></div><span class="status-pill">'+records.length+' rekodi</span></div>'+recordRows(type,records)+forms+'</section>';
}
function orderModule(){
 if(!orders.length)return '<section class="surface studio-module">'+emptyState('Bado hakuna oda za sokoni','Oda zitakazotumwa na wateja zitaonekana hapa.')+'</section>';
 return '<section class="surface studio-module"><div class="studio-module-head"><h2>Oda kutoka SOKO Marketplace</h2><span class="status-pill">'+orders.length+' oda</span></div><div class="record-list">'+orders.map(o=>{
  const next=nextStatus[o.status];
  const action=next?'<button class="btn btn-primary btn-small" data-order-next="'+esc(o.id)+'" data-next="'+esc(next)+'">Weka: '+esc(next)+'</button>':'<span class="status-pill">'+esc(statusLabel(o.status))+'</span>';
  return '<div class="record-row"><div><strong>'+esc(o.title||o.product_title)+'</strong><small>'+esc(o.id)+' · '+esc(o.buyer_name)+' · '+esc(o.destination)+'</small><small>'+Number(o.qty||1)+' × '+money(o.total_tzs)+'</small></div><div style="text-align:right"><span class="status-pill">'+esc(statusLabel(o.status))+'</span><div style="margin-top:8px">'+action+'</div></div></div>';
 }).join('')+'</div><p class="subtle-note">Mtiririko: oda mpya → inashughulikiwa → imetumwa → mnunuzi anathibitisha kupokea. Oda hizi si uthibitisho wa malipo ya mtandaoni.</p></section>';
}
function wholesaleModule(){
 return '<section class="surface studio-module"><div class="studio-module-head"><h2>Ombi za bei za jumla</h2><button class="btn btn-outline btn-small" data-refresh-rfqs>Onyesha upya</button></div><div id="rfq-results"><p>Inapakia maombi ya bei…</p></div></section>';
}
function notificationsModule(items){
 return '<section class="surface studio-module"><div class="studio-module-head"><h2>Taarifa za biashara</h2><button class="btn btn-outline btn-small" data-read-all>Weka zote zimesomwa</button></div>'+(items.length?'<div class="record-list">'+items.map(n=>'<div class="record-row"><div><strong>'+esc(n.title)+'</strong><small>'+esc(n.body)+' · '+dateLabel(n.created_at)+'</small></div>'+(n.read_at?'<span class="status-pill">Imesomwa</span>':'<button class="btn btn-outline btn-small" data-read="'+esc(n.id)+'">Soma</button>')+'</div>').join('')+'</div>':emptyState('Hakuna taarifa mpya','Taarifa za oda, ujumbe na shughuli zitaonekana hapa.'))+'</section>';
}
export function mountStudio(user){
 const nav=TYPES.map(([id,label])=>{
  const current=id==='dashboard'?'true':'false';
  return '<button type="button" data-studio-tab="'+id+'" aria-current="'+current+'">'+label+'</button>';
 }).join('');
 return '<div class="wrap studio-shell" id="studio-root"><aside class="studio-sidebar"><span class="eyebrow">SOKO BUSINESS</span><h2>Trader Studio</h2><p style="color:#d2e0d6;font-size:10px;margin-bottom:13px">'+esc(user.name)+'</p><nav class="studio-nav">'+nav+'</nav></aside><div class="studio-content"><div class="studio-top"><div><span class="eyebrow">USIMAMIZI WA BIASHARA</span><h1>Muhtasari wa biashara</h1><p style="font-size:11px">Taarifa zako binafsi, zikisasishwa na shughuli za SOKO.</p></div><a class="btn btn-outline btn-small" href="/rebuild/account">Rudi akaunti</a></div><div id="studio-main"><p>Inapakia Trader Studio…</p></div></div></div>';
}
async function loadRfq(container){
 try{
  const result=await api('/api/rfqs');
  const list=result.requests||[];
  if(!list.length){container.innerHTML=emptyState('Hakuna ombi wazi kwa sasa','Maombi mapya kutoka kwa wanunuzi yataonekana hapa.');return;}
  const products=cache.posts||[];
  container.innerHTML=list.map(r=>{
   const offers=products.filter(p=>(p.allowWholesale===true||p.allow_wholesale===true));
   return '<div class="rfq-card"><div class="studio-module-head"><div><span class="eyebrow">'+esc(r.category)+'</span><h3>'+esc(r.product_name)+'</h3><p>'+esc(r.quantity)+' '+esc(r.unit)+' · '+esc(r.destination_region)+' · Nukuu '+esc(r.quote_count||0)+'</p></div><span class="status-pill">Ombi wazi</span></div><p>'+esc(r.specifications||'Hakuna maelezo ya ziada.')+'</p>'+
    (offers.length?'<form class="studio-form" data-quote-form="'+esc(r.id)+'"><h3>Tuma nukuu kupitia bidhaa yako</h3><div class="form-grid">'+field('postId','Bidhaa yako','select',{options:[['','Chagua bidhaa yako'],...offers.map(p=>[p.id,p.productTitle])]} )+field('unitPriceTzs','Bei kwa kipimo (TZS)','number',{attrs:' min="1"'})+field('deliveryDays','Siku za kufikisha','number',{value:'7',attrs:' min="0"'})+field('deliveryFeeTzs','Ada ya kufikisha (TZS)','number',{value:'0',attrs:' min="0"'})+field('validDays','Nukuu iwe halali siku','number',{value:'7',attrs:' min="1" max="30"'})+field('notes','Maelezo','textarea',{full:true,required:false})+'<div class="field full"><button class="btn btn-primary">Tuma bei</button><p class="form-message"></p></div></div></form>':'<p class="subtle-note">Chapisha bidhaa na washa mauzo ya jumla ili kutuma nukuu.</p>')+
   '</div>';
  }).join('');
 }catch(error){container.innerHTML='<p class="notice error">'+esc(error.message)+'</p>';}
}
export async function initStudio(root,user,toast){
 const main=root.querySelector('#studio-main');
 const load=async(tab)=>{
  selected=tab;
  root.querySelectorAll('[data-studio-tab]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.studioTab===tab)));
  const label=TYPES.find(x=>x[0]===tab)?.[1]||'Trader Studio';
  root.querySelector('.studio-top h1').textContent=label;
  main.innerHTML='<p>Inapakia '+esc(label.toLowerCase())+'…</p>';
  try{
   if(tab==='dashboard'){
    const [s,o]=await Promise.all([api('/api/studio/summary'),api('/api/studio/marketplace-orders')]);
    summary=s.summary;orders=o.orders||[];
    main.innerHTML=dashboardHtml()+orderModule();
    return;
   }
   if(tab==='orders'){orders=(await api('/api/studio/marketplace-orders')).orders||[];main.innerHTML=orderModule();return;}
   if(tab==='ai'){main.innerHTML='<section class="surface studio-module"><div class="studio-module-head"><h2>SOKO AI Business Assistant</h2><span class="status-pill">Msaidizi wa biashara</span></div><div class="studio-ai"><p>Uliza kuhusu taarifa zako za biashara, stock, mauzo na hatua za uendeshaji. Jibu hutegemea data iliyopo kwenye akaunti yako.</p><form id="studio-ai-form" style="margin-top:12px"><label class="field"><span>Swali lako</span><textarea name="prompt" required placeholder="Ni bidhaa zipi zinakaribia kuisha?"></textarea></label><button class="btn btn-primary" style="margin-top:10px">Uliza SOKO AI</button><p class="form-message"></p></form><div id="studio-ai-answer"></div></div></section>';return;}
   if(tab==='wholesale'){main.innerHTML=wholesaleModule();cache.posts=await api('/api/posts/public').then(x=>x.posts||[]).catch(()=>[]);await loadRfq(main.querySelector('#rfq-results'));return;}
   if(tab==='notifications'){const data=await api('/api/studio/notifications?limit=40');main.innerHTML=notificationsModule(data.notifications||[]);return;}
   if(tab==='stock'){const data=await api('/api/studio/stock-movements');const rows=data.movements||[];main.innerHTML='<section class="surface studio-module"><div class="studio-module-head"><h2>Historia ya stock</h2><span class="status-pill">'+rows.length+' mabadiliko</span></div>'+(rows.length?'<div class="studio-table-wrap"><table class="studio-table"><thead><tr><th>Tarehe</th><th>Bidhaa</th><th>Aina</th><th>Mabadiliko</th><th>Stock baada</th><th>Rejea</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+dateLabel(x.created_at)+'</td><td>'+esc(x.product_name)+'</td><td>'+esc(x.movement_type)+'</td><td>'+esc(x.quantity_change)+'</td><td>'+esc(x.quantity_after)+'</td><td>'+esc(x.reference_id||x.note||'—')+'</td></tr>').join('')+'</tbody></table></div>':emptyState('Hakuna mabadiliko ya stock','Mauzo, manunuzi na marekebisho yataonekana hapa.'))+'</section>';return;}
   const [data,products,customers,suppliers]=await Promise.all([
    api('/api/studio/records?type='+encodeURIComponent(tab)+'&limit=250'),
    ['sale','purchase','invoice','product'].includes(tab)?api('/api/studio/records?type=product&limit=250').then(x=>x.records||[]):Promise.resolve([]),
    ['sale','invoice'].includes(tab)?api('/api/studio/records?type=customer&limit=250').then(x=>x.records||[]):Promise.resolve([]),
    tab==='purchase'?api('/api/studio/records?type=supplier&limit=250').then(x=>x.records||[]):Promise.resolve([])
   ]);
   cache[tab]=data.records||[];
   const related={customers,suppliers};
   main.innerHTML=recordModule(tab,cache[tab],products,related);
   if(tab==='product')main.insertAdjacentHTML('beforeend','<section class="surface studio-module"><div class="studio-module-head"><h2>Mabadiliko ya stock</h2><span class="status-pill">Rekodi ya hesabu</span></div><div class="record-list">'+cache.product.map(p=>'<form class="record-row" data-stock-form="'+esc(p.id)+'"><div><strong>'+esc(p.data.name)+'</strong><small>Stock: '+esc(p.data.stockQty)+' · Reorder: '+esc(p.data.reorderLevel)+'</small></div><div style="display:flex;gap:6px;align-items:center"><input name="quantityChange" class="input" style="width:100px" type="number" step="0.001" required placeholder="+ / −"><button class="btn btn-outline btn-small">Badili</button></div><p class="form-message"></p></form>').join('')+'</div><p class="subtle-note">Stock haisogezwi kwa kubadilisha namba tu. Kila marekebisho huandikwa kwenye historia ya stock.</p></section>');
   if(tab==='employee')main.insertAdjacentHTML('afterbegin','<div class="notice">Hapa unasimamia taarifa na jukumu la mfanyakazi. Uwezo wa mfanyakazi kuingia kwa akaunti yake tofauti haujawezeshwa kwenye backend ya sasa.</div>');
  }catch(error){main.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';}
 };
 root.addEventListener('click',async event=>{
  const tab=event.target.closest('[data-studio-tab]');if(tab){await load(tab.dataset.studioTab);return;}
  const next=event.target.closest('[data-order-next]');if(next){next.disabled=true;try{await api('/api/orders/'+encodeURIComponent(next.dataset.orderNext)+'/status',{status:next.dataset.next},'PATCH');orders=(await api('/api/studio/marketplace-orders')).orders||[];main.innerHTML=orderModule();toast('Hali ya oda imesasishwa.');}catch(e){toast(e.message,true);next.disabled=false;}return;}
  const read=event.target.closest('[data-read]');if(read){try{await api('/api/studio/notifications/'+encodeURIComponent(read.dataset.read)+'/read',{},'PATCH');await load('notifications');}catch(e){toast(e.message,true);}return;}
  if(event.target.closest('[data-read-all]')){try{await api('/api/studio/notifications/read-all',{},'PATCH');await load('notifications');}catch(e){toast(e.message,true);}return;}
  if(event.target.closest('[data-refresh-rfqs]'))await load('wholesale');
 });
 root.addEventListener('submit',async event=>{
  const form=event.target;if(!(form instanceof HTMLFormElement))return;
  const type=form.dataset.recordForm;
  const stockId=form.dataset.stockForm;
  const quoteId=form.dataset.quoteForm;
  const paymentId=form.dataset.paymentId;
  if(!type&&!stockId&&!quoteId&&!paymentId&&form.id!=='studio-ai-form')return;
  event.preventDefault();
  const btn=form.querySelector('button[type=submit],button:not([type])'),msg=form.querySelector('.form-message');
  const show=(text,error=false)=>{if(msg){msg.className='form-message'+(error?' notice error':' notice');msg.textContent=text;}else toast(text,error);};
  const values=Object.fromEntries(new FormData(form).entries());
  try{
   if(btn)btn.disabled=true;
   if(type){
    let data={...values};
    if(['sale','purchase','invoice'].includes(type)){
     const qty=Number(values.qty),productId=values.productId;
     if(!Number.isFinite(qty)||qty<=0)throw new Error('Weka kiasi sahihi.');
     data={...values,items:[{productId,qty,unitPriceTzs:values.unitPriceTzs?Number(values.unitPriceTzs):undefined,unitCostTzs:values.unitCostTzs?Number(values.unitCostTzs):undefined}],paidTzs:Number(values.paidTzs||0),discountTzs:Number(values.discountTzs||0)};
     delete data.productId;delete data.qty;delete data.unitPriceTzs;delete data.unitCostTzs;
     ['sale','invoice'].includes(type)&&values.customerId&&(data.customerId=values.customerId);
     type==='purchase'&&values.supplierId&&(data.supplierId=values.supplierId);
    }else{
     for(const key of ['costPriceTzs','sellingPriceTzs','wholesalePriceTzs','minimumOrderQty','stockQty','reorderLevel','creditLimitTzs','discountValue','discountTzs','deliveryFeeTzs','amountTzs'])if(data[key]!==undefined&&data[key]!=='')data[key]=Number(data[key]);
     if(type==='product')data.isActive=true;
    }
    await api('/api/studio/records',{type,data});
    toast('Rekodi imehifadhiwa.');await load(type);return;
   }
   if(stockId){
    await api('/api/studio/records/'+encodeURIComponent(stockId)+'/stock-adjustments',{quantityChange:Number(values.quantityChange),note:'Marekebisho kutoka Trader Studio'});
    toast('Stock imesasishwa.');await load('product');return;
   }
   if(quoteId){
    const data={...values,unitPriceTzs:Number(values.unitPriceTzs),deliveryDays:Number(values.deliveryDays||7),deliveryFeeTzs:Number(values.deliveryFeeTzs||0),validDays:Number(values.validDays||7)};
    await api('/api/rfqs/'+encodeURIComponent(quoteId)+'/quotes',data);
    show('Nukuu imetumwa.');form.reset();return;
   }
   if(paymentId){
    await api('/api/studio/records/'+encodeURIComponent(paymentId)+'/payments',{amountTzs:Number(values.amountTzs),paymentMethod:values.paymentMethod});
    toast('Malipo yamehifadhiwa na salio limesasishwa.');await load(selected);return;
   }
   if(form.id==='studio-ai-form'){
    const result=await api('/api/studio/ai/assistant',{prompt:values.prompt});
    main.querySelector('#studio-ai-answer').innerHTML='<div class="studio-ai-answer">'+esc(result.reply)+'</div>';show('Jibu limepokelewa.');return;
   }
  }catch(error){show(error.message,true);}
  finally{if(btn&&btn.isConnected)btn.disabled=false;}
 });
 await load(new URLSearchParams(location.search).get('tab')||'dashboard');
}
