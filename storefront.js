(()=>{'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const LABELS={'Phones & Electronics':'Simu na elektroniki','Fashion & Footwear':'Mitindo na viatu','Food & Agribusiness':'Chakula na kilimo','Home & Living':'Nyumbani','Beauty & Cosmetics':'Urembo','Vehicles & Motors':'Magari na vipuri','Construction & Hardware':'Ujenzi','Health & Medical':'Afya','Education & Books':'Elimu na vitabu','Sports & Kids':'Michezo na watoto','Services & Real Estate':'Huduma na majengo'};
const state={posts:[],filter:'',search:'',region:'',sort:'latest',visible:12,session:null,challenge:null,registerData:null,selected:null,failed:false,liked:{}};
const money=n=>'TZS '+Number(n||0).toLocaleString('en-TZ');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const find=id=>state.posts.find(p=>p.id===id);
const place=p=>p.business?.city||p.business?.country||'Tanzania';
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('show'),3500)}
async function api(url,options={}){const r=await fetch(url,{credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'application/json'},...options});let d={};try{d=await r.json()}catch{}if(!r.ok||d.ok===false)throw new Error(d.error||'Ombi halijakamilika. Jaribu tena.');return d}
const send=(url,body)=>api(url,{method:'POST',body:JSON.stringify(body)});
// The toast lives inside an open dialog so it is not hidden behind the backdrop.
function open(id){$$('dialog[open]').forEach(d=>d.close());const d=$(id);d.append($('#toast'));d.showModal()}
function close(id){$(id).close()}

