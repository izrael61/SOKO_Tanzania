'use strict';
const SORTS={new:(a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt),hot:(a,b)=>(b.likes*5+b.impressions)-(a.likes*5+a.impressions),cheap:(a,b)=>a.priceTzs-b.priceTzs,dear:(a,b)=>b.priceTzs-a.priceTzs};
const sorted=(l,s)=>[...l].sort(SORTS[s]);
const pressed=(sel,key,val)=>$$(sel).forEach(b=>b.setAttribute('aria-pressed',b.dataset[key]===val));
function storesOf(posts){const m=new Map();for(const p of posts){const s=m.get(p.businessId)||{...p.business,items:[]};s.items.push(p);m.set(p.businessId,s)}return [...m.values()]}
const storeCard=s=>'<a class="cat store-card" href="/duka?id='+encodeURIComponent(s.id)+'">'+(s.logoUrl?'<img src="'+esc(s.logoUrl)+'" alt="">':'<span class="store-placeholder">'+esc(String(s.name||'D').trim().charAt(0).toUpperCase())+'</span>')+esc(s.name)+'<div class="sub">'+esc(s.city||'Tanzania')+' · bidhaa '+s.items.length+'</div></a>';
const loadFail=el=>{el.innerHTML=emptyState('Bidhaa hazikupakia','Angalia mtandao wako kisha jaribu tena.','search','<button type="button" class="btn green" onclick="location.reload()">Jaribu tena</button>')};
const fileData=f=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(new Error('Faili halikusomeka.'));r.readAsDataURL(f)});

function carousel(){const root=$('.carousel'),slides=$$('.slide',root),dots=$('.dots',root);let at=0,timer,paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  dots.innerHTML=slides.map((_,i)=>'<button type="button" aria-label="Tangazo '+(i+1)+'"></button>').join('')+'<button type="button" class="pause"></button>';
  const btns=$$('button:not(.pause)',dots),pause=$('.pause',dots);
  const show=i=>{at=(i+slides.length)%slides.length;slides.forEach((s,n)=>s.classList.toggle('on',n===at));btns.forEach((b,n)=>b.setAttribute('aria-current',n===at))};
  const run=()=>{clearInterval(timer);pause.textContent=paused?'Cheza':'Simamisha';if(!paused)timer=setInterval(()=>show(at+1),5500)};
  btns.forEach((b,i)=>b.onclick=()=>{show(i);run()});pause.onclick=()=>{paused=!paused;run()};
  let x;root.addEventListener('touchstart',e=>x=e.touches[0].clientX,{passive:true});root.addEventListener('touchend',e=>{const d=e.changedTouches[0].clientX-x;if(Math.abs(d)>50){show(at+(d<0?1:-1));run()}},{passive:true});
  show(0);run()}

