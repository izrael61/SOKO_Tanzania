export const REGIONS = ['Arusha','Dar es Salaam','Dodoma','Geita','Iringa','Kagera','Katavi','Kigoma','Kilimanjaro','Lindi','Manyara','Mara','Mbeya','Morogoro','Mtwara','Mwanza','Njombe','Pwani','Rukwa','Ruvuma','Shinyanga','Simiyu','Singida','Songwe','Tabora','Tanga','Zanzibar'];
export const CATEGORIES = ['Fashion & Footwear','Phones & Electronics','Vehicles & Motors','Food & Agribusiness','Home & Living','Beauty & Cosmetics','Education & Books','Health & Medical','Construction & Hardware','Services & Real Estate','Sports & Kids'];

export const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export const money = value => 'TSh ' + Math.round(Number(value) || 0).toLocaleString('en-TZ');
export const dateLabel = value => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('sw-TZ',{day:'numeric',month:'short',year:'numeric'}).format(date) : '—';
};
export const safeImage = value => {
  const raw = String(value || '');
  return /^https:\/\//i.test(raw) || raw.startsWith('/') ? raw : '';
};
export async function api(url, body, method) {
  const options = {method:method || (body === undefined ? 'GET' : 'POST'),credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};
  if (body !== undefined) { options.headers['Content-Type']='application/json'; options.body=JSON.stringify(body); }
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    const error = new Error(data.error || 'Ombi halijakamilika. Jaribu tena.');
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}
let sessionValue, sessionChecked=false;
export async function getSession(force=false) {
  if (sessionChecked && !force) return sessionValue;
  try { sessionValue=(await api('/api/auth/session')).trader || null; }
  catch { sessionValue=null; }
  sessionChecked=true;
  return sessionValue;
}
export function setSession(value) { sessionValue=value || null; sessionChecked=true; }
export async function getPosts(force=false) {
  if (!force && Array.isArray(window.__sokoPosts)) return window.__sokoPosts;
  const data=await api('/api/posts/public');
  window.__sokoPosts=Array.isArray(data.posts)?data.posts:[];
  return window.__sokoPosts;
}
export function cartItems() {
  try {
    const value=JSON.parse(localStorage.getItem('soko:cart')||'[]');
    return Array.isArray(value)?value.filter(x=>x&&x.id&&Number(x.qty)>0):[];
  } catch { return []; }
}
export function saveCart(items) {
  localStorage.setItem('soko:cart',JSON.stringify(items));
  window.dispatchEvent(new CustomEvent('soko:cart-change'));
}
export function addToCart(id,qty=1) {
  const items=cartItems(),existing=items.find(item=>item.id===id);
  if(existing) existing.qty=Math.min(10000,Number(existing.qty)+Number(qty));
  else items.push({id,qty:Math.max(1,Number(qty)||1)});
  saveCart(items);
}
export const cartCount = () => cartItems().reduce((sum,item)=>sum+Number(item.qty||0),0);
export function postBusiness(post) {
  return post?.business || {id:post?.businessId||post?.business_id||'',name:post?.trader_name||post?.shop_name||'Duka la SOKO',city:post?.trader_city||'Tanzania',phone:post?.trader_phone||'',logoUrl:post?.trader_logo||''};
}

export function wishlistIds() {
  try {
    const value=JSON.parse(localStorage.getItem('soko:wish')||'[]');
    return Array.isArray(value)?value.map(String):[];
  } catch { return []; }
}
export function toggleWishlist(id) {
  const ids=wishlistIds(),key=String(id),exists=ids.includes(key);
  const next=exists?ids.filter(x=>x!==key):[...ids,key];
  localStorage.setItem('soko:wish',JSON.stringify(next));
  return !exists;
}
