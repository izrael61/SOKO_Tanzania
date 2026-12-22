import {
  REGIONS,CATEGORIES,esc,money,dateLabel,safeImage,api,getSession,setSession,
  getPosts,cartItems,saveCart,addToCart,cartCount,postBusiness,wishlistIds,toggleWishlist
} from './api.mjs';
import {mountStudio,initStudio} from './studio.mjs';

const root=document.getElementById('soko-app');
const photoMarket='https://images.unsplash.com/photo-1687422809617-a7d97879b3b0?auto=format&fit=crop&w=1300&q=85';
const photoShop='https://images.unsplash.com/photo-1687422808311-a776f467a468?auto=format&fit=crop&w=900&q=85';
let posts=[],currentUser=null,signupDraft=null,activeConversation='';
const icon=name=>{
 const paths={
  search:'<circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path>',
  cart:'<path d="M3 4h2l2.2 11.2h10.9L21 8H6"></path><circle cx="9" cy="20" r="1"></circle><circle cx="18" cy="20" r="1"></circle>',
  user:'<circle cx="12" cy="8" r="3.5"></circle><path d="M4 21c.7-4.1 3.4-6 8-6s7.3 1.9 8 6"></path>',
  heart:'<path d="M20.8 8.8c0 5.1-8.8 10.3-8.8 10.3S3.2 13.9 3.2 8.8A4.4 4.4 0 0 1 12 6.3a4.4 4.4 0 0 1 8.8 2.5Z"></path>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"></path>',
  shield:'<path d="M12 3 20 6v5c0 5-3.3 8.4-8 10-4.7-1.6-8-5-8-10V6l8-3Z"></path><path d="m8.5 12 2.2 2.2 4.8-5"></path>',
  truck:'<path d="M3 6h11v11H3zM14 10h4l3 3v4h-7z"></path><circle cx="7.5" cy="19" r="1.8"></circle><circle cx="17.5" cy="19" r="1.8"></circle>',
  message:'<path d="M4 5h16v12H9l-5 4V5Z"></path><path d="M8 9h8M8 13h5"></path>'
 };
 return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[name]||'')+'</svg>';
};
const routeName=()=>location.pathname.replace(/^\/rebuild\/?/,'').split('/').filter(Boolean)[0]||'home';
const routeParts=()=>location.pathname.replace(/^\/rebuild\/?/,'').split('/').filter(Boolean);
const url=(path='')=>'/rebuild'+(path?'/'+String(path).replace(/^\/+/, ''):'');
const statusLabel=value=>({'Oda Imetumwa Dukani':'Oda mpya','Inashughulikiwa':'Inashughulikiwa','Imetumwa':'Imetumwa','Imepokelewa':'Imepokelewa','Imeghairiwa':'Imeghairiwa'}[value]||value||'—');