const PAGES={
async home(){
  const paths={buy:[['01','Tafuta','Tafuta bidhaa kwa jina, duka au aina ya bidhaa.','/bidhaa','Tafuta bidhaa'],['02','Linganisha','Angalia bei na taarifa za bidhaa.','/bidhaa','Vinjari bidhaa'],['03','Wasiliana','Uliza muuzaji maswali kabla ya kuagiza.','/maduka','Angalia maduka'],['04','Fuatilia','Tazama oda zako kupitia akaunti.','/akaunti','Akaunti yangu']],sell:[['01','Fungua akaunti','Sajili akaunti ya biashara yako.','/akaunti?fungua=1','Fungua akaunti'],['02','Chagua kifurushi','Lipa tangazo kwa njia salama ya Snippe.','/tangaza','Vifurushi'],['03','Chapisha bidhaa','Pakia picha halisi, bei na maelezo.','/tangaza#weka','Weka tangazo'],['04','Simamia biashara','Tumia zana za biashara ndani ya Trader Studio.','/akaunti?tab=studio','Fungua akaunti'] ]};
  const showPath=k=>{pressed('[data-path]','path',k);$('#paths').innerHTML=paths[k].map(p=>'<div class="path"><span class="path-number">'+p[0]+'</span><h3>'+p[1]+'</h3><p>'+p[2]+'</p><a href="'+p[3]+'">'+p[4]+' →</a></div>').join('')};
  $$('[data-path]').forEach(b=>b.onclick=()=>showPath(b.dataset.path));showPath('buy');
  let posts;try{posts=await getPosts()}catch{return loadFail($('#home-grid'))}
  const show=s=>{pressed('[data-sort]','sort',s);$('#home-grid').innerHTML=grid(sorted(posts,s).slice(0,10))};$$('[data-sort]').forEach(b=>b.onclick=()=>show(b.dataset.sort));show('new');
  const ads=posts.filter(p=>p.sponsored);if(ads.length){$('#sponsored').hidden=false;$('#sponsored-grid').innerHTML=sorted(ads,'hot').slice(0,5).map(card).join('');
    const words=ads.slice(0,8).map(p=>'<a href="/p?id='+encodeURIComponent(p.id)+'">'+esc(p.productTitle)+', '+money(p.priceTzs)+'</a>').join('');$('.hero').insertAdjacentHTML('afterend','<div class="marquee"><div>'+words+'</div><div aria-hidden="true">'+words+'</div></div>')}
  const seen=store.get('recent',[]).map(id=>posts.find(p=>p.id===id)).filter(Boolean);if(seen.length){$('#recent').hidden=false;$('#recent-grid').innerHTML=seen.slice(0,5).map(card).join('')}},

async bidhaa(){const f=$('#filters').elements;f.kundi.innerHTML=options(CATS,'Makundi yote');f.mkoa.innerHTML=options(REGIONS,'Mikoa yote');f.q.value=qs('q');f.kundi.value=qs('kundi');
  let posts;try{posts=await getPosts()}catch{return loadFail($('#grid'))}
  $('#shop-categories').innerHTML='<button type="button" data-shop-category="" aria-pressed="'+(!f.kundi.value)+'">Makundi yote</button>'+CATS.map(item=>'<button type="button" data-shop-category="'+esc(item[0])+'" aria-pressed="'+(f.kundi.value===item[0])+'">'+esc(item[1])+'</button>').join('');
  let limit=12;const picked=new Set();
  const draw=()=>{const q=f.q.value.trim().toLowerCase(),list=sorted(posts.filter(p=>(!q||[p.productTitle,p.caption,cat(p.category)[1],p.business?.name,p.business?.city].join(' ').toLowerCase().includes(q))&&(!f.kundi.value||p.category===f.kundi.value)&&(!f.mkoa.value||p.business?.city===f.mkoa.value)&&(!f.min.value||p.priceTzs>=+f.min.value)&&(!f.max.value||p.priceTzs<=+f.max.value)&&(!f.aina.value||p.mediaType===f.aina.value)),$('#sort').value);
    $('#count').textContent='Bidhaa '+list.length;$('#grid').innerHTML=grid(list.slice(0,limit),'Hakuna bidhaa zinazolingana','Badilisha vichujio, au tuma ombi la bei kwa wauzaji.');$('#more').hidden=list.length<=limit;
    $('#shop-categories').querySelectorAll('[data-shop-category]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.shopCategory===f.kundi.value));
    $$('#grid .card').forEach((c,i)=>$('.info',c).insertAdjacentHTML('beforeend','<label class="cmp"><input type="checkbox" value="'+esc(list[i].id)+'"'+(picked.has(list[i].id)?' checked':'')+'> Linganisha</label>'))};
  $('#filters').addEventListener('input',()=>{limit=12;draw()});$('#filters').addEventListener('submit',e=>e.preventDefault());$('#filters').addEventListener('reset',()=>setTimeout(()=>{f.q.value=f.kundi.value='';draw()}));
  $('#shop-categories').addEventListener('click',event=>{const button=event.target.closest('[data-shop-category]');if(!button)return;f.kundi.value=button.dataset.shopCategory;limit=12;draw()});
  $('#sort').onchange=draw;$('#more').onclick=()=>{limit+=12;draw()};$('#view').onclick=e=>{const list=$('#grid').classList.toggle('list-view');e.target.textContent=list?'Gridi':'Orodha'};
  $('#grid').addEventListener('change',e=>{const c=e.target;if(c.checked){if(picked.size===3){c.checked=false;return toast('Linganisha hadi bidhaa tatu.')}picked.add(c.value)}else picked.delete(c.value);$('#cbar').hidden=!picked.size;$('#cbar span').textContent='Umechagua '+picked.size});
  $('#cbar button').onclick=()=>{const l=posts.filter(p=>picked.has(p.id));const row=(h,fn)=>'<tr><th scope="row">'+h+'</th>'+l.map(p=>'<td>'+fn(p)+'</td>').join('')+'</tr>';$('#cmp-body').innerHTML='<table>'+row('Bidhaa',p=>'<a href="/p?id='+encodeURIComponent(p.id)+'">'+esc(p.productTitle)+'</a>')+row('Bei',p=>money(p.priceTzs))+row('Kipimo',p=>esc(unit(p)))+row('Muuzaji',p=>esc(p.business?.name))+row('Mkoa',p=>esc(p.business?.city))+row('Maelezo',p=>esc(p.caption))+'</table>';$('#cmp').showModal()};
  $('#ftoggle').onclick=e=>{const open=$('#filters').classList.toggle('open');e.target.setAttribute('aria-expanded',open)};
  draw()},

async p(){const box=$('#product');let posts;try{posts=await getPosts()}catch{return loadFail(box)}
  const p=posts.find(x=>x.id===qs('id'));if(!p){box.innerHTML='<section class="block">'+emptyState('Bidhaa haipatikani','Huenda tangazo limeisha muda.','search','<a class="btn green" href="/bidhaa">Tazama bidhaa nyingine</a>')+'</section>';return}
  document.title=p.productTitle+' | SOKO Tanzania';store.set('recent',[p.id,...store.get('recent',[]).filter(i=>i!==p.id)].slice(0,10));
  const c=cat(p.category),phone=String(p.business?.phone||'').replace(/\D/g,''),link=location.origin+'/p?id='+encodeURIComponent(p.id),share=encodeURIComponent(p.productTitle+', '+money(p.priceTzs)+' kwenye SOKO Tanzania: '+link);
  const media=p.mediaType==='video'&&p.videoUrl?'<video controls preload="metadata" src="'+esc(p.videoUrl)+'"></video>':'<div class="shot" title="Bofya kukuza">'+(p.imageUrl?'<img src="'+esc(p.imageUrl)+'" alt="'+esc(p.productTitle)+'">':'<span class="photo-placeholder">Picha haijawekwa</span>')+'</div>';
  box.innerHTML='<p class="sub"><a href="/">Mwanzo</a> / <a href="/bidhaa?kundi='+encodeURIComponent(p.category)+'">'+esc(c[1])+'</a></p><div class="split two"><div class="gallery">'+media+'</div><div class="panel"><h1>'+esc(p.productTitle)+'</h1><p class="price" style="font-size:2rem">'+money(p.priceTzs)+' <small>/ '+esc(unit(p))+'</small></p><p style="white-space:pre-wrap">'+esc(p.caption)+'</p>'+(p.allowWholesale?'<p class="status">Bei za jumla · kuanzia '+Number(p.minimumOrderQty||1).toLocaleString('en-TZ')+' '+esc(unit(p))+'</p>':'')+'<p><a href="/duka?id='+encodeURIComponent(p.businessId)+'"><b>'+esc(p.business?.name)+'</b></a>, '+esc(p.business?.city||'Tanzania')+'</p><div class="row"><label>Idadi<input class="qty" type="number" min="1" max="10000" value="1"></label><button type="button" class="btn orange" id="addq">Weka kikapuni</button><button type="button" class="btn green" id="buy">Agiza sasa</button></div><div class="row" style="margin-top:12px">'+(phone?'<a class="btn line sm" href="tel:+'+phone+'">Piga simu</a>':'')+'<a class="btn line sm" target="_blank" rel="noopener" href="https://wa.me/?text='+share+'">Shiriki WhatsApp</a><a class="btn line sm" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(link)+'">Facebook</a><button type="button" class="btn line sm" id="copy">Nakili kiungo</button><button type="button" class="btn line sm" id="like">Penda ('+p.likes+')</button></div></div></div>'
    +'<section class="block split two"><form class="panel" id="uliza"><h2>Muulize muuzaji</h2><label>Ujumbe<textarea name="body" rows="3" required maxlength="5000">Habari, ninaulizia bidhaa: '+esc(p.productTitle)+'</textarea></label><button class="btn green">Tuma ujumbe</button><p class="msg" role="status"></p></form><div class="panel"><h2>Maoni</h2><div id="comments">Inapakia…</div><form id="comment"><label>Maoni yako<input name="text" required maxlength="2000"></label><button class="btn line">Tuma maoni</button><p class="msg" role="status"></p></form></div></section>'
    +'<section class="block"><div class="sechead"><h2>Bidhaa zinazofanana</h2></div><div class="grid">'+grid(posts.filter(x=>x.category===p.category&&x.id!==p.id).slice(0,5),'Hakuna nyingine kwa sasa','Tuma ombi la bei kwa wauzaji wa kundi hili.')+'</div></section>';
  $('.gallery .shot')?.addEventListener('click',e=>{const s=e.currentTarget;s.classList.toggle('zoom')});
  const q=()=>Math.max(1,Math.floor(+$('.qty').value)||1);$('#addq').onclick=()=>cart.add(p.id,q());$('#buy').onclick=()=>{cart.add(p.id,q());location.assign('/kikapu')};
  $('#copy').onclick=async()=>{try{await navigator.clipboard.writeText(link);toast('Kiungo kimenakiliwa.')}catch{toast(link)}};
  $('#like').onclick=async e=>{const b=e.currentTarget;if(!await needLogin())return;try{const d=await api('/api/posts/'+encodeURIComponent(p.id)+'/like',{});b.textContent=(d.liked?'Umependa (':'Penda (')+d.likes+')'}catch(x){toast(x.message)}};
  const comments=async()=>{try{const d=await api('/api/posts/'+encodeURIComponent(p.id)+'/comments');$('#comments').innerHTML=d.comments.length?d.comments.map(m=>'<div class="bubble"><b>'+esc(m.author)+'</b><br>'+esc(m.text)+'</div>').join(''):'<p class="sub">Bado hakuna maoni.</p>'}catch(x){$('#comments').textContent=x.message}};comments();
  onSubmit($('#comment'),async f=>{if(!await needLogin())return;await api('/api/posts/'+encodeURIComponent(p.id)+'/comments',{text:f.elements.text.value});f.reset();await comments()});
  onSubmit($('#uliza'),async f=>{if(!await needLogin())return;const v=await api('/api/conversations',{traderId:p.businessId,subject:'Ninaulizia bidhaa: '+p.productTitle});await api('/api/conversations/'+encodeURIComponent(v.conversation.id)+'/messages',{body:f.elements.body.value});toast('Ujumbe umetumwa.')});
  if(location.hash==='#uliza')$('#uliza').scrollIntoView()},

async maduka(){$('#store-region').innerHTML=options(REGIONS,'Mikoa yote');let list;try{list=storesOf(await getPosts())}catch{return loadFail($('#stores'))}
  const draw=()=>{const q=$('#store-q').value.toLowerCase(),r=$('#store-region').value,l=list.filter(s=>s.name.toLowerCase().includes(q)&&(!r||s.city===r));$('#stores').innerHTML=l.length?l.map(storeCard).join(''):emptyState('Hakuna maduka ya kuonyesha','Duka linaonekana hapa likiwa na tangazo linaloendelea.','store')};
  $('#store-q').oninput=$('#store-region').onchange=draw;draw()},

async duka(){const box=$('#shop');let posts;try{posts=await getPosts()}catch{return loadFail(box)}
  const s=storesOf(posts).find(x=>x.id===qs('id'));if(!s){box.innerHTML='<section class="block">'+emptyState('Duka halina matangazo kwa sasa','Tazama maduka mengine.','store','<a class="btn green" href="/maduka">Maduka yote</a>')+'</section>';return}
  const phone=String(s.phone||'').replace(/\D/g,'');document.title=s.name+' | SOKO Tanzania';
  box.innerHTML='<div class="page-head"><div><h1>'+esc(s.name)+'</h1><p>'+esc(s.city||'Tanzania')+' · '+esc(cat(s.industry)[1])+'</p><div class="row">'+(phone?'<a class="btn white sm" href="tel:+'+phone+'">Piga simu</a>':'')+'<a class="btn orange sm" target="_blank" rel="noopener" href="https://wa.me/?text='+encodeURIComponent('Tembelea duka la '+s.name+' kwenye SOKO: '+location.href)+'">Shiriki duka</a></div></div>'+(s.logoUrl?'<img class="business-logo" src="'+esc(s.logoUrl)+'" alt="Nembo ya '+esc(s.name)+'">':'<span class="store-placeholder large">'+esc(String(s.name||'D').trim().charAt(0).toUpperCase())+'</span>')+'</div><section class="block"><div class="grid">'+grid(s.items)+'</div></section>'},

async ombi(){
  const form=$('#rfq'),f=form.elements,box=$('#sellers'),me=await getSession();
  f.kundi.innerHTML=options(CATS,'Chagua kundi');f.region.innerHTML=options(REGIONS,'Chagua mkoa');
  const date=v=>v?new Date(v).toLocaleDateString('sw-TZ'):'—';
  const state=v=>({open:'Liko wazi',awarded:'Nukuu imekubaliwa',closed:'Limefungwa',cancelled:'Limeghairiwa',expired:'Muda umeisha',pending:'Linasubiri',accepted:'Limekubaliwa',declined:'Limekataliwa',withdrawn:'Limeondolewa'}[v]||v||'');
  const card=r=>'<article class="rfq-card"><div class="row"><h3>'+esc(r.product_name)+'</h3><span class="rfq-status">'+esc(state(r.status))+'</span></div>'
    +'<div class="rfq-meta"><span>'+esc(r.category)+'</span><span>'+Number(r.quantity).toLocaleString('en-TZ')+' '+esc(r.unit)+'</span><span>'+esc(r.destination_region)+(r.destination_district?', '+esc(r.destination_district):'')+'</span></div>'
    +(r.target_price_tzs?'<p>Bajeti: <b>'+money(r.target_price_tzs)+'</b></p>':'')+(r.specifications?'<p>'+esc(r.specifications)+'</p>':'')
    +'<div class="rfq-meta"><span>Nukuu: '+Number(r.quote_count||0)+'</span><span>Inaisha: '+date(r.expires_at)+'</span></div>'
    +'<div class="rfq-actions"><button type="button" class="btn line sm" data-rfq-open="'+esc(r.id)+'">Ona nukuu</button>'
    +(r.status==='open'&&r.buyer_id!==me?.id?'<button type="button" class="btn orange sm" data-rfq-quote="'+esc(r.id)+'">Tuma bei</button>':'')+'</div></article>';
  const browse=async()=>{
    pressed('[data-rfq-tab]','rfqTab','browse');box.innerHTML='<p class="sub">Inapakia maombi...</p>';
    try{const d=await api('/api/rfqs');box.innerHTML=d.requests.length?'<div class="rfq-list">'+d.requests.map(card).join('')+'</div>':emptyState('Hakuna ombi jipya','Rudi tena baadaye au chapisha ombi lako.','handshake')}
    catch(e){box.innerHTML='<p class="msg">'+esc(e.message)+'</p>'}
  };
  const mine=async()=>{
    if(!await needLogin())return;pressed('[data-rfq-tab]','rfqTab','mine');box.innerHTML='<p class="sub">Inapakia maombi yako...</p>';
    try{const d=await api('/api/rfqs?mine=1');box.innerHTML=d.requests.length?'<div class="rfq-list">'+d.requests.map(card).join('')+'</div>':emptyState('Bado hujachapisha ombi','Tuma ombi jipya kwa fomu iliyo upande wa kushoto.','handshake')}
    catch(e){box.innerHTML='<p class="msg">'+esc(e.message)+'</p>'}
  };
  const quotesMine=async()=>{
    if(!await needLogin())return;pressed('[data-rfq-tab]','rfqTab','quotes');box.innerHTML='<p class="sub">Inapakia nukuu zako...</p>';
    try{const d=await api('/api/my/rfq-quotes');box.innerHTML=d.quotes.length?'<div class="rfq-list">'+d.quotes.map(q=>'<article class="rfq-card"><h3>'+esc(q.product_name)+'</h3><p>'+Number(q.quantity).toLocaleString('en-TZ')+' '+esc(q.unit)+' · '+esc(q.destination_region)+'</p><p>Bidhaa: <b>'+esc(q.post_title)+'</b> · Bei: <b>'+money(q.unit_price_tzs)+'</b> / kipimo</p><p>Usafirishaji: '+money(q.delivery_fee_tzs)+' · Hali: '+esc(state(q.status))+' · Inaisha: '+date(q.valid_until)+'</p><button class="btn line sm" type="button" data-rfq-open="'+esc(q.rfq_id)+'">Ona ombi na nukuu</button></article>').join('')+'</div>':emptyState('Bado hujatuma nukuu','Chagua ombi jipya na tuma bei kwa bidhaa yako ya jumla.','handshake')}
    catch(e){box.innerHTML='<p class="msg">'+esc(e.message)+'</p>'}
  };
  const showQuotes=async id=>{
    if(!await needLogin())return;box.innerHTML='<p class="sub">Inapakia nukuu...</p>';
    try{
      const d=await api('/api/rfqs/'+encodeURIComponent(id)+'/quotes'),isBuyer=d.request.buyer_id===me?.id;
      box.innerHTML='<div class="row"><div><h3>'+esc(d.request.product_name)+'</h3><p class="sub">Linganisha bei na masharti ya wauzaji.</p></div><button type="button" class="btn line sm" data-rfq-back="mine">Rudi</button></div>'
      +(d.quotes.length?'<div class="rfq-list">'+d.quotes.map(q=>{
        const canAccept=isBuyer&&q.status==='pending'&&new Date(q.valid_until).getTime()>Date.now();
        return '<article class="rfq-card"><div class="row"><h3>'+esc(q.seller_name)+'</h3><span class="rfq-status">'+esc(state(q.status))+'</span></div>'
        +'<p>Bidhaa: <b>'+esc(q.post_title)+'</b></p><p>Bei: <b>'+money(q.unit_price_tzs)+'</b> / '+esc(q.post_unit||d.request.unit)+' · MOQ: '+Number(q.minimum_order_qty||1)+'</p>'
        +'<p>Usafirishaji: '+money(q.delivery_fee_tzs)+' · Siku: '+Number(q.delivery_days||0)+'</p>'+(q.notes?'<p>'+esc(q.notes)+'</p>':'')
        +'<div class="rfq-meta"><span>Bei halali hadi: '+date(q.valid_until)+'</span></div>'
        +(canAccept?'<button type="button" class="btn orange sm" data-rfq-accept="'+esc(q.id)+'" data-rfq-id="'+esc(id)+'">Kubali nukuu na unda oda</button>':'')+'</article>';
      }).join('')+'</div>':emptyState('Bado hakuna nukuu','Nukuu za wauzaji zitaonekana hapa.','handshake'));
    }catch(e){box.innerHTML='<p class="msg">'+esc(e.message)+'</p>'}
  };
  const quoteForm=async id=>{
    if(!await needLogin())return;
    try{
      const products=(await getPosts()).filter(p=>p.businessId===me?.id&&p.allowWholesale);
      if(!products.length){box.innerHTML=emptyState('Washa mauzo ya jumla kwanza','Chapisha tangazo jipya na chagua “Ruhusu oda za jumla”.','store','<a class="btn orange" href="/tangaza#weka">Washa mauzo ya jumla</a>');return}
      box.innerHTML='<div class="row"><h3>Tuma nukuu</h3><button class="btn line sm" type="button" data-rfq-back="browse">Rudi</button></div>'
      +'<form id="rfq-quote-form" class="rfq-quote-form"><label>Bidhaa yako<select name="postId" required>'+options(products.map(p=>[p.id,p.productTitle+' · MOQ '+(p.minimumOrderQty||1)]),'Chagua bidhaa')+'</select></label>'
      +'<label>Bei kwa kila kipimo (TZS)<input name="unitPriceTzs" type="number" min="1" step="1" required></label>'
      +'<div class="split two rfq-fields"><label>Siku za kuleta<input name="deliveryDays" type="number" min="0" max="365" value="7" required></label><label>Gharama ya usafirishaji (TZS)<input name="deliveryFeeTzs" type="number" min="0" value="0" required></label></div>'
      +'<label>Nukuu iwe halali kwa<select name="validDays"><option value="7">Siku 7</option><option value="14">Siku 14</option><option value="30">Siku 30</option></select></label>'
      +'<label>Masharti / maelezo<textarea name="notes" rows="3" maxlength="1500"></textarea></label><button class="btn orange">Tuma nukuu</button><p class="msg" role="status"></p></form>';
      onSubmit($('#rfq-quote-form',box),async qf=>{
        await api('/api/rfqs/'+encodeURIComponent(id)+'/quotes',{
          postId:qf.elements.postId.value,unitPriceTzs:Number(qf.elements.unitPriceTzs.value),
          deliveryDays:Number(qf.elements.deliveryDays.value),deliveryFeeTzs:Number(qf.elements.deliveryFeeTzs.value),
          validDays:Number(qf.elements.validDays.value),notes:qf.elements.notes.value
        });
        toast('Nukuu yako imetumwa.');await quotesMine();
      });
    }catch(e){box.innerHTML='<p class="msg">'+esc(e.message)+'</p>'}
  };
  box.addEventListener('click',async e=>{
    const open=e.target.closest('[data-rfq-open]');if(open){await showQuotes(open.dataset.rfqOpen);return}
    const quote=e.target.closest('[data-rfq-quote]');if(quote){await quoteForm(quote.dataset.rfqQuote);return}
    const accept=e.target.closest('[data-rfq-accept]');
    if(accept){accept.disabled=true;try{await api('/api/rfqs/'+encodeURIComponent(accept.dataset.rfqId)+'/quotes/'+encodeURIComponent(accept.dataset.rfqAccept)+'/accept',{});toast('Nukuu imekubaliwa na oda imeundwa.');await showQuotes(accept.dataset.rfqId)}catch(error){toast(error.message);accept.disabled=false}return}
    const back=e.target.closest('[data-rfq-back]');if(back){if(back.dataset.rfqBack==='mine')await mine();else await browse()}
  });
  $$('[data-rfq-tab]').forEach(b=>b.onclick=()=>{if(b.dataset.rfqTab==='mine')mine();else if(b.dataset.rfqTab==='quotes')quotesMine();else browse()});
  onSubmit(form,async()=>{
    if(!await needLogin())return;
    const d=await api('/api/rfqs',{
      productName:f.what.value,category:f.kundi.value,quantity:Number(f.quantity.value),unit:f.unit.value,
      specifications:f.specifications.value,targetPriceTzs:f.budget.value?Number(f.budget.value):null,
      destinationRegion:f.region.value,destinationDistrict:f.district.value,
      neededBy:f.neededBy.value||null,validDays:Number(f.validDays.value)
    });
    form.reset();toast('Ombi la bei limechapishwa.');pressed('[data-rfq-tab]','rfqTab','mine');
    box.innerHTML='<div class="empty"><span class="empty-rule" aria-hidden="true"></span><h3>Ombi lako limechapishwa</h3><p>Wauzaji wanaweza sasa kukutumia nukuu.</p><button type="button" class="btn green" data-rfq-open="'+esc(d.request.id)+'">Tazama nukuu</button></div>';
  });
  await browse();
},

async tangaza(){const form=$('#post'),f=form.elements;f.category.innerHTML=options(CATS);
  const wholesaleFields=$('#wholesale-fields'),syncWholesale=()=>{wholesaleFields.hidden=!f.allowWholesale.checked;};f.allowWholesale.addEventListener('change',syncWholesale);syncWholesale();
  const me=await getSession(),slots=(me?.availableImageSlots||0)+(me?.availableVideoSlots||0);
  const posts=await getPosts().catch(()=>[]),mine=me?posts.filter(p=>p.businessId===me.id):[];
  const at=!me?1:slots?3:mine.length?4:2;[1,2,3,4].forEach(i=>$('#g'+i).classList.toggle('on',i<=at));
  $('#seller-next').innerHTML=!me?'<h3>Anza hapa</h3><p>Fungua akaunti ya biashara, kisha rudi kulipia.</p><a class="btn green" href="/akaunti?fungua=1&rudi=/tangaza">Fungua akaunti</a>':'<h3>Habari, '+esc(me.name)+'</h3><p>Nafasi zilizobaki: picha '+(me.availableImageSlots||0)+', video '+(me.availableVideoSlots||0)+'.</p>'+(slots?'<a class="btn orange" href="#weka">Weka tangazo sasa</a>':'<p>Chagua kifurushi hapa chini ili uweke tangazo.</p>');
  const paid=store.get('payment','');
  if(paid&&me){
    const paymentStatus=document.createElement('p');paymentStatus.className='status';paymentStatus.setAttribute('role','status');paymentStatus.textContent='Malipo '+paid+': tunasubiri uthibitisho wa Snippe…';$('#seller-next').append(paymentStatus);
    let checks=0,finished=false;
    const checkPayment=async()=>{
      if(finished)return;
      checks++;
      try{
        const d=await api('/api/payments/'+encodeURIComponent(paid)),payment=d.payment||{},status=String(payment.status||'');
        if(status==='SUCCESS'&&payment.subscription){
          finished=true;paymentStatus.textContent='Malipo yamethibitishwa. Nafasi zako za matangazo zinawezeshwa sasa…';
          store.set('payment','');window.setTimeout(()=>location.reload(),500);return;
        }
        if(status==='AMOUNT_MISMATCH'){
          finished=true;paymentStatus.textContent='Malipo yamepokelewa lakini kiasi kinahitaji ukaguzi wa msimamizi. Rejea: '+paid;store.set('payment','');return;
        }
        if(status==='FAILED'||status==='CANCELLED'){
          finished=true;paymentStatus.textContent='Malipo hayajakamilika. Unaweza kujaribu tena. Rejea: '+paid;store.set('payment','');return;
        }
        paymentStatus.textContent='Malipo '+paid+': '+(status==='SUCCESS'?'yamethibitishwa; tunakamilisha kuwezesha nafasi…':'yanasubiri uthibitisho wa Snippe…');
      }catch(error){paymentStatus.textContent='Tunathibitisha malipo '+paid+'…';}
      if(!finished&&checks<45)window.setTimeout(checkPayment,4000);
      else if(!finished)paymentStatus.textContent='Bado hatujapata uthibitisho. Ukimaliza malipo, unaweza kuangalia tena hapa au kuwasiliana na SOKO kwa rejea '+paid+'.';
    };
    checkPayment();
  }
  $$('[data-buy]').forEach(b=>b.onclick=async()=>{if(!await needLogin())return;b.disabled=true;$('#pay-msg').textContent='';try{const d=await api('/api/payments/initiate',{packageId:b.dataset.buy});store.set('payment',d.refCode);location.assign(d.paymentLinkUrl)}catch(x){$('#pay-msg').textContent=x.message;b.disabled=false}});
  let preview='';
  form.addEventListener('input',e=>{$('#pv-title').textContent=f.productTitle.value||'Jina la bidhaa';$('#pv-price').textContent=money(f.priceTzs.value);if(e.target===f.file&&f.file.files[0]){URL.revokeObjectURL(preview);const file=f.file.files[0];preview=URL.createObjectURL(file);if(file.type.startsWith('video'))f.mediaType.value='video';else f.mediaType.value='image';$('#pv-media').innerHTML=file.type.startsWith('video')?'<video src="'+preview+'" muted autoplay loop playsinline></video>':'<img src="'+preview+'" alt="">'}});
  onSubmit(form,async()=>{if(!await needLogin())return;const file=f.file.files[0],video=f.mediaType.value==='video';if(file.size>(video?10:8)*1048576)throw new Error('Faili limezidi ukubwa unaoruhusiwa.');
    const d=await api('/api/posts',{mediaType:f.mediaType.value,mediaUrl:await fileData(file),productTitle:f.productTitle.value,category:f.category.value,priceTzs:+f.priceTzs.value,unit:f.unit.value,caption:f.caption.value,allowWholesale:f.allowWholesale.checked,minimumOrderQty:f.allowWholesale.checked?Number(f.minimumOrderQty.value):1,quantityIncrement:f.allowWholesale.checked?Number(f.quantityIncrement.value):1});location.assign('/p?id='+encodeURIComponent(d.post.id))});
  const pf=$('#poster').elements,cv=$('canvas.poster'),x=cv.getContext('2d');let photo;
  const fit=(t,y,size,max=960)=>{do{x.font='800 '+size+'px "Plus Jakarta Sans",sans-serif';size-=2}while(x.measureText(t).width>max&&size>20);x.fillText(t,540,y)};
  const paint=()=>{const [a,b]=pf.theme.value.split(','),g=x.createLinearGradient(0,0,1080,1080);g.addColorStop(0,a);g.addColorStop(1,b);x.fillStyle=g;x.fillRect(0,0,1080,1080);x.fillStyle='#ffffff18';for(const [cx,cy,r] of [[960,130,260],[90,900,200]]){x.beginPath();x.arc(cx,cy,r,0,7);x.fill()}
    x.textAlign='center';x.fillStyle='#fff';fit(pf.title.value,150,92);
    x.save();x.beginPath();x.roundRect(170,210,740,590,48);x.clip();x.fillStyle='#fff';x.fillRect(170,210,740,590);if(photo){const s=Math.max(740/photo.width,590/photo.height);x.drawImage(photo,540-photo.width*s/2,505-photo.height*s/2,photo.width*s,photo.height*s)}else{x.fillStyle='#9aa8a3';fit('Weka picha yako',520,44)}x.restore();
    x.fillStyle='#ffc22e';x.beginPath();x.roundRect(190,752,700,140,70);x.fill();x.fillStyle='#052e24';fit(pf.price.value,847,76,640);x.fillStyle='#fff';fit(pf.who.value||me?.name||'Jina la duka lako',975,44);x.font='600 30px sans-serif';x.fillText('soko-tanzania.com',540,1040)};
  $('#poster').addEventListener('input',e=>{if(e.target===pf.photo&&pf.photo.files[0]){const i=new Image();i.onload=()=>{photo=i;paint()};i.src=URL.createObjectURL(pf.photo.files[0])}else paint()});
  onSubmit($('#poster'),async()=>{paint();const a=document.createElement('a');a.download='bango-soko.png';a.href=cv.toDataURL('image/png');a.click()});paint();document.fonts.ready.then(paint);
  onSubmit($('#ai'),async form=>{if(!await needLogin())return;$('#ai-out').textContent='Inaandika…';try{const d=await api('/api/ai/assistant',{prompt:'Andika maelezo mafupi ya tangazo kwa Kiswahili, bila kubuni bei wala sifa ambazo hazikutajwa: '+form.elements.what.value});$('#ai-out').textContent=d.reply}catch(x){$('#ai-out').textContent='';throw x}});
  $('#stats').innerHTML=!me?'<p class="sub">Ingia kuona takwimu zako.</p>':!mine.length?'<p class="sub">Huna tangazo linaloendelea.</p>':'<div class="table-scroll"><table><tr><th>Tangazo</th><th>Mara lilivyoonekana</th><th>Waliopenda</th><th>Linaisha</th><th>Mauzo ya jumla</th><th>Kiwango cha chini</th><th>Ongezeko</th><th></th></tr>'+mine.map(p=>'<tr><td><a href="/p?id='+encodeURIComponent(p.id)+'">'+esc(p.productTitle)+'</a></td><td>'+p.impressions+'</td><td>'+p.likes+'</td><td>'+new Date(p.expiresAt).toLocaleDateString('sw-TZ')+'</td><td><label><input type="checkbox" data-wholesale-enabled '+(p.allowWholesale?'checked':'')+'> Washa</label></td><td><input data-wholesale-min type="number" min="1" max="1000000" value="'+(p.minimumOrderQty||1)+'" aria-label="Kiasi cha chini"></td><td><input data-wholesale-increment type="number" min="1" max="1000000" value="'+(p.quantityIncrement||1)+'" aria-label="Ongezeko la oda"></td><td><button type="button" class="btn line sm" data-wholesale-save="'+esc(p.id)+'">Hifadhi</button></td></tr>').join('')+'</table></div>';
  $('#stats').addEventListener('click',async event=>{
    const button=event.target.closest('[data-wholesale-save]');
    if(!button)return;
    const row=button.closest('tr'),enabled=row.querySelector('[data-wholesale-enabled]').checked;
    const minimum=Number(row.querySelector('[data-wholesale-min]').value),increment=Number(row.querySelector('[data-wholesale-increment]').value);
    button.disabled=true;
    try{
      const d=await api('/api/posts/'+encodeURIComponent(button.dataset.wholesaleSave)+'/wholesale',{
        allowWholesale:enabled,minimumOrderQty:minimum,quantityIncrement:increment
      },'PATCH');
      toast(d.wholesale.enabled?'Mauzo ya jumla yamewashwa.':'Mauzo ya jumla yamezimwa.');
    }catch(error){toast(error.message)}
    finally{button.disabled=false}
  });
  if(location.hash)$(location.hash)?.scrollIntoView()},

async kikapu(){const me=await getSession(),box=$('#items'),form=$('#checkout'),f=form.elements;let posts;try{posts=await getPosts()}catch{return loadFail(box)}
  if(me){f.buyerName.value=me.name||'';f.buyerPhone.value=me.phone||''}
  const lines=()=>cart.items().map(i=>({...i,p:posts.find(p=>p.id===i.id)}));
  const draw=()=>{const l=lines().filter(i=>i.p);cart.save(l.map(({id,qty})=>({id,qty})));form.hidden=!l.length;
    box.innerHTML=l.length?l.map(i=>'<div class="line-item">'+(i.p.imageUrl?'<img src="'+esc(i.p.imageUrl)+'" alt="">':'<span class="photo-placeholder small">Hakuna picha</span>')+'<div class="grow"><a href="/p?id='+encodeURIComponent(i.id)+'"><b>'+esc(i.p.productTitle)+'</b></a><div class="sub">'+esc(i.p.business?.name)+'</div><div class="price">'+money(i.p.priceTzs*i.qty)+'</div></div><input class="qty" type="number" min="1" max="10000" value="'+i.qty+'" data-qty="'+esc(i.id)+'" aria-label="Idadi"><button type="button" class="btn line sm" data-remove="'+esc(i.id)+'">Ondoa</button></div>').join(''):emptyState('Kikapu chako ni kitupu','Ongeza bidhaa ukipitia sokoni.','cart','<a class="btn green" href="/bidhaa">Anza kununua</a>');
    $('#sum').textContent='Jumla '+money(l.reduce((s,i)=>s+i.p.priceTzs*i.qty,0))};
  box.addEventListener('change',e=>{const id=e.target.dataset.qty;if(!id)return;cart.save(cart.items().map(i=>i.id===id?{id,qty:Math.min(10000,Math.max(1,Math.floor(+e.target.value)||1))}:i));draw()});
  box.addEventListener('click',e=>{const id=e.target.dataset.remove;if(id){cart.save(cart.items().filter(i=>i.id!==id));draw()}});
  form.addEventListener('focusin',()=>$('#k2').classList.add('on'));
  onSubmit(form,async()=>{if(!await needLogin())return;const sent=[],failed=[];
    for(const i of lines().filter(i=>i.p))try{const d=await api('/api/orders',{postId:i.id,qty:i.qty,buyerName:f.buyerName.value,buyerPhone:f.buyerPhone.value,destination:f.destination.value});sent.push(d.order);cart.save(cart.items().filter(x=>x.id!==i.id))}catch(x){failed.push(i.p.productTitle+': '+x.message)}
    if(!sent.length)throw new Error(failed.join(' '));
    $('#k2').classList.add('on');$('#k3').classList.add('on');draw();box.innerHTML=emptyState('Oda '+sent.length+' zimetumwa',failed.length?'Hazikutumwa: '+esc(failed.join('; ')):'Muuzaji atawasiliana nawe. Fuatilia kwenye Akaunti.','truck','<a class="btn green" href="/akaunti">Fuatilia oda</a>');form.hidden=true});
  draw()},

async akaunti(){
  const me=await getSession(),box=$('#account'),wishSection=$('#vipendwa');
  const back=()=>{const u=new URL(qs('rudi')||'/akaunti',location.origin);location.assign(u.origin===location.origin?u.href:'/akaunti')};
  if(!me){
    wishSection.hidden=true;
    box.innerHTML='<section class="account-login-layout"><div class="account-login-story"><span class="eyebrow">SOKO TANZANIA · AKAUNTI SALAMA</span><h1>Biashara na manunuzi yako, sehemu moja.</h1><p>Ingia kufuatilia oda, kuwasiliana na maduka au kutumia zana za kusimamia biashara yako.</p><img src="https://images.unsplash.com/photo-1687422808311-a776f467a468?auto=format&fit=crop&fm=jpg&ixid=M3wxMjA3fDB8MHxzZWFyY2h8M3x8YWZyaWNhbiUyMGJ1c2luZXNzJTIwd29tYW58ZW58MHx8MHx8fDA%3D&ixlib=rb-4.1.0&q=85&w=1200" alt="Mfanyabiashara katika duka lake, Dar es Salaam" loading="lazy"><small>Picha: Ali Mkumbwa / Unsplash</small></div>'
      +'<div class="panel account-auth-panel"><div class="account-auth-tabs"><button type="button" data-tab="login">Ingia</button><button type="button" data-tab="register">Fungua akaunti</button></div>'
      +'<form id="login"><h2>Karibu tena</h2><label>Barua pepe au simu<input name="identifier" autocomplete="username" required></label><label>Nywila<span class="password-row"><input id="login-password" name="password" type="password" autocomplete="current-password" minlength="8" required><button type="button" data-password-toggle="login-password">Onyesha</button></span></label><button class="btn orange full">Ingia kwenye akaunti</button><p class="msg" role="status"></p></form>'
      +'<form id="register" hidden><h2>Fungua akaunti ya SOKO</h2><label>Aina ya akaunti<select name="accountType"><option value="customer">Mnunuzi</option><option value="retailer">Muuzaji wa rejareja</option><option value="wholesaler">Muuzaji wa jumla</option></select></label><label>Jina lako au la biashara<input name="name" required minlength="3" maxlength="80"></label><label>Barua pepe<input name="email" type="email" required></label><label>Simu<input name="phone" type="tel" required placeholder="07XX XXX XXX"></label><label>Mkoa<select name="country">'+options(REGIONS)+'</select></label><label>Sekta ya biashara<select name="industry">'+options(CATS)+'</select></label><label>Nywila (herufi 8+, kubwa, ndogo na namba)<span class="password-row"><input id="register-password" name="password" type="password" autocomplete="new-password" minlength="8" required><button type="button" data-password-toggle="register-password">Onyesha</button></span></label><button class="btn orange full">Endelea na uthibitisho</button><p class="msg" role="status"></p></form>'
      +'<form id="otp" hidden><h2>Thibitisha akaunti</h2><p class="sub">Weka msimbo wa tarakimu sita uliotumwa kwenye barua pepe yako.</p><label>Msimbo wa uthibitisho<input name="otpCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label><button class="btn orange full">Thibitisha na fungua akaunti</button><p class="msg" role="status"></p></form><p class="auth-privacy">Taarifa na sehemu za biashara huonekana baada ya kuingia kwenye akaunti.</p></div></section>';
    const tab=t=>{pressed('[data-tab]','tab',t);$('#login').hidden=t!=='login';$('#register').hidden=t!=='register';$('#otp').hidden=true};
    $$('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
    $$('[data-password-toggle]').forEach(b=>b.onclick=()=>{const input=$('#'+b.dataset.passwordToggle);if(!input)return;input.type=input.type==='password'?'text':'password';b.textContent=input.type==='password'?'Onyesha':'Ficha'});
    tab(qs('fungua')?'register':'login');
    let data,challenge;
    onSubmit($('#login'),async f=>{await api('/api/auth/login',Object.fromEntries(new FormData(f)));back()});
    onSubmit($('#register'),async f=>{data=Object.fromEntries(new FormData(f));const d=await api('/api/auth/request-otp',data);challenge=d.challengeId;f.hidden=true;$('#otp').hidden=false;toast(d.devPreviewCode?'Msimbo wa majaribio: '+d.devPreviewCode:'Msimbo umetumwa kwa '+data.email)});
    onSubmit($('#otp'),async f=>{await api('/api/auth/verify-register',{...data,challengeId:challenge,otpCode:f.elements.otpCode.value});back()});
    return;
  }
  wishSection.hidden=false;
  getPosts().then(posts=>{const saved=posts.filter(post=>wishes().includes(post.id));$('#wish-grid').innerHTML=saved.length?saved.map(card).join(''):emptyState('Bado hujahifadhi bidhaa','Tumia alama ya moyo kuhifadhi bidhaa unazopenda.','', '<a class="btn orange" href="/bidhaa">Tazama bidhaa</a>')}).catch(()=>loadFail($('#wish-grid')));
  const isBusiness=['retailer','wholesaler'].includes(String(me.accountType||'').toLowerCase());
  const accountLabel=String(me.accountType||'').toLowerCase()==='wholesaler'?'Muuzaji wa jumla':String(me.accountType||'').toLowerCase()==='retailer'?'Muuzaji wa rejareja':'Mnunuzi';
  const avatar=me.logoUrl?'<img src="'+esc(me.logoUrl)+'" alt="Nembo ya '+esc(me.name)+'">':'<span class="account-avatar-initial">'+esc(String(me.name||'S').trim().charAt(0).toUpperCase())+'</span>';
  box.innerHTML='<section class="account-profile"><div class="account-avatar">'+avatar+'</div><div class="account-profile-copy"><span class="eyebrow">AKAUNTI YA SOKO TANZANIA</span><h1>'+esc(me.name)+'</h1><p>'+esc(accountLabel)+' · '+esc(me.country||'Tanzania')+'</p></div><div class="account-profile-actions">'+(isBusiness?'<a class="btn line sm" href="/tangaza">Matangazo</a>':'')+'<button type="button" class="btn line sm" id="out">Toka</button></div></section>'
    +(isBusiness?'<nav class="account-tabs" aria-label="Sehemu za akaunti"><button type="button" data-account-tab="studio">Trader Studio</button><button type="button" data-account-tab="account">Akaunti, oda na ujumbe</button></nav>':'')
    +(isBusiness?'<section id="account-studio-panel" class="account-studio-panel"><iframe id="account-studio-frame" title="Trader Studio — usimamizi wa biashara" loading="eager" referrerpolicy="same-origin"></iframe></section>':'')
    +'<section id="account-personal-panel" class="account-personal-panel"><div class="account-two-columns"><div class="panel"><div class="panel-heading"><div><span class="eyebrow">MAAGIZO</span><h2>Oda zangu</h2></div><a class="text-link" href="/kikapu">Kikapu →</a></div><div id="orders">Inapakia...</div></div><div class="panel"><div class="panel-heading"><div><span class="eyebrow">MAWASILIANO</span><h2>Ujumbe na maduka</h2></div><a class="text-link" href="/maduka">Maduka →</a></div><div id="chats">Inapakia...</div><div id="thread"></div></div></div></section>';

  const frame=$('#account-studio-frame');
  const loadStudio=()=>{if(frame&&!frame.dataset.loaded){frame.dataset.loaded='1';frame.src='/legacy.html?embed=studio#trader-studio'}};
  let personalLoaded=false;
  const loadPersonal=()=>{
    if(personalLoaded)return;
    personalLoaded=true;
    const orders=async()=>{
      try{
        const rows=(await api('/api/orders')).orders;
        $('#orders').innerHTML=rows.length?rows.map(o=>{
          const buyer=o.buyer_id===me.id,s=o.status;
          const button=(to,label)=>'<button type="button" class="btn line sm" data-order="'+esc(o.id)+'" data-to="'+to+'">'+label+'</button>';
          const actions=buyer?(s==='Imetumwa'?button('Imepokelewa','Nimepokea'):'')+(s==='Oda Imetumwa Dukani'||s==='Inashughulikiwa'?button('Imeghairiwa','Ghairi'):''):(s==='Oda Imetumwa Dukani'?button('Inashughulikiwa','Anza kushughulikia')+button('Imeghairiwa','Kataa'):s==='Inashughulikiwa'?button('Imetumwa','Nimetuma'):'');
          return '<div class="line-item account-order"><div class="grow"><b>'+esc(o.title)+'</b> × '+Number(o.qty)+'</div><div class="sub">'+(buyer?'Kutoka '+esc(o.shop_name):'Kwa '+esc(o.buyer_name)+', '+esc(o.buyer_phone)+', '+esc(o.destination))+'</div><div class="row account-order-foot"><strong>'+money(o.total_tzs)+'</strong><span class="status">'+esc(s)+'</span>'+actions+'</div></div>';
        }).join(''):'<p class="sub">Bado huna oda.</p>';
      }catch(error){$('#orders').textContent=error.message}
    };
    $('#orders').addEventListener('click',async event=>{
      const button=event.target.closest('[data-to]');if(!button)return;button.disabled=true;
      try{await api('/api/orders/'+encodeURIComponent(button.dataset.order)+'/status',{status:button.dataset.to},'PATCH');await orders()}
      catch(error){toast(error.message);button.disabled=false}
    });
    orders();
    const thread=async id=>{
      const url='/api/conversations/'+encodeURIComponent(id)+'/messages',d=await api(url);
      $('#thread').innerHTML=d.messages.map(m=>'<div class="bubble'+(m.sender_id===me.id?' me':'')+'">'+esc(m.body).replace(/\n/g,'<br>')+'</div>').join('')
        +'<form id="reply" class="account-reply"><input name="body" required aria-label="Jibu" placeholder="Andika jibu"><button class="btn orange">Tuma</button><p class="msg"></p></form>';
      onSubmit($('#reply'),async f=>{await api(url,{body:f.elements.body.value});await thread(id)});
    };
    api('/api/conversations').then(d=>{
      $('#chats').innerHTML=d.conversations.length?d.conversations.map(c=>'<button type="button" class="account-chat" data-chat="'+esc(c.id)+'"><strong>'+esc(c.customer_id===me.id?c.trader_name:c.customer_name)+'</strong><span>'+esc((c.subject||'').slice(0,70))+'</span></button>').join(''):'<p class="sub">Bado huna ujumbe. Ujumbe kutoka kwa wanunuzi na wauzaji utaonekana hapa.</p>';
      $$('[data-chat]').forEach(b=>b.onclick=()=>thread(b.dataset.chat).catch(error=>toast(error.message)));
    }).catch(error=>{$('#chats').textContent=error.message});
  };
  const setAccountTab=t=>{
    if(!isBusiness)return;
    pressed('[data-account-tab]','accountTab',t);
    $('#account-studio-panel').hidden=t!=='studio';
    $('#account-personal-panel').hidden=t!=='account';
    if(t==='studio')loadStudio();
    if(t==='account')loadPersonal();
    try{history.replaceState(null,'',t==='studio'?'/akaunti?tab=studio':'/akaunti?tab=account')}catch{}
  };
  if(isBusiness){
    $$('[data-account-tab]').forEach(b=>b.onclick=()=>setAccountTab(b.dataset.accountTab));
    setAccountTab(qs('tab')==='account'?'account':'studio');
  } else {
    loadPersonal();
  }
  $('#out').onclick=async()=>{await api('/api/auth/logout',{});location.assign('/')};
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin||!frame||event.source!==frame.contentWindow||event.data?.type!=='soko-studio-resize')return;
    const height=Math.max(900,Math.min(16000,Number(event.data.height)||1200));frame.style.height=height+'px';
  });
},

msaada(){}
};
shell();
Promise.resolve(PAGES[document.body.dataset.page]?.()).then(reveal);
