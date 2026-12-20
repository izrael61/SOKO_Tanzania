(function () {
  'use strict';
  if (window.__SOKO_STUDIO_DASHBOARD_V1) return;
  window.__SOKO_STUDIO_DASHBOARD_V1 = true;

  const NAV = [
    { id: 'products', label: 'Products', re: /^(products?|bidhaa|bidhaa zangu|products and inventory)$/i, group: 'WORKSPACE' },
    { id: 'orders', label: 'Orders', re: /^(orders?|order management|oda|oda zangu|marketplace orders)$/i, group: 'WORKSPACE' },
    { id: 'inventory', label: 'Inventory', re: /^(inventory|stock|stoo|hesabu ya bidhaa)$/i, group: 'WORKSPACE' },
    { id: 'sales', label: 'Sales & POS', re: /^(sales|mauzo|pos|retail pos|sales and pos)$/i, group: 'WORKSPACE' },
    { id: 'customers', label: 'Customers', re: /^(customers?|wateja|customer management)$/i, group: 'MANAGE' },
    { id: 'invoices', label: 'Invoices & receipts', re: /^(invoices?|invoice|risiti|ankara)$/i, group: 'MANAGE' },
    { id: 'finance', label: 'Finance', re: /^(finance|cashbook|fedha|expenses|mapato na matumizi)$/i, group: 'MANAGE' },
    { id: 'suppliers', label: 'Suppliers & purchasing', re: /^(suppliers?|wasambazaji|purchasing|manunuzi)$/i, group: 'MANAGE' },
    { id: 'wholesale', label: 'Wholesale', re: /^(wholesale|jumla|wholesale management)$/i, group: 'MANAGE' },
    { id: 'delivery', label: 'Delivery', re: /^(delivery|deliveries|usafirishaji)$/i, group: 'MANAGE' },
    { id: 'marketing', label: 'Marketing & ads', re: /^(marketing|promotions?|advertising|matangazo)$/i, group: 'GROW' },
    { id: 'staff', label: 'Staff & branches', re: /^(employees?|staff|wafanyakazi|branches|matawi)$/i, group: 'GROW' },
    { id: 'settings', label: 'Settings', re: /^(settings?|mipangilio)$/i, group: 'ACCOUNT' },
    { id: 'b2b', label: 'B2B Commerce', re: /^(b2b commerce|rfq market|requests for quotation|bei za jumla)$/i, group: 'GROW' },
    { id: 'storefront', label: 'Storefront & Verification', re: /^(storefront|duka langu|seller verification|uthibitishaji)$/i, group: 'GROW' },
    { id: 'staff-access', label: 'Staff access', re: /^(staff access|employee login|ruhusa za wafanyakazi)$/i, group: 'ACCOUNT' }
  ];

  const NAV_KEYWORDS = {
    products: ['product', 'bidhaa', 'catalog'],
    orders: ['order', 'oda', 'marketplace'],
    inventory: ['inventory', 'stock', 'stoo', 'warehouse', 'reorder'],
    sales: ['sale', 'mauzo', 'pos', 'point of sale'],
    customers: ['customer', 'client', 'mteja', 'wateja', 'message', 'inbox', 'ujumbe'],
    invoices: ['invoice', 'receipt', 'risiti', 'ankara'],
    finance: ['finance', 'cashbook', 'expense', 'income', 'fedha', 'mapato', 'matumizi', 'profit'],
    suppliers: ['supplier', 'purchase', 'vendor', 'wasambazaji', 'manunuzi'],
    wholesale: ['wholesale', 'wholesaler', 'jumla', 'bulk'],
    delivery: ['delivery', 'deliveries', 'shipping', 'dispatch', 'usafirishaji'],
    marketing: ['marketing', 'promotion', 'advert', 'matangazo', 'campaign'],
    staff: ['employee', 'staff', 'branch', 'wafanyakazi', 'matawi', 'permission'],
    settings: ['setting', 'mipangilio'],
    b2b: ['rfq', 'quotation', 'wholesale', 'jumla', 'quote'],
    storefront: ['storefront', 'verification', 'uthibitishaji', 'duka'],
    'staff-access': ['staff access', 'employee login', 'ruhusa']
  };

  const ICONS = {
    dashboard: '<path d="M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z"/>',
    products: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4.5 7.7 7.5 4.4 7.5-4.4M12 12.1V21"/>',
    orders: '<path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    inventory: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3.5 7.7 12 12l8.5-4.3M12 12v9"/>',
    sales: '<path d="M4 5h16v14H4z"/><path d="M8 9h8M8 13h4M8 17h6"/>',
    customers: '<path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20"/><circle cx="9.5" cy="7" r="3.5"/><path d="M17 11a3.5 3.5 0 0 0 0-7M21 20v-1.5a4 4 0 0 0-3-3.87"/>',
    invoices: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    finance: '<path d="M3 7h18v13H3zM3 7l9-4 9 4"/><path d="M7 12h4M7 16h8"/>',
    suppliers: '<path d="M3 8h18v12H3z"/><path d="M7 8V5h10v3M7 13h10M7 17h5"/>',
    wholesale: '<path d="M3 7h18v13H3z"/><path d="M7 7V4h10v3M7 12h10M7 16h6"/>',
    delivery: '<path d="M3 6h11v11H3zM14 10h4l3 3v4h-7z"/><circle cx="7.5" cy="19" r="1.5"/><circle cx="17.5" cy="19" r="1.5"/>',
    marketing: '<path d="M4 13V9l15-5v14L4 13Z"/><path d="m8 14 2 6h4l-2-5M19 9h2M19 14h2"/>',
    staff: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1M17 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 4v1"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.5.9l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.8Z"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42"/>',
    moon: '<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5 8.7 8.7 0 1 0 20.5 14.5Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    trend: '<path d="m3 17 6-6 4 3 8-8"/><path d="M15 6h6v6"/>',
    wallet: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 14h2"/>',
    box: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="M3 8v9l9 5 9-5V8M12 13v9"/>',
    warning: '<path d="M12 3 2.8 19h18.4L12 3Z"/><path d="M12 9v4M12 16h.01"/>'
  };

  const css = [
    '.soko-studio-shell{--ss-ink:#102b25;--ss-muted:#73827d;--ss-green:#0a493a;--ss-deep:#062d25;--ss-orange:#f47b32;--ss-line:#e8eeeb;--ss-bg:#f5f7f6;display:grid;grid-template-columns:248px minmax(0,1fr);gap:0;min-height:760px;background:var(--ss-bg);color:var(--ss-ink);border:1px solid #e5ece8;border-radius:24px;overflow:hidden;box-shadow:0 18px 55px rgba(7,48,39,.08);font-family:Inter,system-ui,-apple-system,sans-serif}',
    '.soko-studio-shell *{box-sizing:border-box}.ss-sidebar{background:#fff;border-right:1px solid var(--ss-line);padding:24px 16px;display:flex;flex-direction:column;min-width:0}',
    '.ss-brand{display:flex;align-items:center;gap:11px;padding:2px 8px 25px;border-bottom:1px solid var(--ss-line)}.ss-brand-mark{width:42px;height:42px;border-radius:14px;background:linear-gradient(145deg,#0d5a47,#04251e);display:grid;place-items:center;color:#fff;box-shadow:0 5px 15px #0a493a2b;flex:0 0 auto}.ss-brand-mark b{font-size:25px;line-height:1;background:linear-gradient(180deg,#fff 48%,#fb923c 55%);background-clip:text;-webkit-background-clip:text;color:transparent}.ss-brand strong{font-size:16px;letter-spacing:-.5px}.ss-brand small{display:block;color:#7c8984;font-size:10px;margin-top:3px;font-weight:700;letter-spacing:.04em}',
    '.ss-nav{display:flex;flex-direction:column;gap:4px;margin-top:22px}.ss-nav-label{font-size:9px;color:#9aa7a1;font-weight:800;letter-spacing:.14em;padding:16px 11px 7px}.ss-nav button{border:0;background:transparent;color:#52625c;width:100%;text-align:left;display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:12px;font-size:12px;font-weight:700;cursor:pointer;transition:.16s}.ss-nav button svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;flex:0 0 auto}.ss-nav button:hover{background:#f1f7f4;color:var(--ss-green)}.ss-nav button.active{background:#eaf5ef;color:#07533f;box-shadow:inset 3px 0 #0a7658}.ss-side-bottom{margin-top:auto;padding-top:18px;border-top:1px solid var(--ss-line)}.ss-side-bottom button{color:#73827d}',
    '.ss-workspace{min-width:0;padding:0 28px 30px}.ss-topbar{min-height:92px;display:flex;align-items:center;justify-content:space-between;gap:18px;border-bottom:1px solid var(--ss-line)}.ss-title-wrap small{display:block;color:#899790;font-size:10px;font-weight:700;margin-bottom:4px}.ss-title-wrap h1{font-size:22px;line-height:1.2;margin:0;color:var(--ss-deep);font-weight:800;letter-spacing:-.7px}.ss-top-actions{display:flex;align-items:center;gap:9px;min-width:0}.ss-search{display:flex;align-items:center;gap:9px;background:#fff;border:1px solid #e9efec;border-radius:999px;padding:0 14px;height:40px;width:min(270px,28vw)}.ss-search svg{width:16px;height:16px;stroke:#87958f;fill:none;stroke-width:1.8}.ss-search input{border:0;outline:0;background:transparent;min-width:0;width:100%;font-size:11px;color:var(--ss-ink)}.ss-icon-btn{width:38px;height:38px;border:1px solid #e9efec;border-radius:50%;background:#fff;color:#64736d;display:grid;place-items:center;cursor:pointer;position:relative}.ss-icon-btn svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.ss-icon-btn:hover{background:#f2f7f4;color:var(--ss-green)}.ss-notice-dot{position:absolute;right:8px;top:8px;width:6px;height:6px;border-radius:50%;background:var(--ss-orange);border:1px solid #fff}.ss-profile{display:flex;align-items:center;gap:9px;padding-left:7px;min-width:0}.ss-avatar{width:38px;height:38px;border-radius:50%;background:#e5f2eb;color:#07533f;display:grid;place-items:center;overflow:hidden;font-weight:900;font-size:13px;flex:0 0 auto}.ss-avatar img{width:100%;height:100%;object-fit:cover}.ss-profile strong{display:block;font-size:11px;max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ss-profile small{font-size:9px;color:#8a9791;display:block;margin-top:3px}',
    '.ss-main{padding-top:24px}.ss-welcome{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:20px}.ss-welcome h2{font-size:20px;color:var(--ss-deep);font-weight:800;letter-spacing:-.6px;margin:0}.ss-welcome p{margin:5px 0 0;color:#85928d;font-size:11px}.ss-quick-actions{display:flex;gap:8px;flex-wrap:wrap}.ss-primary,.ss-secondary{border:0;border-radius:11px;padding:10px 14px;font-size:10px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:7px}.ss-primary{background:linear-gradient(135deg,#0b5a46,#063c30);color:#fff;box-shadow:0 5px 14px #0a493a22}.ss-primary:hover{filter:brightness(1.08)}.ss-secondary{background:#fff;border:1px solid #e4ece8;color:#52645c}.ss-primary svg,.ss-secondary svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}',
    '.ss-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:13px}.ss-card{background:#fff;border:1px solid #e9efec;border-radius:16px;padding:16px;min-width:0;box-shadow:0 3px 12px rgba(15,50,40,.025)}.ss-metric-top{display:flex;align-items:center;justify-content:space-between;gap:7px}.ss-metric-icon{width:34px;height:34px;border-radius:11px;display:grid;place-items:center}.ss-metric-icon svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.ss-tone-green{background:#e8f7ef;color:#13986d}.ss-tone-orange{background:#fff1e8;color:#e8752b}.ss-tone-blue{background:#eaf1ff;color:#4076d8}.ss-tone-purple{background:#f1edff;color:#7658c5}.ss-metric-label{font-size:10px;color:#87948f;font-weight:700}.ss-metric-value{font-size:22px;line-height:1.2;font-weight:850;color:#152d26;margin:13px 0 5px;letter-spacing:-.8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ss-metric-sub{font-size:9px;color:#9aa6a1}.ss-positive{color:#15966e;font-weight:800}',
    '.ss-dashboard-grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(260px,.95fr);gap:14px;margin-top:15px}.ss-card-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}.ss-card-heading h3{margin:0;font-size:13px;font-weight:800;color:#19372e}.ss-card-heading small{font-size:9px;color:#9aa6a1}.ss-chart-card{min-height:270px}.ss-chart{width:100%;height:175px;display:block;overflow:visible}.ss-chart-grid{stroke:#e9efec;stroke-width:1;stroke-dasharray:4 5}.ss-chart-line{fill:none;stroke:#0b8666;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}.ss-chart-area{fill:url(#ss-chart-fill);opacity:.5}.ss-chart-point{fill:#fff;stroke:#0b8666;stroke-width:2.5}.ss-chart-legend{display:flex;align-items:center;gap:7px;color:#8b9993;font-size:9px}.ss-chart-legend i{width:17px;height:3px;border-radius:4px;background:#0b8666;display:inline-block}.ss-chart-empty{height:175px;display:grid;place-items:center;color:#99a69f;font-size:11px;text-align:center;border:1px dashed #e1eae5;border-radius:12px;padding:20px}',
    '.ss-insights{display:flex;flex-direction:column;gap:9px}.ss-insight{display:flex;gap:10px;padding:11px;border:1px solid #edf1ee;border-radius:12px;background:#fcfdfc}.ss-insight-icon{width:29px;height:29px;border-radius:9px;background:#fff1e8;color:#e8752b;display:grid;place-items:center;flex:0 0 auto}.ss-insight-icon svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8}.ss-insight strong{display:block;font-size:10px;color:#31443c;margin-bottom:3px}.ss-insight p{margin:0;font-size:9px;color:#87938e;line-height:1.55}.ss-low-list{margin-top:12px;display:flex;flex-direction:column;gap:8px}.ss-low-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 0;border-top:1px solid #f0f3f1}.ss-low-item strong{font-size:10px;color:#40534b;display:block;max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ss-low-item small{font-size:9px;color:#9aa6a1}.ss-stock-tag{font-size:9px;font-weight:800;color:#c65b2a;background:#fff0e8;border-radius:7px;padding:5px 7px;white-space:nowrap}',
    '.ss-bottom-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(240px,.9fr);gap:14px;margin-top:14px}.ss-activity{width:100%;border-collapse:collapse}.ss-activity th{text-align:left;color:#9aa6a1;font-size:9px;letter-spacing:.06em;text-transform:uppercase;padding:9px 6px;border-bottom:1px solid #edf1ee}.ss-activity td{font-size:10px;color:#53645d;padding:11px 6px;border-bottom:1px solid #f1f4f2}.ss-activity td:last-child{text-align:right;font-weight:800;color:#213a31}.ss-empty{padding:22px 8px;text-align:center;color:#9aa6a1;font-size:10px}.ss-mini-stat{display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid #f0f3f1}.ss-mini-stat:last-child{border:0}.ss-mini-stat span{font-size:10px;color:#84928c}.ss-mini-stat strong{font-size:12px;color:#1f3a30}',
    '.ss-native-panel{margin-top:0;min-width:0}.ss-native-panel[hidden],.ss-dashboard[hidden]{display:none!important}.ss-native-panel #studio-content{width:100%;max-width:none}.ss-native-panel #studio-content .platform-card,.ss-native-panel #studio-content .bg-white{box-shadow:0 3px 12px rgba(15,50,40,.025)}.ss-legacy-tools{margin-top:16px;background:#fff;border:1px solid #e8eeeb;border-radius:13px;padding:10px 13px;color:#728079;font-size:10px}.ss-legacy-tools summary{cursor:pointer;font-weight:800}.ss-legacy-tools .ss-legacy-body{padding-top:12px;overflow:auto;max-height:620px}.ss-legacy-body>div{max-width:100%}.ss-notification-panel{position:absolute;right:0;top:46px;z-index:30;width:290px;max-height:390px;overflow:auto;background:#fff;border:1px solid #e5ece8;border-radius:14px;padding:14px;box-shadow:0 15px 40px #092c2220}.ss-notification-panel strong{font-size:11px}.ss-notification-panel p{font-size:10px;color:#76847d;line-height:1.5}.ss-notification-wrap{position:relative}.ss-notice-item{display:block;width:100%;text-align:left;padding:9px 0;border-top:1px solid #edf1ee;background:transparent;border-left:0;border-right:0;border-bottom:0;cursor:pointer}.ss-notice-item strong{display:block;font-size:10px}.ss-notice-item span{display:block;font-size:9px;color:#84928c;line-height:1.45;margin-top:3px}.ss-notice-item.unread strong{color:#07533f}.ss-notice-read-all{border:0;background:#eaf5ef;color:#07533f;border-radius:8px;padding:7px 9px;font-size:9px;font-weight:800;cursor:pointer;margin-top:8px}.ss-hidden-native{position:absolute!important;left:-100000px!important;top:0!important;width:1px!important;height:1px!important;overflow:hidden!important}',
    '.soko-studio-shell.ss-dark{--ss-ink:#e5eee9;--ss-muted:#9bada5;--ss-line:#29433a;--ss-bg:#0c211b;background:#0c211b;color:#e5eee9;border-color:#29433a}.ss-dark .ss-sidebar,.ss-dark .ss-topbar,.ss-dark .ss-card,.ss-dark .ss-search,.ss-dark .ss-icon-btn,.ss-dark .ss-secondary,.ss-dark .ss-legacy-tools{background:#102820;border-color:#29433a;color:#dce9e2}.ss-dark .ss-brand strong,.ss-dark .ss-title-wrap h1,.ss-dark .ss-welcome h2,.ss-dark .ss-card-heading h3,.ss-dark .ss-metric-value,.ss-dark .ss-insight strong,.ss-dark .ss-low-item strong,.ss-dark .ss-mini-stat strong{color:#e9f5ef}.ss-dark .ss-nav button{color:#b6c7be}.ss-dark .ss-nav button.active{background:#1a4033;color:#b8f0d5}.ss-dark .ss-insight{background:#132e25;border-color:#29433a}.ss-dark .ss-metric-label,.ss-dark .ss-metric-sub,.ss-dark .ss-card-heading small,.ss-dark .ss-profile small,.ss-dark .ss-title-wrap small,.ss-dark .ss-welcome p,.ss-dark .ss-mini-stat span{color:#9bada5}.ss-dark .ss-activity td{color:#c2d0c8;border-color:#29433a}.ss-dark .ss-activity th{border-color:#29433a}.ss-dark .ss-search input{color:#e5eee9}.ss-dark .ss-notification-panel{background:#102820;border-color:#29433a}.ss-dark .ss-notification-panel p,.ss-dark .ss-notice-item span{color:#9bada5}.ss-dark .ss-notice-item{border-color:#29433a}.ss-dark .ss-notice-read-all{background:#1a4033;color:#b8f0d5}',
    '@media(max-width:1050px){.soko-studio-shell{grid-template-columns:210px minmax(0,1fr)}.ss-workspace{padding:0 18px 24px}.ss-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}',
    '@media(max-width:760px){.soko-studio-shell{display:block;border-radius:16px;min-height:0}.ss-sidebar{padding:13px 12px;border-right:0;border-bottom:1px solid var(--ss-line)}.ss-brand{padding:2px 5px 12px}.ss-brand-mark{width:36px;height:36px}.ss-nav{margin-top:10px;display:flex;flex-direction:row;overflow-x:auto;gap:6px;padding-bottom:5px}.ss-nav-label{display:none}.ss-nav button{flex:0 0 auto;width:auto;white-space:nowrap;padding:9px 11px}.ss-nav button.active{box-shadow:inset 0 -3px #0a7658}.ss-side-bottom{display:none}.ss-workspace{padding:0 13px 18px}.ss-topbar{min-height:76px;gap:8px;flex-wrap:wrap;padding:12px 0}.ss-title-wrap h1{font-size:18px}.ss-search{width:150px;height:36px}.ss-profile strong{max-width:86px}.ss-profile small{display:none}.ss-avatar{width:33px;height:33px}.ss-dashboard-grid,.ss-bottom-grid{grid-template-columns:1fr}.ss-welcome{align-items:flex-start;flex-direction:column}.ss-quick-actions{width:100%}.ss-quick-actions button{flex:1;justify-content:center}.ss-metrics{gap:8px}.ss-card{padding:12px}.ss-metric-value{font-size:18px}.ss-dashboard-grid{gap:9px}.ss-bottom-grid{gap:9px}}',
    '@media(max-width:390px){.ss-search{width:118px}.ss-profile{gap:5px}.ss-profile strong{max-width:68px}.ss-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}'
  ].join('\n');

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
    });
  }
  function icon(name) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || ICONS.dashboard) + '</svg>';
  }
  function money(value) {
    const n = Number(value || 0);
    return 'TZS ' + (Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '0');
  }
  function shortNumber(value) {
    return Number(value || 0).toLocaleString('en-US');
  }
  function normalizedLabel(element) {
    return String(element.innerText || element.textContent || '').replace(/\s+/g, ' ').replace(/\(\s*\d+\s*\)/g, '').trim();
  }
  function findNativeNavigation(root, content) {
    const candidates = Array.from(root.querySelectorAll('button,a,[role="tab"]'));
    const found = {};
    let logout = null;
    candidates.forEach(function (element) {
      if (content && content.contains(element)) return;
      if (element.disabled) return;
      const label = normalizedLabel(element);
      if (!label) return;
      if (!logout && /^(log\s*out|logout|ondoka|toka)$/i.test(label)) logout = element;
      const normalized = ' ' + label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
      const match = NAV.find(function (item) {
        return item.re.test(label) || (NAV_KEYWORDS[item.id] || []).some(function (keyword) {
          return normalized.includes(' ' + keyword + ' ');
        });
      });
      if (match && !found[match.id]) found[match.id] = { element: element, label: label };
    });
    return { items: found, logout: logout };
  }
  function metric(label, value, sub, iconName, tone) {
    return '<article class="ss-card"><div class="ss-metric-top"><span class="ss-metric-label">' + esc(label) + '</span><span class="ss-metric-icon ss-tone-' + tone + '">' + icon(iconName) + '</span></div><div class="ss-metric-value">' + esc(value) + '</div><div class="ss-metric-sub">' + esc(sub) + '</div></article>';
  }
  function buildChart(rows) {
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = date.getFullYear() + '-' + date.getMonth() + '-' + date.getDate();
      days.push({ key: key, label: date.toLocaleDateString(undefined, { weekday: 'short' }), value: 0 });
    }
    (Array.isArray(rows) ? rows : []).filter(function (row) { return row.type === 'sale'; }).forEach(function (row) {
      const rawDate = row.data && (row.data.soldAt || row.createdAt);
      const date = new Date(rawDate || '');
      if (!Number.isFinite(date.getTime())) return;
      const key = date.getFullYear() + '-' + date.getMonth() + '-' + date.getDate();
      const day = days.find(function (entry) { return entry.key === key; });
      if (day) day.value += Number(row.data && row.data.totalTzs || 0);
    });
    const max = Math.max.apply(null, days.map(function (d) { return d.value; }));
    if (!max) return '<div class="ss-chart-empty">Mauzo ya siku saba yataonekana hapa baada ya kurekodi mauzo.</div>';
    const points = days.map(function (d, i) {
      const x = 12 + i * 46;
      const y = 145 - (d.value / max) * 116;
      return { x: x, y: y, label: d.label, value: d.value };
    });
    const coords = points.map(function (p) { return p.x + ',' + p.y; }).join(' ');
    const dots = points.map(function (p) { return '<circle class="ss-chart-point" cx="' + p.x + '" cy="' + p.y + '" r="4"/>'; }).join('');
    const labels = points.map(function (p) { return '<text x="' + p.x + '" y="169" text-anchor="middle" font-size="8" fill="#96a39d">' + esc(p.label) + '</text>'; }).join('');
    return '<svg class="ss-chart" viewBox="0 0 300 178" role="img" aria-label="Mwenendo wa mauzo ya siku saba"><defs><linearGradient id="ss-chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#11a477" stop-opacity=".28"/><stop offset="100%" stop-color="#11a477" stop-opacity="0"/></linearGradient></defs><path class="ss-chart-grid" d="M8 30H292M8 70H292M8 110H292M8 150H292"/><polygon class="ss-chart-area" points="12,150 ' + coords + ' 288,150"/><polyline class="ss-chart-line" points="' + coords + '"/>' + dots + labels + '</svg>';
  }
  function insights(summary) {
    const items = [];
    if (Number(summary.lowStockCount) > 0) items.push(['Stock inahitaji kuangaliwa', summary.lowStockCount + ' bidhaa ziko kwenye kiwango cha chini. Panga ununuzi kabla hazijaisha.', 'warning']);
    if (Number(summary.invoiceDueTzs) > 0) items.push(['Fuatilia malipo ya invoice', 'Una salio la ' + money(summary.invoiceDueTzs) + ' linalosubiri kulipwa.', 'wallet']);
    if (Number(summary.pendingOrders) > 0) items.push(['Kamilisha oda zinazosubiri', summary.pendingOrders + ' oda zinahitaji hatua inayofuata.', 'orders']);
    if (Number(summary.unreadMessages) > 0) items.push(['Jibu wateja wako', summary.unreadMessages + ' ujumbe mpya unasubiri majibu.', 'customers']);
    if (Number(summary.activePosts) === 0) items.push(['Ongeza mwonekano wa duka', 'Huna matangazo hai kwa sasa. Chapisha bidhaa ili wateja wakupate.', 'marketing']);
    if (!items.length) items.push(['Biashara iko tayari kukua', 'Endelea kurekodi mauzo, kusasisha stock na kufuatilia oda zako kila siku.', 'trend']);
    return items.slice(0, 4).map(function (item) {
      return '<div class="ss-insight"><span class="ss-insight-icon">' + icon(item[2]) + '</span><div><strong>' + esc(item[0]) + '</strong><p>' + esc(item[1]) + '</p></div></div>';
    }).join('');
  }
  function renderRecent(rows) {
    const list = Array.isArray(rows) ? rows.slice(0, 5) : [];
    if (!list.length) return '<div class="ss-empty">Bado hakuna shughuli za biashara zilizorekodiwa.</div>';
    const names = { sale: 'Mauzo', purchase: 'Manunuzi', invoice: 'Invoice', expense: 'Gharama', income: 'Mapato', delivery: 'Usafirishaji' };
    return '<table class="ss-activity"><thead><tr><th>Shughuli</th><th>Tarehe</th><th>Kiasi</th></tr></thead><tbody>' + list.map(function (row) {
      const data = row.data || {};
      const date = new Date(row.createdAt || '');
      const dateLabel = Number.isFinite(date.getTime()) ? date.toLocaleDateString() : '—';
      const amount = data.totalTzs != null ? data.totalTzs : (data.amountTzs != null ? data.amountTzs : 0);
      return '<tr><td>' + esc(names[row.type] || row.type || 'Shughuli') + '</td><td>' + esc(dateLabel) + '</td><td>' + esc(money(amount)) + '</td></tr>';
    }).join('') + '</tbody></table>';
  }
  function renderLowStock(products) {
    const rows = (Array.isArray(products) ? products : []).filter(function (row) {
      const data = row.data || {};
      return Number(data.stockQty || 0) <= Number(data.reorderLevel || 0);
    }).slice(0, 4);
    if (!rows.length) return '<div class="ss-empty">Hakuna bidhaa yenye tahadhari ya stock kwa sasa.</div>';
    return rows.map(function (row) {
      const data = row.data || {};
      return '<div class="ss-low-item"><div><strong>' + esc(data.name || 'Bidhaa') + '</strong><small>Stock iliyopo: ' + esc(shortNumber(data.stockQty)) + '</small></div><span class="ss-stock-tag">Kiwango cha chini</span></div>';
    }).join('');
  }
  function renderDashboard(shell, trader, summary, products, sales) {
    const dashboard = shell.querySelector('[data-ss-dashboard]');
    if (!dashboard) return;
    const s = summary || {};
    const businessName = trader && trader.name ? trader.name : 'Biashara yako';
    const trend = Number(s.salesMonthTzs) > 0 ? 'Mauzo ya mwezi huu' : 'Anza kurekodi mauzo';
    dashboard.innerHTML = [
      '<div class="ss-welcome"><div><h2>Karibu, ' + esc(businessName) + '</h2><p>Muhtasari wa shughuli na mwenendo wa biashara yako.</p></div><div class="ss-quick-actions"><button class="ss-primary" type="button" data-ss-go="products">' + icon('plus') + ' Ongeza bidhaa</button><button class="ss-secondary" type="button" data-ss-go="sales">' + icon('sales') + ' Rekodi mauzo</button></div></div>',
      '<div class="ss-metrics">',
        metric('Mauzo ya leo', money(s.salesTodayTzs), 'Mauzo yaliyorekodiwa leo', 'wallet', 'green'),
        metric('Mauzo ya mwezi', money(s.salesMonthTzs), trend, 'trend', 'blue'),
        metric('Oda zinazosubiri', shortNumber(s.pendingOrders), shortNumber(s.marketplaceOrderCount) + ' oda zote sokoni', 'orders', 'purple'),
        metric('Wateja', shortNumber(s.customerCount), shortNumber(s.productCount) + ' bidhaa • ' + shortNumber(s.lowStockCount) + ' stock chini', 'customers', 'orange'),
      '</div>',
      '<div class="ss-dashboard-grid">',
        '<section class="ss-card ss-chart-card"><div class="ss-card-heading"><h3>Mwenendo wa mauzo</h3><small>Siku 7 zilizopita</small></div><div data-ss-chart>' + buildChart(sales) + '</div><div class="ss-chart-legend"><i></i> Mauzo yaliyorekodiwa</div></section>',
        '<section class="ss-card"><div class="ss-card-heading"><h3>Business insights</h3><small>SOKO Studio</small></div><div class="ss-insights">' + insights(s) + '</div><div class="ss-card-heading" style="margin:18px 0 0"><h3>Tahadhari za inventory</h3><small>' + shortNumber(s.lowStockCount) + ' bidhaa</small></div><div class="ss-low-list">' + renderLowStock(products) + '</div></section>',
      '</div>',
      '<div class="ss-bottom-grid">',
        '<section class="ss-card"><div class="ss-card-heading"><h3>Shughuli za hivi karibuni</h3><small>Rekodi za biashara</small></div>' + renderRecent(s.recent) + '</section>',
        '<section class="ss-card"><div class="ss-card-heading"><h3>Muhtasari wa biashara</h3><small>Mwezi huu</small></div>',
          '<div class="ss-mini-stat"><span>Faida halisi inayokadiriwa</span><strong>' + esc(money(s.estimatedNetProfitMonthTzs)) + '</strong></div>',
          '<div class="ss-mini-stat"><span>Thamani ya stock</span><strong>' + esc(money(s.stockValueTzs)) + '</strong></div>',
          '<div class="ss-mini-stat"><span>Wateja</span><strong>' + esc(shortNumber(s.customerCount)) + '</strong></div>',
          '<div class="ss-mini-stat"><span>Invoice zinazodaiwa</span><strong>' + esc(money(s.invoiceDueTzs)) + '</strong></div>',
        '</section>',
      '</div>'
    ].join('');
    dashboard.querySelectorAll('[data-ss-go]').forEach(function (button) {
      button.addEventListener('click', function () {
        const link = shell.querySelector('[data-ss-link="' + button.getAttribute('data-ss-go') + '"]');
        if (link) link.click();
      });
    });
  }
  function createShell(root, content, trader, native) {
    const style = document.getElementById('soko-studio-refresh-css') || document.createElement('style');
    style.id = 'soko-studio-refresh-css';
    style.textContent = css;
    if (!style.parentNode) document.head.appendChild(style);

    const legacy = document.createElement('div');
    legacy.className = 'ss-legacy-body';
    while (root.firstChild) legacy.appendChild(root.firstChild);
    content.remove();

    const shell = document.createElement('div');
    shell.className = 'soko-studio-shell';
    const avatar = trader && trader.logoUrl ? '<img src="' + esc(trader.logoUrl) + '" alt="">' : esc(String(trader && trader.name || 'S').trim().charAt(0).toUpperCase() || 'S');
    shell.innerHTML = [
      '<aside class="ss-sidebar">',
        '<div class="ss-brand"><span class="ss-brand-mark"><b>S</b></span><span><strong>SOKO Tanzania</strong><small>TRADER STUDIO</small></span></div>',
        '<nav class="ss-nav" aria-label="Trader Studio navigation"><div class="ss-nav-label">OVERVIEW</div><button type="button" class="active" data-ss-link="dashboard">' + icon('dashboard') + '<span>Dashboard</span></button><div class="ss-nav-label">WORKSPACE</div><div data-ss-nav-group="WORKSPACE"></div><div class="ss-nav-label">MANAGE BUSINESS</div><div data-ss-nav-group="MANAGE"></div><div class="ss-nav-label">GROW YOUR BUSINESS</div><div data-ss-nav-group="GROW"></div><div data-ss-nav-group="ACCOUNT"></div></nav>',
        '<div class="ss-side-bottom"><button type="button" data-ss-logout>' + icon('arrow') + '<span>Log out</span></button></div>',
      '</aside>',
      '<div class="ss-workspace">',
        '<header class="ss-topbar"><div class="ss-title-wrap"><small>SOKO Tanzania • Business workspace</small><h1 data-ss-title>Dashboard</h1></div><div class="ss-top-actions">',
          '<label class="ss-search">' + icon('search') + '<input type="search" data-ss-search placeholder="Search Studio sections..." aria-label="Search Studio sections"></label>',
          '<button type="button" class="ss-icon-btn" data-ss-theme title="Toggle dark mode">' + icon('moon') + '</button>',
          '<div class="ss-notification-wrap"><button type="button" class="ss-icon-btn" data-ss-notifications title="Business alerts">' + icon('bell') + '<i class="ss-notice-dot"></i></button><div class="ss-notification-panel" data-ss-notice-panel hidden><strong>Business notifications</strong><p data-ss-notice-text>Loading your business alerts…</p><div data-ss-notice-list></div><button type="button" data-ss-read-all class="ss-notice-read-all">Mark all as read</button></div></div>',
          '<div class="ss-profile"><span class="ss-avatar">' + avatar + '</span><span><strong>' + esc(trader && trader.name || 'Business manager') + '</strong><small>Business account</small></span></div>',
        '</div></header>',
        '<main class="ss-main"><section class="ss-dashboard" data-ss-dashboard><div class="ss-empty">Inapakia muhtasari wa biashara yako…</div></section><section class="ss-native-panel" data-ss-native hidden></section><details class="ss-legacy-tools"><summary>More account and setup options</summary></details></main>',
      '</div>'
    ].join('');

    const navGroups = {
      WORKSPACE: shell.querySelector('[data-ss-nav-group="WORKSPACE"]'),
      MANAGE: shell.querySelector('[data-ss-nav-group="MANAGE"]'),
      GROW: shell.querySelector('[data-ss-nav-group="GROW"]'),
      ACCOUNT: shell.querySelector('[data-ss-nav-group="ACCOUNT"]')
    };
    const items = [];
    NAV.forEach(function (definition) {
      const nativeItem = native.items[definition.id];
      const customPanel = ['b2b','storefront','staff-access'].includes(definition.id);
      if (!nativeItem && !customPanel) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('data-ss-link', definition.id);
      button.innerHTML = icon(definition.id) + '<span>' + esc(nativeItem ? nativeItem.label : definition.label) + '</span>';
      button.addEventListener('click', function () {
        shell.querySelectorAll('[data-ss-link].active').forEach(function (node) { node.classList.remove('active'); });
        button.classList.add('active');
        shell.querySelector('[data-ss-title]').textContent = definition.label;
        shell.querySelector('[data-ss-dashboard]').hidden = true;
        shell.querySelector('[data-ss-native]').hidden = false;
        if (nativeItem) {
          nativeItem.element.click();
        } else if (window.SOKO_B2B && typeof window.SOKO_B2B.renderStudioPanel === 'function') {
          window.SOKO_B2B.renderStudioPanel(definition.id, nativePanel, shell._sokoTrader);
        } else {
          nativePanel.innerHTML = '<div class="ss-card"><strong>Sehemu hii haijapakia.</strong><p>Refresh ukurasa ujaribu tena.</p></div>';
        }
      });
      if (navGroups[definition.group]) navGroups[definition.group].appendChild(button);
      items.push(button);
    });
    shell.querySelector('[data-ss-link="dashboard"]').addEventListener('click', function () {
      shell.querySelectorAll('[data-ss-link].active').forEach(function (node) { node.classList.remove('active'); });
      shell.querySelector('[data-ss-link="dashboard"]').classList.add('active');
      shell.querySelector('[data-ss-title]').textContent = 'Dashboard';
      shell.querySelector('[data-ss-dashboard]').hidden = false;
      shell.querySelector('[data-ss-native]').hidden = true;
    });

    const nativePanel = shell.querySelector('[data-ss-native]');
    nativePanel.appendChild(content);
    const oldTabs = document.createElement('div');
    oldTabs.className = 'ss-hidden-native';
    oldTabs.setAttribute('aria-hidden', 'true');
    Object.keys(native.items).forEach(function (key) {
      oldTabs.appendChild(native.items[key].element);
    });
    if (native.logout) {
      const logout = shell.querySelector('[data-ss-logout]');
      logout.addEventListener('click', function () { native.logout.click(); });
      oldTabs.appendChild(native.logout);
    } else {
      shell.querySelector('[data-ss-logout]').addEventListener('click', function () {
        const fallback = Array.from(legacy.querySelectorAll('button,a')).find(function (el) {
          return /^(log\s*out|logout|ondoka|toka)$/i.test(normalizedLabel(el));
        });
        if (fallback) fallback.click();
      });
    }
    legacy.appendChild(oldTabs);

    const details = shell.querySelector('.ss-legacy-tools');
    details.appendChild(legacy);
    root.style.maxWidth = 'none';
    root.style.width = '100%';
    root.style.margin = '0';
    root.style.padding = '0';
    const frame = root.parentElement;
    if (frame) {
      frame.style.maxWidth = 'none';
      frame.style.width = '100%';
      frame.style.margin = '0';
      frame.style.padding = '0';
    }
    root.replaceChildren(shell);
    shell.querySelector('[data-ss-theme]').addEventListener('click', function () {
      shell.classList.toggle('ss-dark');
      this.innerHTML = icon(shell.classList.contains('ss-dark') ? 'sun' : 'moon');
    });
    shell.querySelector('[data-ss-notifications]').addEventListener('click', function () {
      const panel = shell.querySelector('[data-ss-notice-panel]');
      panel.hidden = !panel.hidden;
    });
    shell.querySelector('[data-ss-notice-panel]').addEventListener('click', async function (event) {
      const markAll = event.target.closest('[data-ss-read-all]');
      const item = event.target.closest('[data-ss-notification-id]');
      try {
        if (markAll) {
          await fetch('/api/studio/notifications/read-all', {method:'PATCH',credentials:'same-origin'});
        } else if (item) {
          await fetch('/api/studio/notifications/' + encodeURIComponent(item.getAttribute('data-ss-notification-id')) + '/read', {method:'PATCH',credentials:'same-origin'});
        } else return;
        await refreshDashboard(shell);
      } catch (error) {
        console.warn('SOKO Studio notification update failed:',error.message);
      }
    });
    shell.querySelector('[data-ss-search]').addEventListener('input', function () {
      const query = this.value.trim().toLowerCase();
      items.forEach(function (button) { button.hidden = query && !button.textContent.toLowerCase().includes(query); });
    });
    const profileImage = shell.querySelector('.ss-avatar img');
    if (profileImage) profileImage.addEventListener('error', function () {
      this.parentElement.textContent = String(trader && trader.name || 'S').trim().charAt(0).toUpperCase();
    });
    shell._sokoNativeNav = native;
    shell._sokoTrader = trader;
    return shell;
  }
  function renderNotifications(shell, notifications) {
    const list = shell.querySelector('[data-ss-notice-list]');
    if (!list) return;
    const rows = Array.isArray(notifications) ? notifications.slice(0,12) : [];
    if (!rows.length) {
      list.innerHTML = '<div class="ss-empty">No new business notifications.</div>';
      return;
    }
    list.innerHTML = rows.map(function (item) {
      const unread = !item.read_at;
      const date = new Date(item.created_at || '');
      const dateLabel = Number.isFinite(date.getTime()) ? date.toLocaleString() : '';
      return '<button type="button" class="ss-notice-item ' + (unread ? 'unread' : '') + '" data-ss-notification-id="' + esc(item.id) + '">' +
        '<strong>' + esc(item.title || 'SOKO notification') + '</strong>' +
        '<span>' + esc(item.body || '') + '</span><span>' + esc(dateLabel) + (unread ? ' • New' : '') + '</span></button>';
    }).join('');
  }
  async function refreshDashboard(shell) {
    try {
      const response = await fetch('/api/studio/summary', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('Imeshindikana kupata muhtasari wa biashara.');
      const result = await response.json();
      if (!result.ok || !result.summary) throw new Error('Muhtasari haujapatikana.');
      let products = [];
      let sales = [];
      let notifications = [];
      const detailResults = await Promise.allSettled([
        fetch('/api/studio/records?type=product&limit=250', { credentials: 'same-origin', headers: { Accept: 'application/json' } }),
        fetch('/api/studio/records?type=sale&limit=250', { credentials: 'same-origin', headers: { Accept: 'application/json' } }),
        fetch('/api/studio/notifications?limit=12', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      ]);
      if (detailResults[0].status === 'fulfilled' && detailResults[0].value.ok) {
        const productResult = await detailResults[0].value.json();
        products = Array.isArray(productResult.records) ? productResult.records : [];
      }
      if (detailResults[1].status === 'fulfilled' && detailResults[1].value.ok) {
        const salesResult = await detailResults[1].value.json();
        sales = Array.isArray(salesResult.records) ? salesResult.records : [];
      }
      if (detailResults[2].status === 'fulfilled' && detailResults[2].value.ok) {
        const notificationResult = await detailResults[2].value.json();
        notifications = Array.isArray(notificationResult.notifications) ? notificationResult.notifications : [];
      }
      if (!shell.isConnected) return;
      renderDashboard(shell, shell._sokoTrader, result.summary, products, sales);
      renderNotifications(shell,notifications);
      const count = Number(result.summary.lowStockCount || 0) + Number(result.summary.pendingOrders || 0) + Number(result.summary.unreadMessages || 0) + Number(result.summary.unreadNotifications || 0);
      shell.querySelector('[data-ss-notice-text]').textContent = count
        ? Number(result.summary.lowStockCount || 0) + ' bidhaa ziko chini ya kiwango cha stock; ' + Number(result.summary.pendingOrders || 0) + ' oda zinasubiri; ' + Number(result.summary.unreadMessages || 0) + ' ujumbe mpya; ' + Number(result.summary.unreadNotifications || 0) + ' taarifa mpya.'
        : 'Hakuna tahadhari mpya. Endelea kusimamia biashara yako.';
      const dot = shell.querySelector('.ss-notice-dot');
      if (dot) dot.style.display = count ? 'block' : 'none';
    } catch (error) {
      const panel = shell.querySelector('[data-ss-dashboard]');
      if (panel) panel.innerHTML = '<div class="ss-card"><strong>Muhtasari haujapatikana</strong><p style="font-size:11px;color:#84928c">Refresh ukurasa au ingia tena kwenye akaunti ya biashara ili kupakia takwimu.</p></div>';
      console.warn('SOKO Studio dashboard failed:', error.message);
    }
  }
  function scheduleAutoRefresh() {
    if (window.__SOKO_STUDIO_AUTO_REFRESH) return;
    window.__SOKO_STUDIO_AUTO_REFRESH = window.setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      document.querySelectorAll('.soko-studio-shell').forEach(function (shell) {
        if (shell.isConnected) refreshDashboard(shell);
      });
    }, 45000);
    window.addEventListener('focus', function () {
      document.querySelectorAll('.soko-studio-shell').forEach(function (shell) {
        if (shell.isConnected) refreshDashboard(shell);
      });
    });
  }
  function mount() {
    scheduleAutoRefresh();
    const root = document.getElementById('traders-portal-container');
    if (!root || root.querySelector('.soko-studio-shell')) return;
    const content = root.querySelector('#studio-content');
    if (!content) return;
    const trader = typeof getLoggedInTrader === 'function' ? getLoggedInTrader() : null;
    const native = findNativeNavigation(root, content);
    const shell = createShell(root, content, trader, native);
    refreshDashboard(shell);
  }

  const originalPortal = window.renderTradersPortal;
  if (typeof originalPortal === 'function') {
    window.renderTradersPortal = function () {
      const result = originalPortal.apply(this, arguments);
      window.setTimeout(mount, 0);
      return result;
    };
  }
  const originalPanel = window.renderStudioPanel;
  if (typeof originalPanel === 'function') {
    window.renderStudioPanel = function () {
      const result = originalPanel.apply(this, arguments);
      return result;
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else window.setTimeout(mount, 0);
  window.addEventListener('hashchange', function () { window.setTimeout(mount, 0); });
})();