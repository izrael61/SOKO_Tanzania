(function () {
  const originalRender = window.renderStudioPanel;
  const originalSubmit = window.submitStudioForm;

  const originalPortal = window.renderTradersPortal;
  window.renderTradersPortal = function () {
    const trader = getLoggedInTrader();
    if (trader && !['wholesaler','retailer'].includes(String(trader.accountType || '').toLowerCase())) {
      const box = document.getElementById('traders-portal-container');
      if (box) box.innerHTML = '<div class="max-w-2xl mx-auto my-10 rounded-3xl border border-emerald-100 bg-white p-6 sm:p-8 text-center shadow-sm"><div class="mx-auto w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center text-2xl">S</div><h2 class="font-display text-xl font-extrabold text-[#062D25] mt-4">Trader Studio ni kwa akaunti za biashara</h2><p class="text-sm text-slate-600 mt-2">Akaunti yako ni ya mteja. Endelea kutumia SOKO Marketplace kununua bidhaa na kufuatilia oda zako.</p><button type="button" onclick="navigateTo(\'shop\')" class="mt-5 rounded-xl bg-[#0A493A] px-5 py-3 text-xs font-extrabold text-white">Tembelea Marketplace</button></div>';
      return;
    }
    return originalPortal.apply(this, arguments);
  };

  function transactionTypeForTab(tab) {
    return ({sales:'sale',wholesale:'sale',suppliers:'purchase',invoices:'invoice'})[tab] || '';
  }

  function addMultiLineControls() {
    const type = transactionTypeForTab(studioActiveTab);
    if (!type) return;
    const form = document.querySelector('#studio-content form[onsubmit*="submitStudioForm"]');
    if (!form || form.dataset.multiLineReady === 'yes') return;
    const product = form.querySelector('[name="productId"]');
    const qty = form.querySelector('[name="qty"]');
    if (!product || !qty) return;
    const productLabel = product.closest('label');
    const qtyLabel = qty.closest('label');
    if (!productLabel || !qtyLabel) return;

    const block = document.createElement('section');
    block.className = 'sm:col-span-2 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 space-y-3';
    block.innerHTML = '<div class="flex items-center justify-between gap-3"><div><p class="text-xs font-extrabold text-emerald-950">Bidhaa za muamala</p><p class="text-[10px] text-slate-500">Ongeza bidhaa zaidi kwenye mauzo, manunuzi au invoice moja.</p></div><button type="button" data-add-line class="rounded-lg bg-[#0A493A] px-3 py-2 text-[10px] font-extrabold text-white">+ Ongeza bidhaa</button></div><div data-lines class="space-y-2"></div>';

    const submitArea = form.querySelector('button[type="submit"]')?.closest('div');
    form.insertBefore(block, submitArea || null);
    const lines = block.querySelector('[data-lines]');

    function addLine(existingProductLabel, existingQtyLabel, first) {
      const row = document.createElement('div');
      row.dataset.studioLine = 'yes';
      row.className = 'grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_140px_auto] gap-2 items-end rounded-lg bg-white border border-slate-200 p-2';
      const pLabel = existingProductLabel || productLabel.cloneNode(true);
      const qLabel = existingQtyLabel || qtyLabel.cloneNode(true);
      const p = pLabel.querySelector('select');
      const q = qLabel.querySelector('input');
      p.removeAttribute('id'); q.removeAttribute('id');
      p.name = 'productIdLine'; q.name = 'qtyLine';
      p.dataset.studioProduct = 'yes'; q.dataset.studioQty = 'yes';
      p.value = first ? product.value : '';
      q.value = first ? (qty.value || '1') : '1';
      pLabel.querySelectorAll('label').forEach(n=>n.remove());
      const caption = pLabel.querySelector('span'); if (caption) caption.textContent = 'Bidhaa';
      const qtyCaption = qLabel.querySelector('span'); if (qtyCaption) qtyCaption.textContent = 'Idadi';
      row.append(pLabel,qLabel);
      const tools = document.createElement('div');
      tools.className = 'flex sm:flex-col gap-1';
      tools.innerHTML = first ? '<span class="text-[9px] text-slate-400 px-2 py-2">Bidhaa ya 1</span>' : '<button type="button" data-remove-line class="rounded-lg bg-rose-50 px-2 py-2 text-[10px] font-bold text-rose-700">Ondoa</button>';
      row.appendChild(tools);
      if (!first) tools.querySelector('[data-remove-line]').addEventListener('click',()=>row.remove());
      lines.appendChild(row);
    }

    addLine(productLabel,qtyLabel,true);
    block.querySelector('[data-add-line]').addEventListener('click',()=>addLine(null,null,false));
    form.dataset.multiLineReady = 'yes';
  }

  window.renderStudioPanel = function () {
    originalRender();
    addMultiLineControls();
    if (studioActiveTab === 'sales' || studioActiveTab === 'wholesale') {
      const form = document.querySelector('#studio-content form[onsubmit*="submitStudioForm"]');
      if (form && !form.querySelector('[data-pos-barcode]')) {
        const submit = form.querySelector('button[type="submit"]')?.closest('div');
        const button = document.createElement('button');
        button.type='button';button.dataset.posBarcode='yes';
        button.className='mt-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-xs font-extrabold text-orange-800';
        button.textContent='▦ Scan barcode to add product';
        button.addEventListener('click',()=>window.startStudioBarcodeScan());
        (submit || form).appendChild(button);
      }
    }
  };

  window.submitStudioForm = async function (event, type) {
    if (!['sale','purchase','invoice'].includes(type)) return originalSubmit(event,type);
    event.preventDefault();
    const form=event.currentTarget;
    const fd=new FormData(form);
    const data=Object.fromEntries(fd.entries());
    const numberKeys=['discountTzs','paidTzs','unitCostTzs'];
    for(const key of numberKeys) {
      if(data[key]==='') delete data[key];
      else if(data[key]!==undefined) data[key]=Number(data[key]);
    }
    const rows=[...form.querySelectorAll('[data-studio-line]')];
    const lineRows=[...form.querySelectorAll('[data-studio-product]')].map(select=>{
      const row=select.closest('[data-studio-line]') || select.closest('.grid');
      return {productId:select.value,qty:Number(row?.querySelector('[data-studio-qty]')?.value||0)};
    });
    const items=lineRows.filter(item=>item.productId && item.qty>0).map(item=>({
      ...item,
      unitCostTzs:data.unitCostTzs,
      priceType:data.saleType==='wholesale'?'wholesale':'retail'
    }));
    if(!items.length){showToast('Chagua angalau bidhaa moja na idadi yake.',true);return;}
    data.items=items;
    const customerSelect=form.querySelector('[name="customerId"]');
    const supplierSelect=form.querySelector('[name="supplierId"]');
    if(data.customerId && customerSelect) data.customerName=customerSelect.selectedOptions?.[0]?.textContent||'';
    if(data.supplierId && supplierSelect) data.supplierName=supplierSelect.selectedOptions?.[0]?.textContent||'';
    delete data.productId;delete data.qty;delete data.productIdLine;delete data.qtyLine;
    try {
      await studioApi('/records',{method:'POST',body:JSON.stringify({type,data})});
      showToast(type==='sale'?'Mauzo yamehifadhiwa na stock imepunguzwa.':type==='purchase'?'Manunuzi yamehifadhiwa na stock imeongezwa.':'Invoice imeundwa.');
      form.reset();
      const keys=type==='sale'?['sales','products','summary']:type==='purchase'?['purchases','products','summary']:['invoices','summary'];
      await studioRefresh(keys);
    } catch(error){showToast(error.message,true);}
  };

  window.studioInvoicePrint = function (id) {
    const row=studioCache.invoices.find(item=>item.id===id);if(!row)return;
    const d=row.data||{},w=window.open('','_blank');
    if(!w){showToast('Ruhusu popup ili kuchapisha invoice.',true);return;}
    const lines=(d.items||[]).map(item=>'<tr><td>'+escapeHtml(item.productName)+'</td><td>'+Number(item.qty)+'</td><td>'+studioMoney(item.unitPriceTzs)+'</td><td>'+studioMoney(item.lineTotalTzs)+'</td></tr>').join('');
    w.document.write('<!doctype html><html><head><title>Invoice '+escapeHtml(d.invoiceNo||id)+'</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:14px Arial;max-width:680px;margin:30px auto;padding:20px;color:#123}table{width:100%;border-collapse:collapse;margin-top:20px}td,th{padding:9px;border-bottom:1px solid #ddd;text-align:left}.total{text-align:right;margin-top:20px;font-weight:bold}</style></head><body><h1>SOKO Tanzania — '+escapeHtml(getLoggedInTrader()?.name||'Business')+'</h1><h2>Invoice '+escapeHtml(d.invoiceNo||id)+'</h2><p>Customer: '+escapeHtml(d.customerName||'Walk-in customer')+'</p><p>Issued: '+studioDate(d.issuedAt)+' • Due: '+studioDate(d.dueDate)+'</p><table><thead><tr><th>Product</th><th>Qty</th><th>Unit price</th><th>Total</th></tr></thead><tbody>'+lines+'</tbody></table><div class="total">Subtotal: '+studioMoney(d.subtotalTzs)+'<br>Discount: '+studioMoney(d.discountTzs)+'<br>Total: '+studioMoney(d.totalTzs)+'<br>Paid: '+studioMoney(d.paidTzs)+'<br>Balance: '+studioMoney(d.balanceTzs)+'</div><script>window.onload=()=>window.print()<\\/script></body></html>');
    w.document.close();
  };

  const originalStudioTable=window.studioTable;
  window.studioTable=function(type,rows) {
    if(type!=='invoice') return originalStudioTable(type,rows);
    if(!rows?.length)return '<div class="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">Bado hakuna invoice.</div>';
    const body=rows.map(row=>{
      const d=row.data||{};
      const actions=(Number(d.totalTzs)>Number(d.paidTzs)?`<button onclick="studioPayment('${row.id}','invoice')" class="text-emerald-700 mr-2">Malipo</button>`:'')+
        `<button onclick="studioInvoicePrint('${row.id}')" class="text-blue-700 mr-2">Print</button>`+
        `<button onclick="studioArchive('${row.id}')" class="text-rose-600">Archive</button>`;
      return '<tr class="border-t"><td class="p-3 text-xs"><b>'+escapeHtml(d.invoiceNo||row.id)+'</b></td><td class="p-3 text-xs">'+escapeHtml(d.customerName||'-')+'</td><td class="p-3 text-xs">'+studioMoney(d.totalTzs)+'</td><td class="p-3 text-xs">'+studioMoney(d.paidTzs)+'</td><td class="p-3 text-xs">'+studioMoney(d.balanceTzs)+'</td><td class="p-3 text-xs whitespace-nowrap">'+actions+'</td></tr>';
    }).join('');
    return '<div class="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table class="w-full min-w-[650px] text-left"><thead class="bg-slate-50"><tr>'+['Invoice','Mteja','Jumla','Imelipwa','Salio','Vitendo'].map(label=>'<th class="p-3 text-[10px] text-slate-500 uppercase">'+label+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
  };

  window.startStudioBarcodeScan = async function () {
    if(!navigator.mediaDevices?.getUserMedia||!('BarcodeDetector' in window)){showToast('Barcode scanner haipatikani kwenye browser hii. Ingiza barcode kwa mkono.',true);return;}
    let stream;
    try {
      const detector=new BarcodeDetector({formats:['ean_13','ean_8','code_128','upc_a','upc_e','qr_code']});
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      const modal=document.createElement('div');modal.className='fixed inset-0 z-[120] bg-black/80 flex items-center justify-center p-4';
      modal.innerHTML='<div class="bg-white rounded-2xl p-4 w-full max-w-md space-y-3"><div class="flex justify-between"><b class="text-sm">Scan product barcode</b><button type="button" data-close class="bg-slate-100 rounded-lg px-3 py-2 text-xs font-bold">Funga</button></div><video autoplay muted playsinline class="w-full rounded-xl bg-black aspect-video object-cover"></video><p class="text-[10px] text-slate-500">Elekeza kamera kwenye barcode.</p></div>';
      document.body.appendChild(modal);const video=modal.querySelector('video');video.srcObject=stream;await video.play();
      const stop=()=>{stream.getTracks().forEach(track=>track.stop());modal.remove();};
      modal.querySelector('[data-close]').onclick=stop;
      const scan=async()=>{
        if(!document.body.contains(modal))return;
        try{
          const detected=await detector.detect(video);
          if(detected.length){
            const code=detected[0].rawValue;
            if(studioActiveTab==='sales'||studioActiveTab==='wholesale'){
              const product=studioCache.products.find(item=>String(item.data.barcode||'')===String(code));
              if(product){
                const selects=[...document.querySelectorAll('#studio-content [data-studio-product]')];
                const target=selects.find(select=>!select.value)||selects[selects.length-1];
                if(target){target.value=product.id;target.dispatchEvent(new Event('change',{bubbles:true}));}
                stop();showToast('Bidhaa '+product.data.name+' imeongezwa kwenye POS.');return;
              }
              stop();showToast('Barcode hii haipo kwenye bidhaa zako. Iongeze kwenye inventory kwanza.',true);return;
            }
            const field=document.querySelector('#studio-content input[name="barcode"]');
            if(field)field.value=code;
            stop();showToast('Barcode imesomwa.');return;
          }
        }catch{}
        requestAnimationFrame(scan);
      };
      scan();
    } catch(error){if(stream)stream.getTracks().forEach(track=>track.stop());showToast('Imeshindikana kufungua kamera. Ingiza barcode kwa mkono.',true);}
  };
})();