function filtered(){const q=state.search.toLowerCase();const a=state.posts.filter(p=>(!state.filter||p.category===state.filter)&&(!state.region||[p.business?.country,p.business?.city].includes(state.region))&&(!q||[p.productTitle,p.caption,p.category,LABELS[p.category],p.business?.name,p.business?.city,p.business?.country].join(' ').toLowerCase().includes(q)));
const t=p=>Date.parse(p.createdAt||0);return a.sort(state.sort==='price-low'?(x,y)=>x.priceTzs-y.priceTzs:state.sort==='price-high'?(x,y)=>y.priceTzs-x.priceTzs:(x,y)=>t(y)-t(x))}
function likeButton(p){const s=state.liked[p.id]||{liked:false,likes:p.likes};return '<button type="button" class="like" data-like="'+esc(p.id)+'" aria-pressed="'+s.liked+'" aria-label="Penda bidhaa hii">'+(s.liked?'♥':'♡')+(s.likes?' '+Number(s.likes):'')+'</button>'}
function card(p){const id=esc(p.id);return '<article class="card"><button type="button" class="shot" data-view="'+id+'" aria-label="Tazama '+esc(p.productTitle)+'">'+(p.imageUrl?'<img src="'+esc(p.imageUrl)+'" alt="" loading="lazy">':'')+(p.mediaType==='video'?'<span>▶ Video</span>':'')+'</button>'+likeButton(p)+'<div class="info"><div class="price">'+money(p.priceTzs)+' <small>/ '+esc(p.unit||'kipande')+'</small></div><button type="button" class="title" data-view="'+id+'">'+esc(p.productTitle)+'</button><p class="seller">'+esc(p.business?.name||'Mfanyabiashara')+', '+esc(place(p))+'</p><div class="card-actions"><button type="button" class="btn dark" data-order="'+id+'">Agiza</button><button type="button" class="btn line" data-contact="'+id+'">Uliza</button></div></div></article>'}
function empty(){
  if(state.failed)return ['Bidhaa hazikupakia','Angalia mtandao wako kisha jaribu tena.','Jaribu tena'];
  if(!state.posts.length)return ['Hakuna bidhaa sokoni kwa sasa','Kuwa wa kwanza kuweka bidhaa yako.','Fungua duka lako'];
  return ['Hakuna bidhaa zinazolingana','Jaribu neno jingine, kundi au mkoa tofauti.','Ondoa vichujio'];
}
function render(){const all=filtered();
  $('#result-count').textContent=state.failed?'':all.length+' bidhaa'+(state.search?' kwa “'+state.search+'”':'');
  $('#product-grid').innerHTML=all.slice(0,state.visible).map(card).join('');
  $('#product-grid').hidden=!all.length;$('#empty-state').hidden=!!all.length;
  if(!all.length){const [h,t,b]=empty();$('#empty-title').textContent=h;$('#empty-text').textContent=t;$('#empty-action').textContent=b}
  $('#load-more').hidden=all.length<=state.visible;
  $$('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===state.filter)))}
async function loadPosts(){try{const d=await api('/api/posts/public');state.posts=Array.isArray(d.posts)?d.posts:[];state.failed=false}catch{if(state.posts.length)return;state.failed=true}render()}
function toMarket(){$('#bidhaa').scrollIntoView()}
function clearFilters(){state.filter=state.search=state.region='';$('#search-input').value='';$('#region-select').value='';render()}

function setSession(trader){state.session=trader;const label=trader?'Duka langu':'Ingia';$('#login-open').textContent=trader?(trader.name||label):label;$('#dock-login').textContent=label}
async function refreshSession(){try{setSession((await api('/api/auth/session')).trader)}catch{setSession(null)}}
function setAuthTab(tab){const login=tab==='login';$('#login-form').hidden=!login;$('#register-form').hidden=login;$('#otp-form').hidden=true;$$('[data-auth-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.authTab===tab)));$('#auth-modal-title').textContent=login?'Ingia':'Fungua akaunti';$('#auth-message').textContent=''}
function openAuth(tab){open('#auth-modal');setAuthTab(tab)}
const studio=()=>location.assign('/legacy.html#trader-studio');
function needLogin(why){if(state.session)return false;openAuth('login');$('#auth-message').textContent=why;return true}

function view(p){const media=p.mediaType==='video'&&p.videoUrl?'<video class="detail-media" controls preload="metadata" src="'+esc(p.videoUrl)+'"'+(p.imageUrl?' poster="'+esc(p.imageUrl)+'"':'')+'></video>':p.imageUrl?'<img class="detail-media" src="'+esc(p.imageUrl)+'" alt="'+esc(p.productTitle)+'">':'';
  const phone=String(p.business?.phone||'').replace(/\D/g,'');
  $('#product-modal-title').textContent=p.productTitle;
  $('#product-detail').innerHTML=media+'<p class="price">'+money(p.priceTzs)+' <small>/ '+esc(p.unit||'kipande')+'</small></p><p>'+esc(p.caption)+'</p><p class="seller">'+esc(p.business?.name||'Mfanyabiashara')+', '+esc(place(p))+'<br>'+esc(LABELS[p.category]||p.category)+'</p><div class="detail-actions"><button type="button" class="btn orange" data-order="'+esc(p.id)+'">Agiza</button><button type="button" class="btn line" data-contact="'+esc(p.id)+'">Tuma ujumbe</button>'+(phone?'<a class="btn line" href="tel:+'+phone+'">Piga simu</a>':'')+'</div>';
  open('#product-modal')}
function total(){const f=$('#order-form').elements;$('#order-total').textContent=money((state.selected?.priceTzs||0)*Math.max(0,Number(f.qty.value)||0))}
function order(p){if(needLogin('Ingia au fungua akaunti ili kutuma oda.'))return;state.selected=p;const f=$('#order-form');f.reset();f.elements.postId.value=p.id;f.elements.buyerName.value=state.session.name||'';f.elements.buyerPhone.value=state.session.phone||'';$('#order-product-name').textContent=p.productTitle+', '+money(p.priceTzs);$('#order-message').textContent='';total();open('#order-modal')}
function contact(p){if(needLogin('Ingia au fungua akaunti ili kuwasiliana na muuzaji.'))return;state.selected=p;const f=$('#message-form');f.reset();f.elements.body.value='Habari, ninaulizia bidhaa: '+p.productTitle;$('#message-to').textContent='Kwa '+(p.business?.name||'muuzaji');$('#message-status').textContent='';open('#message-modal')}
async function like(p){if(needLogin('Ingia ili kupenda bidhaa.'))return;try{const d=await send('/api/posts/'+encodeURIComponent(p.id)+'/like',{});state.liked[p.id]={liked:d.liked,likes:d.likes};render()}catch(e){toast(e.message)}}
async function orders(){if(needLogin('Ingia ili kuona oda zako.'))return;const box=$('#orders-list');box.textContent='Inapakia oda…';open('#orders-modal');
  try{const rows=(await api('/api/orders')).orders||[];box.innerHTML=rows.length?rows.map(o=>'<div class="order-row"><strong>'+esc(o.title)+'</strong><small>'+(o.buyer_id===state.session.id?'Umeagiza kutoka '+esc(o.shop_name):'Umeagizwa na '+esc(o.buyer_name))+'</small><small>Idadi '+Number(o.qty)+', '+money(o.total_tzs)+'</small><span>'+esc(o.status)+'</span></div>').join(''):'<p>Bado huna oda. Ukiagiza bidhaa, itaonekana hapa.</p>'}
  catch(e){box.textContent=e.message}}

// Runs a form request with the button disabled and errors shown under the form.
function submit(form,message,work){$(form).onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;$(message).textContent='';try{await work(f)}catch(err){$(message).textContent=err.message}finally{b.disabled=false}}}
function bind(){
document.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset;
  if('close' in d)t.closest('dialog').close();
  else if('sell' in d)state.session?studio():openAuth('register');
  else if('orders' in d)orders();
  else if('legal' in d)open('#legal-modal');
  else if(d.authTab)setAuthTab(d.authTab);
  else if('filter' in d){state.filter=d.filter;state.visible=12;render();toMarket()}
  else if(d.view){const p=find(d.view);if(p)view(p)}
  else if(d.order){const p=find(d.order);if(p)order(p)}
  else if(d.contact){const p=find(d.contact);if(p)contact(p)}
  else if(d.like){const p=find(d.like);if(p)like(p)}
});
$$('dialog').forEach(m=>{m.addEventListener('click',e=>{if(e.target===m){const r=m.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)m.close()}});m.addEventListener('close',()=>{m.querySelector('video')?.pause();document.body.append($('#toast'))})});
$('#login-open').onclick=$('#dock-login').onclick=()=>state.session?studio():openAuth('login');
$('#search-form').onsubmit=e=>{e.preventDefault();state.search=$('#search-input').value.trim();state.visible=12;render();toMarket()};
$('#search-input').addEventListener('input',e=>{if(!e.target.value){state.search='';render()}});
$('#region-select').onchange=e=>{state.region=e.target.value;state.visible=12;render()};
$('#sort-select').onchange=e=>{state.sort=e.target.value;render()};
$('#load-more').onclick=()=>{state.visible+=12;render()};
$('#empty-action').onclick=()=>state.failed?loadPosts():!state.posts.length?(state.session?studio():openAuth('register')):clearFilters();
$('#order-form').elements.qty.addEventListener('input',total);
submit('#login-form','#auth-message',async f=>{const d=await send('/api/auth/login',Object.fromEntries(new FormData(f)));setSession(d.trader);f.reset();close('#auth-modal');toast('Umeingia.')});
submit('#register-form','#auth-message',async f=>{const data=Object.fromEntries(new FormData(f));state.registerData=data;const d=await send('/api/auth/request-otp',data);state.challenge=d.challengeId;f.hidden=true;$('#otp-form').hidden=false;$('#auth-modal-title').textContent='Thibitisha barua pepe';$('#auth-message').textContent=d.devPreviewCode?'Msimbo wa majaribio: '+d.devPreviewCode:'Msimbo umetumwa kwa '+data.email+'. Angalia inbox na spam.'});
submit('#otp-form','#auth-message',async f=>{const d=await send('/api/auth/verify-register',{...state.registerData,challengeId:state.challenge,otpCode:f.elements.otpCode.value});setSession(d.trader);close('#auth-modal');toast('Akaunti imefunguliwa. Karibu SOKO.')});
submit('#order-form','#order-message',async f=>{const data=Object.fromEntries(new FormData(f));data.qty=Number(data.qty);await send('/api/orders',data);close('#order-modal');toast('Oda imetumwa. Ifuatilie kwenye Oda zangu.')});
submit('#message-form','#message-status',async f=>{const p=state.selected;const c=await send('/api/conversations',{traderId:p.business.id,subject:'Ninaulizia bidhaa: '+p.productTitle});await send('/api/conversations/'+encodeURIComponent(c.conversation.id)+'/messages',{body:f.elements.body.value});close('#message-modal');toast('Ujumbe umetumwa.')});
}
function start(){$('#year').textContent=new Date().getFullYear();bind();refreshSession();loadPosts();setInterval(()=>{if(document.visibilityState==='visible')loadPosts()},90000)}
start();
})();