function header(){
 const count=cartCount();
 return '<div class="announce"><div class="wrap"><span>Jukwaa la biashara la Tanzania · Biashara za ndani, nafasi moja</span><span>Bei wazi kwa TZS · <a href="'+url('help')+'">Msaada</a></span></div></div>'+
 '<header class="header"><div class="wrap"><div class="header-main">'+
 '<a class="brand" href="'+url()+'" aria-label="SOKO Tanzania mwanzo"><img src="/favicon.png" alt=""><span class="brand-text">SOKO<small>TANZANIA</small></span></a>'+
 '<form class="searchbar" id="global-search" role="search">'+icon('search')+'<input name="q" type="search" placeholder="Unatafuta bidhaa au duka gani?" aria-label="Tafuta bidhaa au duka"><button type="submit">Tafuta</button></form>'+
 '<div class="header-actions"><a class="header-action" href="'+url('account')+'">'+icon('user')+'<span>'+(currentUser?'Akaunti':'Ingia')+'</span></a><a class="header-action" href="'+url('cart')+'">'+icon('cart')+'<span>Kikapu</span>'+(count?'<b class="cart-count">'+count+'</b>':'')+'</a><button class="mobile-menu" data-menu aria-label="Fungua menyu">'+icon('menu')+'</button></div>'+
 '</div><nav class="primary-nav" id="primary-nav" aria-label="Urambazaji mkuu">'+
 '<a href="'+url()+'" '+(routeName()==='home'?'aria-current="page"':'')+'>Mwanzo</a>'+
 '<a href="'+url('shop')+'" '+(routeName()==='shop'?'aria-current="page"':'')+'>Nunua bidhaa</a>'+
 '<a href="'+url('stores')+'" '+(routeName()==='stores'?'aria-current="page"':'')+'>Maduka</a>'+
 '<a href="'+url('rfq')+'" '+(routeName()==='rfq'?'aria-current="page"':'')+'>Omba bei</a>'+
 '<a href="'+url('advertise')+'" '+(routeName()==='advertise'?'aria-current="page"':'')+'>Tangaza</a>'+
 '<a class="sell-link" href="'+url('account?mode=register')+'">Uza kwenye SOKO ↗</a></nav></div></header>';
}
function footer(){
 return '<footer class="footer"><div class="wrap"><div class="footer-grid">'+
 '<div><a class="brand" href="'+url()+'"><img src="/favicon.png" alt=""><span class="brand-text">SOKO<small>TANZANIA</small></span></a><p style="margin-top:14px;max-width:290px">Tunawakutanisha wanunuzi na wafanyabiashara wa Tanzania — kwa uwazi, urahisi na nafasi ya kukua.</p></div>'+
 '<div><h3>Nunua</h3><a href="'+url('shop')+'">Vinjari bidhaa</a><a href="'+url('stores')+'">Maduka</a><a href="'+url('rfq')+'">Omba bei ya jumla</a><a href="'+url('cart')+'">Kikapu changu</a></div>'+
 '<div><h3>Uza</h3><a href="'+url('account?mode=register')+'">Fungua akaunti ya biashara</a><a href="'+url('advertise')+'">Tangaza bidhaa</a><a href="'+url('studio')+'">Trader Studio</a><a href="'+url('account')+'">Akaunti yangu</a></div>'+
 '<div><h3>Msaada</h3><a href="tel:+255784700984">+255 784 700 984</a><a href="tel:+255759840867">+255 759 840 867</a><a href="mailto:support@soko-tanzania.com">support@soko-tanzania.com</a><a href="https://www.soko-tanzania.com/msaada#sheria">Faragha na masharti</a></div>'+
 '</div><div class="footer-bottom"><span>© '+new Date().getFullYear()+' SOKO Tanzania. Haki zote zimehifadhiwa.</span><span>Tanzania · TZS · Kiswahili / English</span></div></div></footer>';
}
function pageIntro(kicker,title,description){
 return '<section class="page-intro"><div class="wrap"><span class="eyebrow">'+kicker+'</span><h1>'+title+'</h1><p>'+description+'</p></div></section>';
}
function emptyState(title,body,action=''){
 return '<div class="empty-state"><h3>'+title+'</h3><p>'+body+'</p>'+(action||'')+'</div>';
}
function productCard(post){
 const business=postBusiness(post),image=safeImage(post.imageUrl||post.image_url||''),title=post.productTitle||post.product_title||'Bidhaa ya SOKO';
 const saved=currentUser&&wishlistIds().includes(String(post.id));
 return '<article class="product-card"><div class="product-media-wrap"><a class="product-image" href="'+url('product/'+encodeURIComponent(post.id))+'">'+(image?'<img loading="lazy" src="'+esc(image)+'" alt="'+esc(title)+'">':'<span class="image-fallback">Picha ya bidhaa<br>haijawekwa</span>')+'</a>'+(currentUser?'<button class="wish-button" type="button" data-wish="'+esc(post.id)+'" aria-pressed="'+Boolean(saved)+'" aria-label="'+(saved?'Ondoa kwenye vipendwa':'Hifadhi kwenye vipendwa')+'">'+(saved?'♥':'♡')+'</button>':'')+'</div><div class="product-content">'+
 '<span class="product-seller">'+esc(business.name)+' · '+esc(business.city||'Tanzania')+'</span><a class="product-name" href="'+url('product/'+encodeURIComponent(post.id))+'">'+esc(title)+'</a>'+
 '<div class="product-price">'+money(post.priceTzs||post.price_tzs)+'</div><div class="product-meta"><span>'+esc(post.unit||'Kipande')+'</span><span>Tanzania</span></div>'+
 '<button class="btn btn-outline btn-small add-button" type="button" data-add="'+esc(post.id)+'">+ Weka kikapuni</button></div></article>';
}
function productGrid(items){
 return items.length?'<div class="products-grid">'+items.map(productCard).join('')+'</div>':emptyState('Hakuna bidhaa zinazoonekana kwa sasa','Bidhaa zitaonekana hapa pindi wafanyabiashara watakapochapisha matangazo mapya.','<a class="btn btn-outline" href="'+url('rfq')+'">Omba bidhaa unayotafuta</a>');
}
async function homePage(){
 const latest=[...posts].sort((a,b)=>Date.parse(b.createdAt||0)-Date.parse(a.createdAt||0)).slice(0,8);
 return '<section class="hero"><div class="wrap hero-grid"><div class="hero-copy"><span class="pill"><span class="pill-dot"></span> JUKWAA LA BIASHARA LA TANZANIA</span>'+
 '<h1>Biashara za Tanzania.<br><em>Zikutanishe sehemu moja.</em></h1><p>Tafuta bidhaa, gundua maduka na wasiliana moja kwa moja na wafanyabiashara wa ndani. Kwa wanunuzi na wauzaji, kutoka mkoa mmoja hadi mwingine.</p>'+
 '<div class="hero-actions"><a class="btn btn-primary" href="'+url('shop')+'">Anza kununua →</a><a class="btn btn-outline" href="'+url('account?mode=register')+'">Fungua akaunti ya biashara</a></div>'+
 '<div class="hero-notes"><span><b></b> Bei kwa TZS</span><span><b></b> Maduka ya Tanzania</span><span><b></b> Wasiliana na muuzaji</span></div></div>'+
 '<div class="hero-visual"><div class="hero-main-photo"><img src="'+photoMarket+'" alt="Mfanyabiashara wa soko la matunda na mboga, Dar es Salaam" fetchpriority="high"></div><div class="hero-side-photo"><img src="'+photoShop+'" alt="Mfanyabiashara katika duka la rejareja nchini Tanzania" loading="lazy"></div><div class="hero-note-card"><strong>Tanzania</strong><span>Soko linaloanzia hapa nyumbani</span></div><div class="hero-stamp">Nunua.<br>Uza.<br>Kua.</div></div></div></section>'+
 '<section class="trust-strip"><div class="wrap trust-grid"><div class="trust-item"><span class="trust-icon">'+icon('shield')+'</span><div><strong>Uwazi wa biashara</strong><small>Maelezo ya duka na bei wazi</small></div></div><div class="trust-item"><span class="trust-icon">'+icon('message')+'</span><div><strong>Mawasiliano ya moja kwa moja</strong><small>Uliza muuzaji kabla ya kuagiza</small></div></div><div class="trust-item"><span class="trust-icon">'+icon('truck')+'</span><div><strong>Oda zinazofuatilika</strong><small>Fuatilia hali kupitia akaunti</small></div></div></div></section>'+
 '<section class="section"><div class="wrap"><div class="section-head"><div><span class="eyebrow">SOKO LA TANZANIA</span><h2>Bidhaa kutoka kwa wafanyabiashara wa ndani</h2><p>Gundua matangazo mapya. Linganisha maelezo na wasiliana na duka linalokufaa.</p></div><a class="text-link" href="'+url('shop')+'">Angalia bidhaa zote →</a></div>'+productGrid(latest)+'</div></section>'+
 '<section class="section" style="background:#f6f4ed"><div class="wrap"><div class="section-head"><div><span class="eyebrow">JINSI INAVYOFANYA KAZI</span><h2>Ununuzi unaoeleweka, hatua kwa hatua</h2><p>Jukwaa limejengwa kuunganisha wanunuzi na wauzaji — bila kufanya safari iwe ngumu.</p></div></div>'+
 '<div class="how-grid"><article class="how-card"><span class="num">01 / TAFTA</span><h3>Gundua bidhaa</h3><p>Tafuta bidhaa kwa jina, angalia bei, picha na eneo la duka.</p></article><article class="how-card"><span class="num">02 / LINGANISHA</span><h3>Wasiliana na duka</h3><p>Uliza maswali au tuma ombi la bei, hasa unapohitaji kiasi kikubwa.</p></article><article class="how-card"><span class="num">03 / FUATILIA</span><h3>Simamia oda</h3><p>Oda na mazungumzo yako yanabaki ndani ya akaunti yako ya SOKO.</p></article></div></div></section>'+
 '<section class="section"><div class="wrap"><div class="seller-band"><div class="seller-copy"><span class="eyebrow" style="color:#c9dba9">KWA WAFANYABIASHARA</span><h2>Biashara yako inastahili kufika mbali zaidi.</h2><p>Onyesha bidhaa zako, pokea oda na simamia stoo, mauzo, wateja na fedha kupitia Trader Studio.</p><div class="hero-actions"><a class="btn btn-secondary" href="'+url('account?mode=register')+'">Anza kuuza kwenye SOKO</a><a class="btn btn-outline" style="color:white;border-color:#789488" href="'+url('account')+'">Ingia kwenye akaunti</a></div></div><img src="'+photoShop+'" alt="Duka la mfanyabiashara wa ndani" loading="lazy"></div></div></section>';
}
async function shopPage(){
 const params=new URLSearchParams(location.search),initialQuery=params.get('q')||'',initialCategory=params.get('category')||'';
 return pageIntro('SOKO / BIDHAA','Tafuta bidhaa inayokufaa','Vinjari bidhaa zilizochapishwa na wafanyabiashara wa Tanzania. Makundi na vichujio vyote viko hapa sokoni.')+
 '<section class="section" style="padding-top:20px"><div class="wrap"><form id="shop-search" class="searchbar"><input name="q" type="search" value="'+esc(initialQuery)+'" placeholder="Tafuta bidhaa, duka au maelezo..." aria-label="Tafuta bidhaa"><button type="submit">Tafuta</button></form>'+
 '<div class="shop-filterbar" id="category-filters"><button class="filter-chip" data-category="" aria-pressed="'+(!initialCategory)+'">Makundi yote</button>'+CATEGORIES.map(c=>'<button class="filter-chip" data-category="'+esc(c)+'" aria-pressed="'+(c===initialCategory)+'">'+esc(c)+'</button>').join('')+'</div>'+
 '<div class="shop-layout"><aside class="filter-panel surface"><h3>Chuja matokeo</h3><label class="field"><span>Mkoa</span><select id="region-filter"><option value="">Mikoa yote</option>'+REGIONS.map(r=>'<option>'+esc(r)+'</option>').join('')+'</select></label><label class="field"><span>Bei kuanzia (TZS)</span><input id="min-price" type="number" min="0" placeholder="0"></label><label class="field"><span>Bei hadi (TZS)</span><input id="max-price" type="number" min="0" placeholder="Bila kikomo"></label><button class="btn btn-outline btn-block" type="button" id="clear-filters">Ondoa vichujio</button></aside>'+
 '<div><div class="shop-toolbar"><strong id="results-count">Bidhaa '+posts.length+'</strong><select id="sort-products" class="input" style="width:auto"><option value="new">Mpya zaidi</option><option value="cheap">Bei ya chini</option><option value="expensive">Bei ya juu</option></select></div><div id="shop-results">'+productGrid(posts)+'</div></div></div></div></section>';
}
async function storesPage(storeId){
 const map=new Map();
 for(const post of posts){const b=postBusiness(post),id=b.id||post.businessId;if(!id)continue;if(!map.has(id))map.set(id,{...b,products:[]});map.get(id).products.push(post);}
 const all=[...map.values()];
 if(storeId){
  const store=all.find(x=>String(x.id)===decodeURIComponent(storeId));
  if(!store)return pageIntro('SOKO / DUKA','Duka halipatikani','Duka hili halina bidhaa zinazoonekana kwa sasa.')+'<div class="wrap section">'+emptyState('Duka halipo','Rudi kwenye maduka yote.','<a class="btn btn-primary" href="'+url('stores')+'">Maduka yote</a>')+'</div>';
  return pageIntro('SOKO / DUKA',esc(store.name),'Bidhaa na matangazo kutoka kwenye duka hili.')+'<section class="section"><div class="wrap">'+productGrid(store.products)+'</div></section>';
 }
 const cards=all.map(s=>'<a class="surface store-card" href="'+url('stores/'+encodeURIComponent(s.id))+'"><span class="store-avatar">'+(safeImage(s.logoUrl)?'<img src="'+esc(safeImage(s.logoUrl))+'" alt="">':esc(String(s.name||'S').slice(0,1).toUpperCase()))+'</span><span><h3>'+esc(s.name)+'</h3><p>'+esc(s.city||'Tanzania')+' · Bidhaa '+s.products.length+'</p></span></a>').join('');
 return pageIntro('SOKO / MADUKA','Kutana na wafanyabiashara','Gundua maduka yanayochapisha bidhaa zao kwenye SOKO Tanzania.')+'<section class="section"><div class="wrap"><div class="store-grid">'+(cards||emptyState('Maduka yataonekana hapa','Wafanyabiashara wakichapisha matangazo, maduka yao yataonekana hapa.'))+'</div></div></section>';
}
async function productPage(id){
 const post=posts.find(p=>String(p.id)===decodeURIComponent(id||''));
 if(!post)return pageIntro('SOKO / BIDHAA','Bidhaa haipatikani','Huenda tangazo limeisha muda au limeondolewa.')+'<div class="wrap section">'+emptyState('Bidhaa haipo hewani','Chagua bidhaa nyingine kutoka sokoni.','<a class="btn btn-primary" href="'+url('shop')+'">Vinjari bidhaa</a>')+'</div>';
 const business=postBusiness(post),image=safeImage(post.imageUrl||post.image_url||'');
 let comments=[];try{comments=(await api('/api/posts/'+encodeURIComponent(post.id)+'/comments')).comments||[];}catch{}
 const saved=currentUser&&wishlistIds().includes(String(post.id));
 return '<div class="wrap"><div class="breadcrumbs"><a href="'+url()+'">Mwanzo</a> / <a href="'+url('shop')+'">Bidhaa</a> / '+esc(post.productTitle)+'</div><section class="product-detail"><div class="product-detail-image">'+(image?'<img src="'+esc(image)+'" alt="'+esc(post.productTitle)+'">':'<div class="image-fallback">Picha ya bidhaa haijawekwa</div>')+'</div><div class="product-detail-copy"><span class="eyebrow">BIDHAA YA SOKO TANZANIA</span><h1>'+esc(post.productTitle)+'</h1><div class="detail-price">'+money(post.priceTzs)+'</div><p>'+esc(post.caption||'Muuzaji hajaongeza maelezo zaidi.')+'</p>'+
 '<div class="product-social-row"><button class="btn btn-quiet" type="button" data-like="'+esc(post.id)+'" aria-pressed="false">♡ Penda ('+Number(post.likes||0)+')</button>'+(currentUser?'<button class="btn btn-outline" type="button" data-wish="'+esc(post.id)+'" aria-pressed="'+Boolean(saved)+'">'+(saved?'♥ Imehifadhiwa':'♡ Hifadhi')+'</button>':'')+'</div>'+
 '<div class="seller-summary"><span class="store-avatar">'+(safeImage(business.logoUrl)?'<img src="'+esc(safeImage(business.logoUrl))+'" alt="">':esc(String(business.name||'S').slice(0,1)))+'</span><div><strong>'+esc(business.name)+'</strong><small>'+esc(business.city||'Tanzania')+' · Muuzaji wa SOKO</small><a class="text-link" href="'+url('stores/'+encodeURIComponent(business.id))+'">Angalia duka →</a></div></div>'+
 '<div class="detail-actions"><button class="btn btn-primary" data-add="'+esc(post.id)+'">Weka kwenye kikapu</button><a class="btn btn-outline" href="'+url('stores/'+encodeURIComponent(business.id))+'">Tazama duka</a></div>'+
 '<form class="surface" id="ask-seller-form" style="padding:16px"><h3 style="font-size:15px;margin-bottom:10px">Uliza muuzaji</h3><input type="hidden" name="traderId" value="'+esc(business.id)+'"><input type="hidden" name="subject" value="Swali kuhusu '+esc(post.productTitle)+'"><label class="field"><span>Ujumbe wako</span><textarea name="body" required placeholder="Habari, naomba maelezo zaidi kuhusu bidhaa hii..."></textarea></label><button class="btn btn-outline" type="submit" style="margin-top:10px">Tuma ujumbe</button><p class="form-message"></p></form></div></section>'+
 '<section class="section product-comments"><div class="section-head"><div><span class="eyebrow">JUMUIYA YA SOKO</span><h2>Maswali na maoni</h2><p>Maoni yanahusiana na tangazo hili. Weka ujumbe wenye heshima na taarifa za kweli.</p></div></div><div class="surface" style="padding:18px"><div class="comment-list">'+(comments.length?comments.map(c=>'<article class="comment"><strong>'+esc(c.author)+'</strong><p>'+esc(c.text)+'</p><small>'+dateLabel(c.created_at)+'</small></article>').join(''):emptyState('Bado hakuna maoni','Kuwa wa kwanza kuuliza au kutoa maoni kuhusu bidhaa hii.'))+'</div><form id="comment-form" style="margin-top:16px"><label class="field"><span>Andika maoni au swali lako</span><textarea name="text" required maxlength="2000"></textarea></label><button class="btn btn-primary" style="margin-top:10px">Tuma maoni</button><p class="form-message"></p></form></div></section><p style="font-size:10px;margin-bottom:30px;color:#718078">Bei na taarifa za bidhaa hutolewa na muuzaji. Thibitisha upatikanaji, usafirishaji na masharti kabla ya kukamilisha makubaliano.</p></div>';
}
async function cartPage(){
 const items=cartItems().map(x=>({...x,post:posts.find(p=>String(p.id)===String(x.id))})).filter(x=>x.post);
 const total=items.reduce((sum,x)=>sum+Number(x.post.priceTzs||0)*Number(x.qty),0);
 return pageIntro('SOKO / KIKAPU','Orodha yako ya ununuzi','Pitia bidhaa ulizochagua. Oda hutumwa kwa wauzaji husika, kisha utafuatilia majibu ndani ya akaunti.')+
 '<section class="section"><div class="wrap">'+(items.length?'<div class="cart-layout"><div class="surface">'+items.map(x=>'<div class="cart-line"><a href="'+url('product/'+encodeURIComponent(x.id))+'">'+(safeImage(x.post.imageUrl)?'<img src="'+esc(safeImage(x.post.imageUrl))+'" alt="">':'<div class="store-avatar">S</div>')+'</a><div><strong>'+esc(x.post.productTitle)+'</strong><small style="display:block;color:#7b8980;font-size:10px">'+esc(postBusiness(x.post).name)+' · '+money(x.post.priceTzs)+'</small><div class="qty-control"><button type="button" data-qty="'+esc(x.id)+'" data-change="-1">−</button><strong>'+x.qty+'</strong><button type="button" data-qty="'+esc(x.id)+'" data-change="1">+</button></div></div><div><strong>'+money(Number(x.post.priceTzs)*x.qty)+'</strong><button class="btn btn-danger btn-small" type="button" data-remove="'+esc(x.id)+'" style="display:block;margin-top:7px">Ondoa</button></div></div>').join('')+'</div>'+
 '<aside class="surface cart-summary"><h3>Muhtasari wa oda</h3><p>Bidhaa '+items.length+'</p><div class="total">'+money(total)+'</div><form id="cart-order-form"><label class="field"><span>Jina la mpokeaji</span><input name="buyerName" value="'+esc(currentUser?.name||'')+'" required></label><label class="field"><span>Namba ya simu</span><input name="buyerPhone" value="'+esc(currentUser?.phone||'')+'" required placeholder="07XXXXXXXX"></label><label class="field"><span>Mkoa / eneo la kupokea</span><input name="destination" value="'+esc(currentUser?.country||'')+'" required placeholder="Mfano: Dodoma, Dodoma mjini"></label><button class="btn btn-primary btn-block" type="submit">Tuma oda kwa wauzaji</button><p class="form-message"></p></form><small style="display:block;margin-top:10px;font-size:10px">Hii ni oda ya bidhaa, si malipo ya mtandaoni. Muuzaji atakuthibitishia upatikanaji na utaratibu wa malipo.</small></aside></div>':emptyState('Kikapu chako bado kiko tupu','Anza kwa kutafuta bidhaa kutoka kwenye maduka ya Tanzania.','<a class="btn btn-primary" href="'+url('shop')+'">Vinjari bidhaa</a>'))+'</div></section>';
}
function authPanel(mode='login'){
 if(mode==='otp')return '<div class="auth-wrap"><section class="auth-aside"><span class="pill">UTHIBITISHO WA AKAUNTI</span><h2>Hatua moja ya mwisho.</h2><p>Tumetuma namba ya uthibitisho kwenye barua pepe yako. Ingiza namba hiyo ili kufungua akaunti.</p></section><section class="surface auth-panel"><h2>Thibitisha barua pepe</h2><p>Weka namba ya OTP ya tarakimu sita.</p><form id="otp-form" style="margin-top:18px"><label class="field"><span>Namba ya OTP</span><input name="otpCode" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" required placeholder="123456"></label><button class="btn btn-primary btn-block" style="margin-top:16px">Thibitisha na fungua akaunti</button><p class="form-message"></p></form></section></div>';
 const register=mode==='register';
 return '<div class="auth-wrap"><section class="auth-aside"><span class="pill">SOKO TANZANIA</span><h2>'+(register?'Biashara yako inaanza hapa.':'Karibu tena sokoni.')+'</h2><p>'+(register?'Fungua akaunti moja ya SOKO kwa ununuzi, mawasiliano na usimamizi wa biashara yako.':'Ingia ili ufuatilie oda, mazungumzo na biashara yako sehemu moja.')+'</p><div style="margin-top:26px;color:#dbe8dc;font-size:11px">Akaunti salama · Oda zinazofuatilika · Trader Studio kwa wauzaji</div></section>'+
 '<section class="surface auth-panel"><h2>'+(register?'Fungua akaunti':'Ingia kwenye SOKO')+'</h2><p>'+(register?'Tumia taarifa sahihi ili tuweze kukutambua na kukutumia OTP.':'Tumia barua pepe au simu yako ya Tanzania.')+'</p><div class="auth-tabs"><a class="btn '+(!register?'btn-primary':'btn-quiet')+'" href="'+url('account')+'">Ingia</a><a class="btn '+(register?'btn-primary':'btn-quiet')+'" href="'+url('account?mode=register')+'">Jisajili</a></div>'+
 (register?'<form id="register-form"><div class="form-grid"><label class="field full"><span>Jina la biashara / jina lako</span><input name="name" required minlength="3" maxlength="80" autocomplete="organization"></label><label class="field"><span>Barua pepe</span><input name="email" type="email" required autocomplete="email"></label><label class="field"><span>Simu ya Tanzania</span><input name="phone" type="tel" required placeholder="07XXXXXXXX" autocomplete="tel"></label><label class="field"><span>Mkoa</span><select name="country" required><option value="">Chagua mkoa</option>'+REGIONS.map(r=>'<option>'+esc(r)+'</option>').join('')+'</select></label><label class="field"><span>Sekta ya biashara</span><select name="industry" required><option value="">Chagua sekta</option>'+CATEGORIES.map(c=>'<option>'+esc(c)+'</option>').join('')+'</select></label><label class="field"><span>Aina ya akaunti</span><select name="accountType"><option value="customer">Mnunuzi</option><option value="retailer">Muuzaji wa rejareja</option><option value="wholesaler">Muuzaji wa jumla</option></select></label><label class="field"><span>Nywila</span><div class="password-field"><input name="password" type="password" required minlength="8" autocomplete="new-password"><button type="button" data-toggle-password>Onyesha</button></div><small>Angalau herufi 8, herufi kubwa, ndogo na namba.</small></label></div><button class="btn btn-primary btn-block" style="margin-top:17px">Tuma OTP ya barua pepe</button><p class="form-message"></p></form>':
 '<form id="login-form"><div class="form-grid"><label class="field full"><span>Barua pepe au simu</span><input name="identifier" required autocomplete="username" placeholder="barua pepe au 07XXXXXXXX"></label><label class="field full"><span>Nywila</span><div class="password-field"><input name="password" type="password" required autocomplete="current-password"><button type="button" data-toggle-password>Onyesha</button></div></label></div><button class="btn btn-primary btn-block" style="margin-top:17px">Ingia</button><p class="form-message"></p></form>')+'</section></div>';
}
async function accountPage(){
 currentUser=await getSession(true);
 if(!currentUser)return authPanel(new URLSearchParams(location.search).get('mode')==='register'?'register':'login');
 let orders=[],conversations=[];
 try{const [o,c]=await Promise.all([api('/api/orders'),api('/api/conversations')]);orders=o.orders||[];conversations=c.conversations||[];}catch{}
 const isSeller=['retailer','wholesaler'].includes(currentUser.accountType);
 const orderRows=orders.map(o=>'<div class="record-row"><div><strong>'+esc(o.title)+'</strong><small>'+esc(o.id)+' · '+dateLabel(o.created_at)+'</small></div><div style="text-align:right"><strong>'+money(o.total_tzs)+'</strong><small>'+esc(statusLabel(o.status))+'</small></div></div>').join('');
 const chats=conversations.map(c=>'<a class="record-row" href="'+url('messages/'+encodeURIComponent(c.id))+'"><span><strong>'+esc(c.subject||'Mazungumzo ya SOKO')+'</strong><small>'+esc(c.customer_name||c.trader_name||'Mteja')+'</small></span><span class="text-link">Fungua →</span></a>').join('');
 return '<div class="wrap"><div class="account-head"><div><span class="eyebrow">AKAUNTI YANGU</span><h1 style="font-size:31px">'+esc(currentUser.name)+'</h1><p>'+esc(currentUser.email||currentUser.phone)+' · '+esc(currentUser.accountType)+'</p></div><button class="btn btn-outline" data-logout>Toka</button></div>'+
 '<div class="account-grid"><nav class="surface account-nav"><a class="active" href="'+url('account')+'">Muhtasari</a><a href="#orders">Oda zangu</a><a href="#messages">Mazungumzo</a><a href="'+url('wishlist')+'">Vipendwa</a><a href="'+url('advertise')+'">Tangaza bidhaa</a>'+(isSeller?'<a href="'+url('studio')+'">Trader Studio</a><a href="'+url('rfq')+'">Ombi la jumla</a>':'')+'</nav><div>'+
 '<section class="surface account-panel"><h2 style="font-size:21px">Karibu kwenye SOKO</h2><p style="margin:7px 0 16px">Oda zako na mawasiliano yako yanapatikana hapa.</p><div class="how-grid"><div class="how-card"><span class="num">AKAUNTI</span><h3>'+esc(currentUser.accountType)+'</h3><p>'+esc(currentUser.phone||'Simu haijawekwa')+'</p></div><div class="how-card"><span class="num">USALAMA</span><h3>Imelindwa</h3><p>Sehemu binafsi zinafunguliwa baada ya kuingia.</p></div><div class="how-card"><span class="num">ENEO</span><h3>Tanzania</h3><p>Bei zinaonyeshwa kwa Shilingi za Tanzania.</p></div></div></section>'+
 '<section class="surface account-panel" id="orders" style="margin-top:15px"><h2 style="font-size:19px;margin-bottom:13px">Oda zangu</h2><div class="record-list">'+(orderRows||emptyState('Bado hakuna oda','Bidhaa utakazoagiza zitaonekana hapa.'))+'</div></section>'+
 '<section class="surface account-panel" id="messages" style="margin-top:15px"><h2 style="font-size:19px;margin-bottom:13px">Mazungumzo</h2><div class="record-list">'+(chats||emptyState('Hakuna mazungumzo bado','Fungua bidhaa na utume swali kwa muuzaji.'))+'</div></section>'+
 (isSeller?'<section class="seller-band" style="margin-top:15px"><div class="seller-copy"><span class="eyebrow" style="color:#c9dba9">BIASHARA YAKO</span><h2>Fungua Trader Studio.</h2><p>Simamia bidhaa, stoo, mauzo, wateja, fedha na oda kutoka sehemu moja.</p><a class="btn btn-secondary" href="'+url('studio')+'">Fungua Trader Studio →</a></div><img src="'+photoShop+'" alt="Duka la mfanyabiashara" loading="lazy"></section>':'')+'</div></div></div>';
}
async function wishlistPage(){
 if(!await getSession())return pageIntro('AKAUNTI / VIPENDWA','Hifadhi bidhaa unazopenda','Ingia ili uweze kuhifadhi orodha yako ya bidhaa.')+'<div class="wrap section">'+emptyState('Ingia ili kuona vipendwa','Orodha ya bidhaa ulizohifadhi itaonekana ndani ya akaunti yako.','<a class="btn btn-primary" href="'+url('account')+'">Ingia</a>')+'</div>';
 const saved=new Set(wishlistIds()),items=posts.filter(p=>saved.has(String(p.id)));
 return pageIntro('AKAUNTI / ORODHA YANGU','Bidhaa ulizohifadhi','Rudi kwenye bidhaa ulizoweka kwenye orodha yako ya vipendwa.')+'<section class="section"><div class="wrap">'+productGrid(items)+'</div></section>';
}
async function advertisePage(){
 const trader=await getSession();let subs={subscriptions:[],slots:[],availableImageSlots:0,availableVideoSlots:0};
 if(trader){try{subs=await api('/api/advertising/subscriptions');}catch(error){return pageIntro('SOKO / MATANGAZO','Kituo cha matangazo','Simamia usajili na uchapishe bidhaa zako.')+'<div class="wrap section">'+emptyState('Taarifa za matangazo hazijapatikana',esc(error.message),'<a class="btn btn-outline" href="'+url('account')+'">Akaunti yangu</a>')+'</div>';}}
 const isSeller=trader&&['retailer','wholesaler'].includes(String(trader.accountType||'').toLowerCase()),paymentRef=localStorage.getItem('soko:adPayment')||'';
 const plans=[['IMAGE_MONTHLY','Picha','5,000','Tangazo moja la picha','Linaonekana sokoni na kwenye duka lako.'],['VIDEO_MONTHLY','Video','30,000','Video moja ya hadi dakika 1','Inacheza kwenye ukurasa wa bidhaa.'],['COMBO_MONTHLY','Picha + Video','35,000','Picha moja na video moja','Njia ya kuonyesha bidhaa kwa picha na video.']];
 const activeSlots=(subs.slots||[]).filter(x=>x.status==='AVAILABLE');
 const slotNotice=isSeller?'<div class="notice">Nafasi zilizobaki: picha <strong>'+Number(subs.availableImageSlots||0)+'</strong> · video <strong>'+Number(subs.availableVideoSlots||0)+'</strong>. Kila nafasi hutumika kwa tangazo moja kwa mwezi mmoja.</div>':trader?'<div class="notice error">Akaunti hii si ya muuzaji. Tumia akaunti ya retailer/wholesaler ili kuchapisha matangazo.</div>':'<div class="notice">Unaweza kuona vifurushi hapa. Ingia au fungua akaunti ya biashara ili kununua na kuchapisha tangazo.</div>';
 const planHtml=plans.map(p=>'<article class="ad-plan surface"><span class="eyebrow">'+p[1]+'</span><h3>'+p[3]+'</h3><div class="ad-price">TSh '+p[2]+'</div><p>'+p[4]+'</p><span class="ad-period">Mwezi 1 · Malipo kupitia Snippe</span><button class="btn '+(p[0]==='COMBO_MONTHLY'?'btn-primary':'btn-outline')+' btn-block" type="button" data-buy="'+p[0]+'" '+(!isSeller?'disabled':'')+'>Nunua kifurushi</button></article>').join('');
 const paymentHtml=paymentRef?'<div class="surface ad-payment-status" id="ad-payment-status"><strong>Rejea ya malipo: '+esc(paymentRef)+'</strong><p>Thibitisha hali ya malipo baada ya kukamilisha kwenye Snippe.</p><button class="btn btn-outline btn-small" type="button" data-check-payment="'+esc(paymentRef)+'">Angalia hali ya malipo</button><p class="form-message"></p></div>':'';
 const subsHtml=(subs.subscriptions||[]).map(x=>'<div class="record-row"><div><strong>'+esc(x.name||x.packageId)+'</strong><small>'+dateLabel(x.startsAt)+' — inaisha '+dateLabel(x.expiresAt)+'</small></div><span class="status-pill">'+esc(x.status)+'</span></div>').join('');
 const slotOptions=activeSlots.map(x=>'<option value="'+esc(x.mediaType)+'">'+(x.mediaType==='image'?'Picha':'Video')+' · Inaisha '+dateLabel(x.expiresAt)+'</option>').join('');
 const formHtml=isSeller&&activeSlots.length?'<section class="surface ad-form-panel"><div class="section-head"><div><span class="eyebrow">CHAPISHA BIDHAA</span><h2>Weka tangazo lako</h2><p>Chagua nafasi ya usajili iliyopo. Picha/video hutumwa kwenye hifadhi ya SOKO.</p></div></div><form id="advertise-form"><div class="form-grid"><label class="field"><span>Nafasi ya usajili</span><select name="mediaType" required>'+slotOptions+'</select></label><label class="field"><span>Faili la tangazo</span><input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" required><small>Picha hadi 8MB · video hadi 10MB</small></label><label class="field"><span>Jina la bidhaa</span><input name="productTitle" maxlength="120" required></label><label class="field"><span>Kundi</span><select name="category" required><option value="">Chagua kundi</option>'+CATEGORIES.map(c=>'<option>'+esc(c)+'</option>').join('')+'</select></label><label class="field"><span>Bei (TZS)</span><input name="priceTzs" type="number" min="500" max="1000000000" required></label><label class="field"><span>Kipimo</span><input name="unit" maxlength="60" value="Kipande 1 / Huduma" required></label><label class="field full"><span>Maelezo ya bidhaa</span><textarea name="caption" maxlength="2000" required></textarea></label><label class="field full"><span><input name="allowWholesale" type="checkbox" style="width:auto;min-height:auto;margin-right:8px"> Ruhusu oda za jumla</span></label><label class="field"><span>Kiasi cha chini cha oda ya jumla</span><input name="minimumOrderQty" type="number" min="1" max="1000000" step="1" value="1"></label><label class="field"><span>Ongezeko la oda</span><input name="quantityIncrement" type="number" min="1" max="1000000" step="1" value="1"></label><div class="field full"><button class="btn btn-primary" type="submit">Chapisha tangazo</button><p class="form-message"></p></div></div></form><div id="ad-preview" class="ad-preview"><span class="eyebrow">MUONEKANO WA TANGAZO</span><p>Chagua faili na jaza maelezo ili kuanza.</p></div></section>':isSeller?'<section class="surface ad-form-panel">'+emptyState('Hakuna nafasi ya matangazo iliyobaki','Nunua kifurushi cha picha, video au combo ili uchapishe tangazo lako.')+'</section>':'';
 return pageIntro('SOKO / MATANGAZO','Kituo cha matangazo','Onyesha bidhaa zako kwa wanunuzi wa Tanzania. Usajili ni wa mwezi mmoja; kila picha au video hutumia nafasi moja.')+'<section class="section"><div class="wrap">'+slotNotice+paymentHtml+'<div class="ad-plans">'+planHtml+'</div>'+(subsHtml?'<section class="surface ad-form-panel"><div class="section-head"><div><span class="eyebrow">USAJILI WAKO</span><h2>Vifurushi vinavyoendelea</h2></div></div><div class="record-list">'+subsHtml+'</div></section>':'')+formHtml+'</div></section>';
}
async function checkAdPayment(ref,button,toastFn){
 const message=button?.parentElement?.querySelector('.form-message')||document.querySelector('#ad-payment-status .form-message');
 try{if(button)button.disabled=true;const data=await api('/api/payments/'+encodeURIComponent(ref)),payment=data.payment||{};
  if(payment.status==='SUCCESS'&&payment.subscription){localStorage.removeItem('soko:adPayment');await getSession(true);toastFn('Malipo yamethibitishwa. Nafasi zako za tangazo zimewezeshwa.');await render();return;}
  if(payment.status==='AMOUNT_MISMATCH'){if(message)message.textContent='Malipo yamepokelewa lakini kiasi kinahitaji ukaguzi wa SOKO. Rejea: '+ref;return;}
  if(['FAILED','CANCELLED'].includes(payment.status)){localStorage.removeItem('soko:adPayment');if(message)message.textContent='Malipo hayajakamilika. Unaweza kujaribu tena. Rejea: '+ref;return;}
  if(message)message.textContent='Malipo bado yanasubiri uthibitisho wa Snippe. Jaribu kuangalia tena baada ya muda mfupi.';
 }catch(error){if(message)message.textContent=error.message;}finally{if(button&&button.isConnected)button.disabled=false;}
}
function fileAsDataUrl(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result||''));r.onerror=()=>reject(new Error('Faili halikuweza kusomwa. Jaribu faili jingine.'));r.readAsDataURL(file);});}
async function messagesPage(id){
 if(!await getSession())return '<div class="wrap section">'+emptyState('Ingia kwanza','Mazungumzo ni sehemu binafsi ya akaunti yako.','<a class="btn btn-primary" href="'+url('account')+'">Ingia</a>')+'</div>';
 activeConversation=decodeURIComponent(id||'');
 const data=await api('/api/conversations/'+encodeURIComponent(activeConversation)+'/messages');
 return pageIntro('AKAUNTI / UJUMBE','Mazungumzo yako','Wasiliana na muuzaji au mnunuzi ndani ya SOKO.')+'<section class="section"><div class="wrap surface" style="padding:18px"><div class="record-list">'+(data.messages||[]).map(m=>'<div class="record-row"><div><p>'+esc(m.body)+'</p><small>'+dateLabel(m.created_at)+'</small></div></div>').join('')+'</div><form id="message-form" style="margin-top:16px"><label class="field"><span>Ujumbe mpya</span><textarea name="body" required></textarea></label><button class="btn btn-primary" style="margin-top:10px">Tuma ujumbe</button><p class="form-message"></p></form></div></section>';
}
async function rfqPage(){
 currentUser=await getSession();
 if(!currentUser)return pageIntro('SOKO / OMBA BEI','Tafuta bidhaa kwa kiasi unachohitaji','Weka ombi moja, pokea nukuu kutoka kwa wauzaji wa SOKO.')+'<div class="wrap section">'+emptyState('Ingia ili kuendelea','Ombi la bei linahitaji akaunti ili uweze kuona nukuu na kufuatilia mazungumzo.','<a class="btn btn-primary" href="'+url('account')+'">Ingia / Jisajili</a>')+'</div>';
 let requests=[],quotes=[];
 try{const r=await api('/api/rfqs'+(currentUser.accountType==='customer'?'?mine=1':''));requests=r.requests||[];const q=await api('/api/my/rfq-quotes');quotes=q.quotes||[];}catch{}
 const own=currentUser.accountType==='customer'?requests:quotes;
 return pageIntro('SOKO / UNUNUZI WA JUMLA','Omba bei kutoka kwa wauzaji','Unahitaji bidhaa kwa kiasi kikubwa? Tuma maelezo ya bidhaa na eneo lako ili wauzaji waweze kukutumia nukuu.')+
 '<section class="section"><div class="wrap shop-layout"><form class="surface" id="rfq-form" style="padding:18px"><h3>Unda ombi jipya</h3><div class="form-grid" style="margin-top:14px"><label class="field full"><span>Jina la bidhaa</span><input name="productName" required></label><label class="field"><span>Kundi</span><select name="category" required><option value="">Chagua kundi</option>'+CATEGORIES.map(c=>'<option>'+esc(c)+'</option>').join('')+'</select></label><label class="field"><span>Kiasi</span><input name="quantity" type="number" min="1" max="10000" required></label><label class="field"><span>Kipimo</span><input name="unit" value="piece" required></label><label class="field"><span>Mkoa wa kupokea</span><select name="destinationRegion" required><option value="">Chagua mkoa</option>'+REGIONS.map(r=>'<option>'+esc(r)+'</option>').join('')+'</select></label><label class="field"><span>Wilaya / eneo</span><input name="destinationDistrict"></label><label class="field"><span>Bajeti unayolenga (TZS)</span><input name="targetPriceTzs" type="number" min="1"></label><label class="field full"><span>Maelezo / ubora unaohitaji</span><textarea name="specifications"></textarea></label><button class="btn btn-primary">Tuma ombi la bei</button></div><p class="form-message"></p></form>'+
 '<div class="surface" style="padding:18px"><h3>Maombi yako / Nukuu ulizotuma</h3>'+(own.length?own.map(x=>'<div class="rfq-card"><strong>'+esc(x.product_name||x.productName||x.post_title)+'</strong><p>'+esc(x.destination_region||'')+' · '+esc(x.quantity||'')+' '+esc(x.unit||'')+'</p><span class="status-pill">'+esc(x.status||x.rfq_status||'pending')+'</span></div>').join(''):emptyState('Bado hakuna rekodi','Ombi lako na nukuu ulizotuma zitaonekana hapa.'))+
 (['retailer','wholesaler'].includes(currentUser.accountType)?'<p style="font-size:11px;margin-top:12px">Wauzaji wanaweza kuvinjari maombi na kutuma bei kupitia bidhaa zao zilizo wazi kwa mauzo ya jumla.</p><a class="btn btn-outline" href="'+url('studio?tab=wholesale')+'">Fungua sehemu ya jumla</a>':'')+'</div></div></section>';
}
async function helpPage(){
 return pageIntro('SOKO / MSAADA','Tuko hapa kusaidia','Maswali kuhusu oda, akaunti au kutumia SOKO? Wasiliana nasi.')+'<section class="section"><div class="wrap how-grid"><article class="how-card"><span class="num">SIMU</span><h3>+255 784 700 984</h3><p>Wasiliana na timu ya SOKO kwa msaada.</p><a class="text-link" href="tel:+255784700984">Piga simu →</a></article><article class="how-card"><span class="num">BARUA PEPE</span><h3>Support ya SOKO</h3><p>Tuandikie ukiwa na swali kuhusu akaunti au huduma.</p><a class="text-link" href="mailto:support@soko-tanzania.com">support@soko-tanzania.com →</a></article><article class="how-card"><span class="num">ANWANI</span><h3>Dodoma</h3><p>Atiman Inn Building, ghorofa ya 1, Mpwapwa Road / Jamhuri Street.</p></article></div></section>';
}
function toast(message,error=false){
 const region=document.getElementById('toast-region');if(!region)return;
 region.innerHTML='<div class="toast'+(error?' error':'')+'" role="status">'+esc(message)+'</div>';
 clearTimeout(toast.timer);toast.timer=setTimeout(()=>region.innerHTML='',3500);
}
function activateShopFilters(){
 const results=document.getElementById('shop-results');if(!results)return;
 let category=new URLSearchParams(location.search).get('category')||'';
 const form=document.getElementById('shop-search'),region=document.getElementById('region-filter'),min=document.getElementById('min-price'),max=document.getElementById('max-price'),sort=document.getElementById('sort-products');
 const draw=()=>{
  const term=form.elements.q.value.trim().toLowerCase();
  let list=posts.filter(p=>{const b=postBusiness(p);const locationText=b.city||b.country||'';
   return (!term||[p.productTitle,p.caption,b.name,locationText].join(' ').toLowerCase().includes(term))&&(!category||p.category===category)&&(!region.value||locationText===region.value)&&(!min.value||Number(p.priceTzs)>=Number(min.value))&&(!max.value||Number(p.priceTzs)<=Number(max.value));
  });
  if(sort.value==='cheap')list.sort((a,b)=>a.priceTzs-b.priceTzs);if(sort.value==='expensive')list.sort((a,b)=>b.priceTzs-a.priceTzs);
  document.getElementById('results-count').textContent='Bidhaa '+list.length;results.innerHTML=productGrid(list);
  document.querySelectorAll('[data-category]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.category===category));
 };
 document.querySelectorAll('[data-category]').forEach(b=>b.addEventListener('click',()=>{category=b.dataset.category;draw()}));
 [region,min,max,sort].forEach(el=>el.addEventListener('input',draw));
 document.getElementById('clear-filters').addEventListener('click',()=>{category='';region.value='';min.value='';max.value='';draw()});
 form.addEventListener('submit',e=>{e.preventDefault();const q=form.elements.q.value.trim();location.href=url('shop')+(q?'?q='+encodeURIComponent(q):'')});
 draw();
}
async function render(){
 currentUser=await getSession();
 let content='';const parts=location.pathname.replace(/^\/rebuild\/?/,'').split('/').filter(Boolean),route=parts[0]||'home';
 try{
  if(route==='home')content=await homePage();
  else if(route==='shop')content=await shopPage();
  else if(route==='stores')content=await storesPage(parts[1]);
  else if(route==='product')content=await productPage(parts[1]);
  else if(route==='cart')content=await cartPage();
  else if(route==='account')content=await accountPage();
  else if(route==='wishlist')content=await wishlistPage();
  else if(route==='advertise')content=await advertisePage();
  else if(route==='messages')content=await messagesPage(parts[1]);
  else if(route==='rfq')content=await rfqPage();
  else if(route==='studio'){
   if(!currentUser||!['retailer','wholesaler'].includes(currentUser.accountType))content='<div class="wrap section">'+emptyState('Trader Studio inahitaji akaunti ya biashara','Ingia kwa akaunti ya retailer au wholesaler ili kusimamia biashara.','<a class="btn btn-primary" href="'+url('account')+'">Ingia kwenye SOKO</a>')+'</div>';
   else content=mountStudio(currentUser);
  } else if(route==='help')content=await helpPage();
  else content=await homePage();
 }catch(error){content='<div class="wrap section">'+emptyState('Ukurasa haujapakia',esc(error.message||'Jaribu tena.'),'<button class="btn btn-primary" onclick="location.reload()">Jaribu tena</button>')+'</div>';}
 root.innerHTML=header()+'<main id="main-content">'+content+'</main>'+footer()+'<div id="toast-region" aria-live="polite" aria-atomic="true"></div>';
 if(route==='shop')activateShopFilters();
 if(route==='advertise'){
  const form=document.getElementById('advertise-form');
  if(form)form.elements.file.addEventListener('change',()=>{
   const file=form.elements.file.files[0],preview=document.getElementById('ad-preview');if(!file||!preview)return;
   const reader=new FileReader();
   reader.onload=()=>{
    preview.replaceChildren();
    const label=document.createElement('span');label.className='eyebrow';label.textContent='MUONEKANO WA TANGAZO';preview.append(label);
    const frame=document.createElement('div');frame.className='ad-preview-card';
    const media=document.createElement(file.type.startsWith('video/')?'video':'img');media.src=String(reader.result||'');
    if(media.tagName==='VIDEO'){media.controls=true;media.muted=true;}else media.alt='Muonekano wa tangazo';
    frame.append(media);preview.append(frame);
    const title=document.createElement('strong');title.textContent=form.elements.productTitle.value||'Jina la bidhaa';preview.append(title);
    const p=document.createElement('p');p.textContent=money(form.elements.priceTzs.value)+' · '+form.elements.category.value;preview.append(p);
   };
   reader.readAsDataURL(file);
  });
 }
 if(route==='studio'&&currentUser&&['retailer','wholesaler'].includes(currentUser.accountType))await initStudio(document.getElementById('studio-root'),currentUser,toast);
}
root.addEventListener('click',async event=>{
 const menu=event.target.closest('[data-menu]');if(menu){document.getElementById('primary-nav')?.classList.toggle('open');return;}
 const buy=event.target.closest('[data-buy]');if(buy){const user=await getSession();if(!user){location.href=url('account');return;}if(!['retailer','wholesaler'].includes(String(user.accountType||'').toLowerCase())){toast('Vifurushi vya matangazo vinapatikana kwa akaunti za biashara.',true);return;}buy.disabled=true;try{const result=await api('/api/payments/initiate',{packageId:buy.dataset.buy});localStorage.setItem('soko:adPayment',result.refCode);location.href=result.paymentLinkUrl;}catch(error){toast(error.message,true);buy.disabled=false;}return;}
const checkPayment=event.target.closest('[data-check-payment]');if(checkPayment){await checkAdPayment(checkPayment.dataset.checkPayment,checkPayment,toast);return;}
const wish=event.target.closest('[data-wish]');if(wish){const user=await getSession();if(!user){toast('Ingia ili kuhifadhi bidhaa kwenye vipendwa.');location.href=url('account');return;}const saved=toggleWishlist(wish.dataset.wish);wish.setAttribute('aria-pressed',String(saved));wish.textContent=saved?'♥':'♡';wish.setAttribute('aria-label',saved?'Ondoa kwenye vipendwa':'Hifadhi kwenye vipendwa');toast(saved?'Bidhaa imehifadhiwa kwenye vipendwa.':'Bidhaa imeondolewa kwenye vipendwa.');if(routeName()==='wishlist')await render();return;}
const like=event.target.closest('[data-like]');if(like){const user=await getSession();if(!user){toast('Ingia ili kupenda tangazo.');location.href=url('account');return;}like.disabled=true;try{const result=await api('/api/posts/'+encodeURIComponent(like.dataset.like)+'/like',{});like.setAttribute('aria-pressed',String(result.liked));like.textContent=(result.liked?'♥ Penda (':'♡ Penda (')+result.likes+')';}catch(error){toast(error.message,true);}finally{like.disabled=false;}return;}
const add=event.target.closest('[data-add]');if(add){addToCart(add.dataset.add);toast('Bidhaa imeongezwa kwenye kikapu.');return;}
 const remove=event.target.closest('[data-remove]');if(remove){saveCart(cartItems().filter(x=>x.id!==remove.dataset.remove));await render();return;}
 const qty=event.target.closest('[data-qty]');if(qty){const items=cartItems(),item=items.find(x=>x.id===qty.dataset.qty);if(item){item.qty=Math.max(1,Math.min(10000,item.qty+Number(qty.dataset.change)));saveCart(items);await render();}return;}
 const toggle=event.target.closest('[data-toggle-password]');if(toggle){const input=toggle.parentElement.querySelector('input');input.type=input.type==='password'?'text':'password';toggle.textContent=input.type==='password'?'Onyesha':'Ficha';return;}
 const logout=event.target.closest('[data-logout]');if(logout){await api('/api/auth/logout',{});setSession(null);toast('Umetoka kwenye akaunti.');location.href=url();return;}
});
root.addEventListener('submit',async event=>{
 const form=event.target;if(!(form instanceof HTMLFormElement))return;
 event.preventDefault();
 const message=form.querySelector('.form-message'),submit=form.querySelector('[type=submit],button:not([type])'),values=Object.fromEntries(new FormData(form).entries());
 const show=(text,error=false)=>{if(message){message.className='form-message'+(error?' notice error':' notice');message.textContent=text;}else toast(text,error);};
 try{
  if(submit)submit.disabled=true;
  if(form.id==='global-search'||form.id==='shop-search'){const q=String(values.q||'').trim();location.href=url('shop')+(q?'?q='+encodeURIComponent(q):'');return;}
  if(form.id==='login-form'){const result=await api('/api/auth/login',{identifier:values.identifier,password:values.password});setSession(result.trader);location.href=url('account');return;}
  if(form.id==='register-form'){signupDraft={...values};const result=await api('/api/auth/request-otp',signupDraft);signupDraft.challengeId=result.challengeId;root.innerHTML=header()+'<main id="main-content">'+authPanel('otp')+'</main>'+footer()+'<div id="toast-region"></div>';toast('OTP imetumwa kwenda '+result.sentTo+'.');return;}
  if(form.id==='otp-form'){if(!signupDraft?.challengeId)throw new Error('Omba OTP mpya ili kuendelea.');const result=await api('/api/auth/verify-register',{...signupDraft,otpCode:values.otpCode});setSession(result.trader);signupDraft=null;location.href=url('account');return;}
  if(form.id==='ask-seller-form'){const user=await getSession();if(!user){location.href=url('account');return;}const result=await api('/api/conversations',{traderId:values.traderId,subject:values.subject});await api('/api/conversations/'+encodeURIComponent(result.conversation.id)+'/messages',{body:values.body});show('Ujumbe wako umetumwa.');form.reset();return;}
  if(form.id==='comment-form'){const user=await getSession();if(!user){location.href=url('account');return;}const id=routeParts()[1];await api('/api/posts/'+encodeURIComponent(id)+'/comments',{text:values.text});await render();toast('Maoni yako yametumwa.');return;}
if(form.id==='advertise-form'){
 const user=await getSession();if(!user){location.href=url('account');return;}if(!['retailer','wholesaler'].includes(String(user.accountType||'').toLowerCase()))throw new Error('Matangazo yanahitaji akaunti ya biashara.');
 const file=form.elements.file.files[0];if(!file)throw new Error('Chagua picha au video kwanza.');const type=values.mediaType==='video'?'video':'image';
 if(type==='image'&&file.size>8*1024*1024)throw new Error('Picha imezidi 8MB.');if(type==='video'&&file.size>10*1024*1024)throw new Error('Video imezidi 10MB.');
 const allowed=type==='image'?['image/jpeg','image/png','image/webp','image/gif']:['video/mp4','video/webm','video/quicktime'];if(!allowed.includes(file.type))throw new Error('Chagua aina ya faili inayokubalika.');
 const result=await api('/api/posts',{mediaType:type,mediaUrl:await fileAsDataUrl(file),productTitle:values.productTitle,category:values.category,priceTzs:Number(values.priceTzs),unit:values.unit,caption:values.caption,allowWholesale:form.elements.allowWholesale.checked,minimumOrderQty:form.elements.allowWholesale.checked?Number(values.minimumOrderQty||1):1,quantityIncrement:form.elements.allowWholesale.checked?Number(values.quantityIncrement||1):1});
 await getPosts(true);location.href=url('product/'+encodeURIComponent(result.post.id));return;
}
if(form.id==='message-form'){await api('/api/conversations/'+encodeURIComponent(activeConversation)+'/messages',{body:values.body});await render();toast('Ujumbe umetumwa.');return;}
  if(form.id==='cart-order-form'){
   const user=await getSession();if(!user){location.href=url('account');return;}
   const active=cartItems().map(x=>({...x,post:posts.find(p=>String(p.id)===String(x.id))})).filter(x=>x.post);
   if(!active.length)throw new Error('Kikapu hakina bidhaa zinazopatikana.');
   const completed=[],failed=[];
   for(const item of active){try{await api('/api/orders',{postId:item.post.id,qty:item.qty,destination:values.destination,buyerName:values.buyerName,buyerPhone:values.buyerPhone});completed.push(item.id);}catch(e){failed.push(e.message);}}
   saveCart(cartItems().filter(x=>!completed.includes(x.id)));await render();
   if(failed.length)toast('Oda '+completed.length+' zimetumwa. Baadhi hazikukamilika: '+failed[0],true);else toast('Oda '+completed.length+' zimetumwa. Zifuatilie kwenye akaunti yako.');
   return;
  }
  if(form.id==='rfq-form'){await api('/api/rfqs',{...values,quantity:Number(values.quantity),targetPriceTzs:values.targetPriceTzs?Number(values.targetPriceTzs):null,validDays:7});await render();toast('Ombi lako la bei limetumwa.');return;}
 }catch(error){show(error.message||'Hitilafu imetokea. Jaribu tena.',true);}
 finally{if(submit&&submit.isConnected)submit.disabled=false;}
});
window.addEventListener('soko:cart-change',()=>{if(routeName()==='cart')render();});
(async()=>{try{posts=await getPosts();}catch{posts=[];}await render();})();
