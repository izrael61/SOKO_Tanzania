(function () {
  'use strict';
  if (window.__SOKO_B2B_UI_V1) return;
  window.__SOKO_B2B_UI_V1 = true;

  const $ = (selector, root=document) => root.querySelector(selector);
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const money = value => 'TZS ' + new Intl.NumberFormat('en-TZ',{maximumFractionDigits:0}).format(Number(value)||0);
  const permissions = ['dashboard','products','inventory','sales','orders','customers','finance','wholesale','suppliers','invoices','deliveries','team','marketing'];
  const permissionLabels = {dashboard:'Dashboard',products:'Products',inventory:'Inventory',sales:'Sales',orders:'Orders',customers:'Customers',finance:'Finance',wholesale:'Wholesale & RFQ',suppliers:'Suppliers',invoices:'Invoices',deliveries:'Delivery',team:'Staff & branches',marketing:'Marketing'};
  const state = {products:[],rfqs:[],myRfqs:[],staff:[],employees:[],storefront:null,profile:null};

  async function api(url, options={}) {
    const response = await fetch(url,{credentials:'same-origin',headers:{Accept:'application/json','Content-Type':'application/json',...(options.headers||{})},...options});
    const result = await response.json().catch(()=>({}));
    if(!response.ok || result.ok===false) throw new Error(result.error||'Ombi halikukamilika. Jaribu tena.');
    return result;
  }
  function feedback(node,message,error=false){
    if(!node)return;
    node.textContent=message;
    node.style.color=error?'#b42318':'#08723e';
  }
  function productOptions(selected=''){
    return state.products.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===selected?'selected':'')+'>'+esc(p.product_title)+' • '+money(p.price_tzs)+'</option>').join('');
  }
  function field(label,name,placeholder,type='text',required=false){
    return '<label class="block text-xs font-bold text-slate-700">'+esc(label)+'<input class="rfq-field mt-1" name="'+esc(name)+'" type="'+type+'" placeholder="'+esc(placeholder||'')+'" '+(required?'required':'')+'/></label>';
  }
  function panelShell(title,description,content){
    return '<div class="space-y-5"><header class="rounded-2xl bg-gradient-to-r from-[#071d36] via-[#092b50] to-[#174c78] text-white p-5 sm:p-7"><span class="text-[10px] font-extrabold tracking-[.18em] uppercase text-blue-200">SOKO BUSINESS SUITE</span><h2 class="text-2xl font-extrabold mt-2">'+esc(title)+'</h2><p class="text-sm text-blue-100 mt-1 max-w-3xl">'+esc(description)+'</p></header>'+content+'</div>';
  }
  function setPanel(panel,html){panel.innerHTML=html;}
  function messageBox(message){return '<div class="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">'+esc(message)+'</div>';}
  function renderRfqCard(r){
    return '<article class="rounded-xl border border-slate-200 bg-white p-4 space-y-3"><div class="flex justify-between gap-3"><h3 class="font-extrabold text-sm text-[#092b50]">'+esc(r.product_name)+'</h3><span class="rounded-full bg-emerald-50 px-2 py-1 text-[9px] font-extrabold text-emerald-800">'+Number(r.quote_count||0)+' quotes</span></div><p class="text-xs text-slate-600">'+esc(r.specifications)+'</p><div class="grid grid-cols-2 gap-2 text-[11px] text-slate-600"><span><b>Quantity:</b> '+Number(r.quantity)+' '+esc(r.unit)+'</span><span><b>Buyer:</b> '+esc(r.buyer_name||'SOKO buyer')+'</span><span><b>Location:</b> '+esc([r.destination_district,r.destination_region].filter(Boolean).join(', ')||'Tanzania')+'</span><span><b>Target:</b> '+(r.target_price_tzs?money(r.target_price_tzs):'Not specified')+'</span></div><button type="button" class="rounded-lg bg-[#0b7a43] px-3 py-2 text-[11px] font-extrabold text-white" data-rfq-respond="'+esc(r.id)+'">Send a quotation</button></article>';
  }
  async function loadB2BData(){
    const [products,rfqs,myRfqs]=await Promise.all([
      api('/api/b2b/my-products'),
      api('/api/b2b/rfqs'),
      api('/api/b2b/my-rfqs')
    ]);
    state.products=products.products||[];
    state.rfqs=rfqs.rfqs||[];
    state.myRfqs=myRfqs.rfqs||[];
    return {products:state.products,rfqs:state.rfqs,myRfqs:state.myRfqs,quotes:myRfqs.quotes||[]};
  }
  function renderB2B(panel){
    setPanel(panel,panelShell('B2B Commerce','Manage product variants, minimum order quantities, volume pricing, supplier quotations and buyer requests.',messageBox('Loading your catalogue and open requests…')));
    loadB2BData().then(data=>{
      const productSelect=productOptions();
      const ownRequests=data.myRfqs.map(r=>'<div class="flex items-center justify-between gap-3 border-b border-slate-100 py-2 text-xs"><span><b>'+esc(r.product_name)+'</b><small class="block text-slate-500">'+Number(r.quantity)+' '+esc(r.unit)+' • '+esc(r.status)+'</small></span><span class="font-bold text-emerald-800">'+Number(r.quote_count||0)+' quotes</span></div>').join('')||messageBox('You have not posted a buying request yet.');
      setPanel(panel,panelShell('B2B Commerce','Manage product variants, minimum order quantities, volume pricing, supplier quotations and buyer requests.',
        '<div class="grid grid-cols-1 xl:grid-cols-2 gap-4">'+
          '<section class="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"><div><h3 class="font-extrabold text-[#092b50]">Product variants</h3><p class="text-xs text-slate-500 mt-1">Manage sizes, colours, model and variant stock for a published marketplace product.</p></div>'+
          '<form id="soko-variant-form" class="space-y-3"><label class="block text-xs font-bold text-slate-700">Published product<select class="rfq-field mt-1" name="postId" required>'+productSelect+'</select></label>'+field('Variant title','title','Black / XL', 'text',true)+field('SKU','sku','Optional unique SKU')+field('Variant price (TZS)','priceTzs','Leave blank to use listing price','number')+field('Stock quantity','stockQty','0','number',true)+field('Attributes (JSON)','attributes','{"colour":"Black","size":"XL"}')+'<label class="flex items-center gap-2 text-xs"><input type="checkbox" name="trackInventory" checked/> Track stock for this variant</label><button class="rounded-lg bg-[#0b3158] px-4 py-2.5 text-xs font-extrabold text-white">Add variant</button><p id="soko-variant-msg" class="text-xs" role="status"></p></form></section>'+
          '<section class="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"><div><h3 class="font-extrabold text-[#092b50]">Wholesale pricing</h3><p class="text-xs text-slate-500 mt-1">Set MOQ, order increments and price breaks. Enter breaks as quantity=unit price, one per line.</p></div>'+
          '<form id="soko-tier-form" class="space-y-3"><label class="block text-xs font-bold text-slate-700">Published product<select class="rfq-field mt-1" name="postId" required>'+productSelect+'</select></label>'+field('Minimum order quantity','minimumOrderQty','e.g. 10','number',true)+field('Order quantity increment','quantityIncrement','e.g. 5','number',true)+'<label class="block text-xs font-bold text-slate-700">Volume price breaks<textarea name="breaks" class="rfq-field mt-1" rows="4" placeholder="10=52000&#10;50=48000&#10;100=45000"></textarea></label><p class="text-[10px] text-slate-500">Example: buyers ordering 50 units pay TZS 48,000 each.</p><button class="rounded-lg bg-[#0b7a43] px-4 py-2.5 text-xs font-extrabold text-white">Save wholesale prices</button><p id="soko-tier-msg" class="text-xs" role="status"></p></form></section>'+
        '</div>'+
        '<section class="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"><div class="flex flex-wrap justify-between items-end gap-3"><div><h3 class="font-extrabold text-[#092b50]">Open requests for quotation</h3><p class="text-xs text-slate-500 mt-1">Send competitive offers to buyers across Tanzania.</p></div><button type="button" id="soko-b2b-refresh" class="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">Refresh</button></div><div id="soko-b2b-rfqs" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">'+(data.rfqs.length?data.rfqs.map(renderRfqCard).join(''):messageBox('There are no open buying requests right now.'))+'</div><div id="soko-quote-compose"></div></section>'+
        '<section class="rounded-2xl border border-slate-200 bg-white p-5"><h3 class="font-extrabold text-[#092b50]">My buying requests</h3><div class="mt-2">'+ownRequests+'</div></section>'));
      $('#soko-variant-form',panel)?.addEventListener('submit',async e=>{
        e.preventDefault();const f=e.currentTarget,b=new FormData(f);
        let attributes={};try{attributes=b.get('attributes')?JSON.parse(b.get('attributes')):{}}catch{feedback($('#soko-variant-msg',panel),'Attributes must be valid JSON.',true);return;}
        try{
          await api('/api/b2b/products/'+encodeURIComponent(b.get('postId'))+'/variants',{method:'POST',body:JSON.stringify({title:b.get('title'),sku:b.get('sku'),priceTzs:b.get('priceTzs')||null,stockQty:Number(b.get('stockQty')),trackInventory:b.has('trackInventory'),attributes})});
          feedback($('#soko-variant-msg',panel),'Variant saved.');f.reset();if(f.elements.trackInventory)f.elements.trackInventory.checked=true;
        }catch(err){feedback($('#soko-variant-msg',panel),err.message,true);}
      });
      $('#soko-tier-form',panel)?.addEventListener('submit',async e=>{
        e.preventDefault();const f=e.currentTarget,b=new FormData(f),lines=String(b.get('breaks')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
        const tiers=[];
        try{
          for(const line of lines){const m=line.match(/^(\d+)\s*=\s*(\d+)$/);if(!m)throw new Error('Use one quantity=price pair per line.');tiers.push({minQty:Number(m[1]),unitPriceTzs:Number(m[2])});}
          tiers.sort((a,b)=>a.minQty-b.minQty);
          tiers.forEach((t,i)=>t.maxQty=tiers[i+1]?tiers[i+1].minQty-1:null);
          await api('/api/b2b/products/'+encodeURIComponent(b.get('postId'))+'/wholesale',{method:'PUT',body:JSON.stringify({minimumOrderQty:Number(b.get('minimumOrderQty')),quantityIncrement:Number(b.get('quantityIncrement')),tiers})});
          feedback($('#soko-tier-msg',panel),'Wholesale quantity rules and prices saved.');
        }catch(err){feedback($('#soko-tier-msg',panel),err.message,true);}
      });
      $('#soko-b2b-refresh',panel)?.addEventListener('click',()=>renderB2B(panel));
      $('#soko-b2b-rfqs',panel)?.addEventListener('click',e=>{
        const button=e.target.closest('[data-rfq-respond]');if(!button)return;
        const rfq=state.rfqs.find(x=>x.id===button.dataset.rfqRespond);if(!rfq)return;
        const area=$('#soko-quote-compose',panel);
        area.innerHTML='<form id="soko-quote-form" class="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/50 p-4 space-y-3" data-rfq="'+esc(rfq.id)+'"><div><h4 class="font-extrabold text-sm text-[#092b50]">Quote for '+esc(rfq.product_name)+'</h4><p class="text-xs text-slate-600">'+Number(rfq.quantity)+' '+esc(rfq.unit)+' requested • '+esc(rfq.destination_region||'Tanzania')+'</p></div><label class="block text-xs font-bold">Your product<select class="rfq-field mt-1" name="postId" required>'+productOptions()+'</select></label>'+field('Unit price (TZS)','unitPriceTzs','e.g. 45000','number',true)+field('Minimum order quantity','minimumOrderQty','1','number',true)+field('Delivery days','deliveryDays','7','number',true)+field('Delivery fee (TZS)','deliveryFeeTzs','0','number')+field('Quote valid until','validUntil','','date')+'<label class="block text-xs font-bold">Offer notes<textarea name="notes" rows="2" class="rfq-field mt-1" maxlength="1500"></textarea></label><div class="flex gap-2"><button class="rounded-lg bg-[#0b7a43] text-white px-4 py-2 text-xs font-extrabold">Submit quotation</button><button type="button" class="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold" data-quote-cancel>Cancel</button></div><p id="soko-quote-msg" class="text-xs" role="status"></p></form>';
        const qf=$('#soko-quote-form',panel);
        qf.addEventListener('submit',async ev=>{
          ev.preventDefault();const values=new FormData(qf);
          const validUntil=values.get('validUntil')?new Date(values.get('validUntil')+'T23:59:00').toISOString():null;
          try{
            await api('/api/b2b/rfqs/'+encodeURIComponent(rfq.id)+'/quotes',{method:'POST',body:JSON.stringify({postId:values.get('postId'),unitPriceTzs:Number(values.get('unitPriceTzs')),minimumOrderQty:Number(values.get('minimumOrderQty')),deliveryDays:Number(values.get('deliveryDays')),deliveryFeeTzs:Number(values.get('deliveryFeeTzs')||0),validUntil,notes:values.get('notes')})});
            feedback($('#soko-quote-msg',panel),'Quotation submitted.');button.disabled=true;button.textContent='Quote sent';
          }catch(err){feedback($('#soko-quote-msg',panel),err.message,true);}
        });
        $('[data-quote-cancel]',qf).addEventListener('click',()=>area.innerHTML='');
        area.scrollIntoView({behavior:'smooth',block:'center'});
      });
    }).catch(err=>setPanel(panel,panelShell('B2B Commerce','Manage variants, wholesale pricing and quotation requests.',messageBox(err.message))));
  }

  function renderStorefront(panel){
    setPanel(panel,panelShell('Storefront & Verification','Shape your public shop, highlight products and submit your business details for SOKO seller verification.',messageBox('Loading storefront settings…')));
    Promise.all([api('/api/b2b/storefront'),api('/api/b2b/verification'),api('/api/b2b/my-products')]).then(([store,verification,products])=>{
      state.storefront=store.storefront;state.profile=store.businessProfile;state.products=products.products||[];
      const settings=store.storefront||{},profile=store.businessProfile||{},events=verification.events||[];
      setPanel(panel,panelShell('Storefront & Verification','Shape your public shop, highlight products and submit your business details for SOKO seller verification.',
        '<div class="grid grid-cols-1 xl:grid-cols-2 gap-4">'+
        '<section class="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"><div><h3 class="font-extrabold text-[#092b50]">Public storefront</h3><p class="text-xs text-slate-500 mt-1">Create a recognisable business page with featured marketplace products.</p></div>'+
        '<form id="soko-storefront-form" class="space-y-3">'+field('Store tagline','tagline','Quality products. Better value.')+'<label class="block text-xs font-bold">About your business<textarea class="rfq-field mt-1" name="about" rows="4" maxlength="2000">'+esc(settings.about||profile.description||'')+'</textarea></label>'+field('Cover image HTTPS URL','coverImageUrl','https://...')+'<label class="block text-xs font-bold">Brand accent<select class="rfq-field mt-1" name="accentTheme"><option value="navy">Navy professional</option><option value="green">Trusted green</option><option value="blue">Corporate blue</option><option value="charcoal">Charcoal premium</option></select></label><label class="block text-xs font-bold">Featured products<select class="rfq-field mt-1" name="featuredPostIds" multiple size="5">'+state.products.map(p=>'<option value="'+esc(p.id)+'" '+((settings.featured_post_ids||[]).includes(p.id)?'selected':'')+'>'+esc(p.product_title)+'</option>').join('')+'</select></label><label class="flex gap-2 text-xs"><input type="checkbox" name="isPublished" '+(settings.is_published===false?'':'checked')+'/> Publish storefront</label><button class="rounded-lg bg-[#0b7a43] px-4 py-2.5 text-xs font-extrabold text-white">Save storefront</button><p id="soko-storefront-msg" class="text-xs" role="status"></p></form></section>'+
        '<section class="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"><div><h3 class="font-extrabold text-[#092b50]">Seller verification</h3><p class="text-xs text-slate-500 mt-1">Submit company registration details for manual SOKO review.</p></div><div class="rounded-xl border border-slate-200 bg-slate-50 p-3"><span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Current status</span><p class="text-lg font-extrabold mt-1 text-[#092b50]">'+esc(profile.verification_status||'Not submitted')+'</p><p class="text-xs text-slate-500 mt-1">'+esc(profile.verification_rejection_reason||'Verification improves buyer confidence when details are reviewed.')+'</p></div>'+
        '<form id="soko-verify-form" class="space-y-3">'+field('Legal business name','businessName',profile.business_name||'Registered business name', 'text',true)+field('Business registration number','registrationNumber','BRELA registration number','text',true)+field('Contact phone','contactPhone',profile.contact_phone||'255...', 'tel',true)+field('Business address','address',profile.address||'Street / building', 'text',true)+'<div class="grid grid-cols-2 gap-3">'+field('Region','region',profile.region||'Region','text',true)+field('District','district',profile.district||'District')+'</div><button class="rounded-lg bg-[#0b3158] px-4 py-2.5 text-xs font-extrabold text-white">Submit for verification</button><p id="soko-verify-msg" class="text-xs" role="status"></p></form><div><h4 class="text-xs font-extrabold text-slate-700">Verification history</h4><div class="mt-2 space-y-2">'+(events.length?events.map(x=>'<div class="border-l-2 border-emerald-500 pl-3 text-[11px]"><b>'+esc(x.status)+'</b><span class="block text-slate-500">'+esc(x.note)+' • '+esc(new Date(x.created_at).toLocaleString())+'</span></div>').join(''):messageBox('No verification events yet.'))+'</div></div></section></div>'));
      $('#soko-storefront-form',panel).elements.accentTheme.value=settings.accent_theme||'navy';
      $('#soko-storefront-form',panel).elements.coverImageUrl.value=settings.cover_image_url||'';
      $('#soko-storefront-form',panel).addEventListener('submit',async e=>{
        e.preventDefault();const form=e.currentTarget,values=new FormData(form);
        try{
          const featured=[...form.elements.featuredPostIds.selectedOptions].map(x=>x.value);
          await api('/api/b2b/storefront',{method:'PUT',body:JSON.stringify({tagline:values.get('tagline'),about:values.get('about'),coverImageUrl:values.get('coverImageUrl'),accentTheme:values.get('accentTheme'),featuredPostIds:featured,isPublished:values.has('isPublished')})});
          feedback($('#soko-storefront-msg',panel),'Storefront settings saved.');
        }catch(err){feedback($('#soko-storefront-msg',panel),err.message,true);}
      });
      $('#soko-verify-form',panel).addEventListener('submit',async e=>{
        e.preventDefault();const values=new FormData(e.currentTarget);
        try{
          await api('/api/b2b/verification/submit',{method:'POST',body:JSON.stringify(Object.fromEntries(values.entries()))});
          feedback($('#soko-verify-msg',panel),'Your business details were submitted for review.');
        }catch(err){feedback($('#soko-verify-msg',panel),err.message,true);}
      });
    }).catch(err=>setPanel(panel,panelShell('Storefront & Verification','Manage your public shop and seller status.',messageBox(err.message))));
  }

  function renderStaffAccess(panel){
    setPanel(panel,panelShell('Staff access','Create individual staff credentials and grant only the Trader Studio sections required for their role.',messageBox('Loading staff and employee records…')));
    Promise.all([api('/api/b2b/staff'),api('/api/studio/records?type=employee&limit=250')]).then(([staff,employees])=>{
      state.staff=staff.staff||[];state.employees=employees.records||[];
      setPanel(panel,panelShell('Staff access','Create individual staff credentials and grant only the Trader Studio sections required for their role.',
        '<div class="grid grid-cols-1 xl:grid-cols-2 gap-4"><section class="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"><h3 class="font-extrabold text-[#092b50]">Activate an employee login</h3><p class="text-xs text-slate-500">An employee record must exist before access is activated.</p><form id="soko-staff-form" class="space-y-3"><label class="block text-xs font-bold">Employee<select name="employeeId" class="rfq-field mt-1" required>'+state.employees.map(e=>'<option value="'+esc(e.id)+'">'+esc(e.data.name)+' • '+esc(e.data.role||'viewer')+'</option>').join('')+'</select></label>'+field('Login email','email','staff@business.co.tz','email',true)+field('Temporary password','password','At least 10 characters','password',true)+'<label class="block text-xs font-bold">Role<select name="role" class="rfq-field mt-1"><option value="manager">Manager</option><option value="sales">Sales</option><option value="inventory">Inventory</option><option value="finance">Finance</option><option value="delivery">Delivery</option><option value="marketing">Marketing</option><option value="viewer">Viewer</option></select></label><div><p class="text-xs font-extrabold text-slate-700 mb-2">Allowed sections</p><div class="grid grid-cols-2 gap-2">'+permissions.map(p=>'<label class="flex items-center gap-2 text-[11px] text-slate-700"><input type="checkbox" name="permissions" value="'+p+'" '+(['dashboard','products','orders'].includes(p)?'checked':'')+'/>'+esc(permissionLabels[p])+'</label>').join('')+'</div></div><button class="rounded-lg bg-[#0b3158] px-4 py-2.5 text-xs font-extrabold text-white">Save staff access</button><p id="soko-staff-msg" class="text-xs" role="status"></p></form></section><section class="rounded-2xl border border-slate-200 bg-white p-5"><h3 class="font-extrabold text-[#092b50]">Active employee accounts</h3><div class="mt-3 divide-y divide-slate-100">'+(state.staff.length?state.staff.map(x=>'<div class="py-3 flex items-center justify-between gap-3"><div><b class="text-xs">'+esc(x.name||x.email)+'</b><span class="block text-[11px] text-slate-500">'+esc(x.email)+' • '+esc(x.role)+'</span><span class="block text-[10px] text-slate-500">'+esc((x.permissions||[]).map(p=>permissionLabels[p]||p).join(', '))+'</span></div><span class="rounded-full bg-emerald-50 text-emerald-800 px-2 py-1 text-[9px] font-extrabold">'+(x.active?'ACTIVE':'INACTIVE')+'</span></div>').join(''):messageBox('No staff logins activated yet.'))+'</div><div class="rounded-xl bg-blue-50 p-3 text-xs text-blue-950 mt-4">Staff sign in uses the business handle, assigned email and their own password. Access is limited by the permissions selected above.</div></section></div>'));
      $('#soko-staff-form',panel).addEventListener('submit',async e=>{
        e.preventDefault();const form=e.currentTarget,values=new FormData(form);
        const allowed=[...form.querySelectorAll('[name="permissions"]:checked')].map(x=>x.value);
        try{
          await api('/api/b2b/staff/'+encodeURIComponent(values.get('employeeId'))+'/access',{method:'PUT',body:JSON.stringify({email:values.get('email'),password:values.get('password'),role:values.get('role'),permissions:allowed})});
          feedback($('#soko-staff-msg',panel),'Employee sign-in activated. Share the business handle and credentials securely.');
          renderStaffAccess(panel);
        }catch(err){feedback($('#soko-staff-msg',panel),err.message,true);}
      });
    }).catch(err=>setPanel(panel,panelShell('Staff access','Control who can access Trader Studio.',messageBox(err.message))));
  }

  function renderStaffStudio(container,session){
    const staff=session.staff||{},trader=session.trader||{};
    const tabs=(staff.permissions||[]).filter(p=>p!=='dashboard');
    container.innerHTML='<div class="rounded-3xl overflow-hidden border border-slate-200 bg-white shadow-xl"><div class="bg-[#092b50] text-white p-5 flex flex-wrap items-center justify-between gap-3"><div><span class="text-[10px] tracking-widest text-blue-200 font-extrabold">SOKO STAFF WORKSPACE</span><h2 class="text-xl font-extrabold mt-1">'+esc(trader.name||'SOKO Business')+'</h2><p class="text-xs text-blue-100">'+esc(staff.name)+' • '+esc(staff.role)+'</p></div><button type="button" id="soko-staff-logout" class="rounded-lg border border-white/30 px-3 py-2 text-xs font-bold">Sign out</button></div><div class="p-5 space-y-4"><p class="text-sm text-slate-600">Your access is limited to the sections granted by the business owner.</p><div class="flex flex-wrap gap-2">'+tabs.map(p=>'<button class="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-[#092b50]" data-staff-view="'+esc(p)+'">'+esc(permissionLabels[p]||p)+'</button>').join('')+'</div><div id="soko-staff-content" class="rounded-xl border border-slate-200 p-4 text-sm text-slate-600">Choose an authorised section to view its records.</div></div></div>';
    $('#soko-staff-logout',container).addEventListener('click',async()=>{
      await api('/api/b2b/staff/logout',{method:'POST',body:'{}'}).catch(()=>{});
      window.SOKO_B2B_STAFF=null;window.location.reload();
    });
    container.querySelectorAll('[data-staff-view]').forEach(button=>button.addEventListener('click',async()=>{
      const target=$('#soko-staff-content',container),perm=button.dataset.staffView;
      target.textContent='Loading…';
      const type=({products:'product',customers:'customer',suppliers:'supplier',sales:'sale',invoices:'invoice',finance:'expense',inventory:'product',team:'employee'})[perm];
      if(!type){target.textContent='This section is available in the full Trader Studio workspace for your assigned role.';return;}
      try{
        const result=await api('/api/studio/records?type='+type+'&limit=100');
        const rows=result.records||[];
        target.innerHTML='<h3 class="font-extrabold text-[#092b50] mb-3">'+esc(permissionLabels[perm]||perm)+'</h3>'+(rows.length?'<div class="overflow-x-auto"><table class="min-w-full text-xs"><thead><tr class="text-left text-slate-500"><th class="p-2">Record</th><th class="p-2">Details</th></tr></thead><tbody>'+rows.map(r=>'<tr class="border-t border-slate-100"><td class="p-2 font-bold">'+esc(r.data.name||r.data.saleNo||r.data.invoiceNo||r.id)+'</td><td class="p-2">'+esc(r.data.status||r.data.description||r.data.phone||'—')+'</td></tr>').join('')+'</tbody></table></div>':messageBox('No records found.'));
      }catch(err){target.textContent=err.message;}
    }));
  }

  async function renderRfqMarket(){
    const list=$('#soko-rfq-list'),mine=$('#soko-rfq-my-quotes');
    if(!list)return;
    list.innerHTML=messageBox('Loading open requests…');
    try{
      const result=await api('/api/b2b/rfqs');
      state.rfqs=result.rfqs||[];
      list.innerHTML=state.rfqs.length?state.rfqs.map(r=>'<article class="rfq-card space-y-2"><div class="flex justify-between gap-2"><strong class="text-sm text-[#092b50]">'+esc(r.product_name)+'</strong><span class="rfq-pill">'+Number(r.quote_count||0)+' offers</span></div><p class="text-xs text-slate-600">'+esc(r.specifications)+'</p><div class="grid grid-cols-2 gap-2 text-[11px] text-slate-600"><span><b>Quantity:</b> '+Number(r.quantity)+' '+esc(r.unit)+'</span><span><b>Buyer:</b> '+esc(r.buyer_name)+'</span><span><b>Destination:</b> '+esc([r.destination_district,r.destination_region].filter(Boolean).join(', ')||'Tanzania')+'</span><span><b>Target price:</b> '+(r.target_price_tzs?money(r.target_price_tzs):'Not specified')+'</span></div><span class="rfq-muted">Expires '+esc(new Date(r.expires_at).toLocaleDateString())+'</span></article>').join(''):'<div class="rfq-card rfq-muted">No open requests at the moment. You can post the first one.</div>';
      if(mine){
        try{
          const account=await api('/api/b2b/my-rfqs');
          const quotes=account.quotes||[];
          const requests=account.rfqs||[];
          const requestHtml=requests.length?'<div class="mb-3 space-y-2">'+requests.map(r=>'<div class="rounded-lg bg-slate-50 p-3 text-xs"><b>'+esc(r.product_name)+'</b><span class="ml-2 text-slate-500">'+Number(r.quote_count||0)+' offers • '+esc(r.status)+'</span></div>').join('')+'</div>':'';
          const quoteHtml=quotes.length?quotes.map(q=>{
            const canAct=q.status==='pending'&&q.rfq_status==='open'&&new Date(q.valid_until)>new Date();
            return '<article class="rounded-xl border border-slate-200 p-3 space-y-2"><div class="flex justify-between gap-2"><b class="text-xs text-[#092b50]">'+esc(q.product_name)+' — '+esc(q.seller_name)+'</b><span class="rfq-pill">'+esc(q.status)+'</span></div><p class="text-[11px] text-slate-600">Offer: '+money(q.unit_price_tzs)+' per unit • '+Number(q.delivery_days)+' delivery days • delivery '+money(q.delivery_fee_tzs)+'</p><p class="text-[10px] text-slate-500">Valid until '+esc(new Date(q.valid_until).toLocaleString())+'</p>'+(canAct?'<div class="flex gap-2"><button class="rfq-btn primary" data-accept-quote="'+esc(q.id)+'">Accept quote</button><button class="rfq-btn" data-decline-quote="'+esc(q.id)+'">Decline</button></div>':'')+'</article>';
          }).join(''):'<p class="rfq-muted">No supplier quotations have arrived yet.</p>';
          mine.innerHTML=requestHtml+'<div class="space-y-2">'+quoteHtml+'</div>';
          mine.onclick=async e=>{
            const accept=e.target.closest('[data-accept-quote]'),decline=e.target.closest('[data-decline-quote]');
            if(!accept&&!decline)return;
            const button=accept||decline,quoteId=button.dataset.acceptQuote||button.dataset.declineQuote;
            button.disabled=true;
            try{
              if(accept){
                const order=await api('/api/b2b/quotes/'+encodeURIComponent(quoteId)+'/accept',{method:'POST',body:'{}'});
                button.textContent='Order created';
                feedback(mine,'Quote accepted. Order '+(order.order?.id||'')+' has been created.');
              }else{
                await api('/api/b2b/quotes/'+encodeURIComponent(quoteId)+'/decline',{method:'POST',body:'{}'});
                button.textContent='Declined';
              }
              renderRfqMarket();
            }catch(err){feedback(mine,err.message,true);button.disabled=false;}
          };
        }catch(error){
          mine.innerHTML='<p class="rfq-muted">Sign in to view quotes sent to your requests and accept an offer.</p>';
        }
      }
    }catch(err){list.innerHTML=messageBox(err.message);}
  }

  async function renderPublicStore(handle){
    const host=$('#soko-public-store');
    if(!host)return;
    if(!handle){host.innerHTML=messageBox('Store handle not specified.');return;}
    host.innerHTML=messageBox('Loading seller storefront…');
    try{
      const result=await api('/api/storefront/'+encodeURIComponent(handle));
      const store=result.store||{},products=result.products||[];
      const theme=store.accent_theme==='green'?'#0b6b3c':store.accent_theme==='blue'?'#164b78':store.accent_theme==='charcoal'?'#263341':'#092b50';
      const productCards=products.map(p=>{
        const img=p.image_url?'<img src="'+esc(p.image_url)+'" alt="'+esc(p.product_title)+'" loading="lazy" class="h-36 w-full object-cover rounded-lg">':'<div class="h-36 rounded-lg bg-slate-100 grid place-items-center text-3xl">▣</div>';
        return '<article class="rounded-xl border border-slate-200 bg-white p-3 space-y-2">'+img+'<h3 class="text-sm font-extrabold text-[#092b50]">'+esc(p.product_title)+'</h3><p class="text-xs font-bold text-emerald-800">'+money(p.price_tzs)+' / '+esc(p.unit||'unit')+'</p><button type="button" class="rfq-btn primary w-full" data-store-order="'+esc(p.id)+'">Enquire / order</button></article>';
      }).join('');
      host.innerHTML='<div class="rounded-3xl overflow-hidden bg-white border border-slate-200 shadow-sm"><div class="p-6 sm:p-9 text-white relative" style="background:'+theme+'">'+(store.cover_image_url?'<img src="'+esc(store.cover_image_url)+'" alt="" class="absolute inset-0 w-full h-full object-cover opacity-25">':'')+'<div class="relative z-10"><span class="text-[10px] font-extrabold tracking-widest">SOKO VERIFIED BUSINESS PROFILE</span><h1 class="text-3xl font-extrabold mt-2">'+esc(store.business_name||store.name)+'</h1><p class="mt-2 text-sm text-white/85">'+esc(store.tagline||store.industry||'Tanzanian business')+'</p><p class="mt-3 text-xs text-white/80">'+esc([store.district,store.region,store.city,store.country].filter(Boolean).join(', '))+'</p></div></div><div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-6 p-5 sm:p-7"><div><h2 class="text-xl font-extrabold text-[#092b50] mb-4">Products & services</h2><div class="grid grid-cols-2 sm:grid-cols-3 gap-3">'+(productCards||messageBox('No active products are listed in this storefront yet.'))+'</div></div><aside class="rounded-2xl bg-slate-50 border border-slate-200 p-4 h-fit space-y-3"><h3 class="font-extrabold text-[#092b50]">About this business</h3><p class="text-xs text-slate-600">'+esc(store.about||store.description||'Contact this seller for more information.')+'</p><div class="text-xs text-slate-600 space-y-1"><p><b>Phone:</b> '+esc(store.contact_phone||store.phone||'Not provided')+'</p><p><b>WhatsApp:</b> '+esc(store.whatsapp_number||'Not provided')+'</p><p><b>Address:</b> '+esc(store.address||'Not provided')+'</p><p><b>Seller status:</b> '+(Number(store.verified)===1||store.verified===true?'Verified':'Not verified')+'</p><p><b>Business type:</b> '+esc(store.organization_type||'Business')+'</p></div><button type="button" onclick="navigateTo(\'shop\')" class="rfq-btn w-full">Back to marketplace</button></aside></div></div>';
      host.querySelectorAll('[data-store-order]').forEach(button=>button.addEventListener('click',()=>{
        const p=products.find(x=>x.id===button.dataset.storeOrder);if(!p)return;
        const mapped={id:p.id,businessId:store.id,productTitle:p.product_title,category:p.category,priceTzs:Number(p.price_tzs),caption:p.caption,unit:p.unit,mediaType:p.media_type,imageUrl:p.image_url,videoUrl:p.video_url,minimumOrderQty:p.minimum_order_qty,quantityIncrement:p.quantity_increment,business:{id:store.id,name:store.business_name||store.name,handle:store.handle,phone:store.contact_phone||store.phone,country:store.country,industry:store.industry}};
        const index=window.state?.posts?.findIndex(x=>x.id===mapped.id);
        if(window.state&&Array.isArray(window.state.posts)){if(index>=0)window.state.posts[index]=mapped;else window.state.posts.unshift(mapped);}
        if(typeof window.openOrderModal==='function')window.openOrderModal(mapped.id);
      }));
    }catch(error){host.innerHTML=messageBox(error.message);}
  }
  function openPublicStoreView(handle){
    window.__SOKO_PUBLIC_STORE_HANDLE=String(handle||'');
    if(typeof window.navigateTo==='function')window.navigateTo('storefront-public');
    renderPublicStore(window.__SOKO_PUBLIC_STORE_HANDLE);
  }
  function wirePublicRfq(){
    const form=$('#soko-rfq-create');
    if(!form||form.dataset.ready)return;
    form.dataset.ready='yes';
    form.addEventListener('submit',async e=>{
      e.preventDefault();const values=new FormData(form),feedbackNode=$('#soko-rfq-feedback');
      const body={productName:values.get('productName'),category:values.get('category'),specifications:values.get('specifications'),quantity:Number(values.get('quantity')),unit:values.get('unit'),destinationRegion:values.get('destinationRegion'),destinationDistrict:values.get('destinationDistrict'),targetPriceTzs:values.get('targetPriceTzs')||null};
      try{
        await api('/api/b2b/rfqs',{method:'POST',body:JSON.stringify(body)});
        feedback(feedbackNode,'Request published. Suppliers can now submit quotations.');
        form.reset();renderRfqMarket();
      }catch(err){
        feedback(feedbackNode,err.message+(err.message.toLowerCase().includes('ingia')||err.message.toLowerCase().includes('account')?' Open Trader Studio and sign in or register as a customer first.':''),true);
      }
    });
    $('#soko-rfq-refresh')?.addEventListener('click',renderRfqMarket);
  }
  function openStaffLogin(){
    let modal=$('#soko-staff-login-modal');
    if(!modal){
      modal=document.createElement('div');modal.id='soko-staff-login-modal';modal.className='fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-sm p-4 grid place-items-center';
      modal.innerHTML='<div class="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"><div class="flex justify-between items-center"><div><h2 class="text-lg font-extrabold text-[#092b50]">Staff sign in</h2><p class="text-xs text-slate-500 mt-1">Use the credentials assigned by your business owner.</p></div><button type="button" data-close class="text-xl text-slate-500" aria-label="Close">×</button></div><form id="soko-staff-login-form" class="space-y-3">'+field('Business handle','businessHandle','your-business-handle','text',true)+field('Email','email','staff@business.co.tz','email',true)+field('Password','password','Your staff password','password',true)+'<button class="w-full rounded-xl bg-[#0b3158] px-4 py-3 text-sm font-extrabold text-white">Sign in to Trader Studio</button><p id="soko-staff-login-msg" class="text-xs" role="status"></p></form></div>';
      modal.addEventListener('click',e=>{if(e.target===modal||e.target.closest('[data-close]'))modal.remove();});
      document.body.appendChild(modal);
      $('#soko-staff-login-form',modal).addEventListener('submit',async e=>{
        e.preventDefault();const values=new FormData(e.currentTarget);
        try{
          const result=await api('/api/b2b/staff/login',{method:'POST',body:JSON.stringify(Object.fromEntries(values.entries()))});
          window.SOKO_B2B_STAFF=result;
          modal.remove();
          if(typeof window.navigateTo==='function')window.navigateTo('traders');
          const container=$('#traders-portal-container');
          if(container)renderStaffStudio(container,result);
        }catch(err){feedback($('#soko-staff-login-msg',modal),err.message,true);}
      });
    }
    modal.classList.remove('hidden');
  }

  window.openPublicStoreView=openPublicStoreView;
  window.SOKO_B2B={
    renderStudioPanel:function(id,panel){
      if(id==='b2b')return renderB2B(panel);
      if(id==='storefront')return renderStorefront(panel);
      if(id==='staff-access')return renderStaffAccess(panel);
    },
    renderStaffStudio,
    renderRfqMarket,
    renderPublicStore,
    openPublicStoreView,
    openStaffLogin
  };
  document.addEventListener('DOMContentLoaded',function(){
    wirePublicRfq();renderRfqMarket();
    const link=document.createElement('button');link.type='button';link.className='ml-auto rounded-full border border-slate-300 bg-white px-3 py-2 text-[11px] font-extrabold text-[#092b50]';link.textContent='Staff sign in';link.addEventListener('click',openStaffLogin);
    const tradersView=$('#view-traders');
    const portal=$('#traders-portal-container');
    if(tradersView&&portal){const wrap=document.createElement('div');wrap.className='max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 flex justify-end';wrap.appendChild(link);tradersView.insertBefore(wrap,portal.parentElement);}
    if(window.location.hash==='#staff-login')openStaffLogin();
    api('/api/b2b/staff/session').then(result=>{
      if(!result.staff)return;
      window.SOKO_B2B_STAFF=result;
      if(window.location.hash==='#trader-studio'&&typeof window.navigateTo==='function')window.navigateTo('traders');
      if(portal)renderStaffStudio(portal,result);
    }).catch(()=>{});
    if(window.SOKO_B2B_STAFF&&portal)renderStaffStudio(portal,window.SOKO_B2B_STAFF);
  });
  window.addEventListener('hashchange',()=>{if(window.location.hash==='#staff-login')openStaffLogin();});
})();
