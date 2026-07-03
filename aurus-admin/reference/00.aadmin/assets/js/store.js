/* Aurus Admin — data store (v2).
   localStorage-backed. Seeds on first load.
   Two layers:
     CATALOG (Aurus-admin owns): products, menus, roles, role<->menu mappings, packages + pricing.
     CLIENTS (tenant lifecycle): registration, due-diligence, acknowledgements, billing, entitlements.
   Note: individual user<->role assignment is the Client Admin's job (their console), NOT here. */
(function (global) {
  const KEY = 'aurus_admin_v3';
  function uid(p) { return p + '_' + Math.random().toString(36).slice(2, 9); }

  /* ---- packages built per product (catalog pricing) ---- */
  function pkgsFor(pid, proMonthly, entMonthly) {
    return [
      { id: 'pk_' + pid + '_trial', productId: pid, name: 'Trial', tier: 'trial', trialDays: 7,
        priceMonthly: 0, priceAnnual: 0, seats: 5, docCredits: 500, storageGB: 5, apiCalls: 5000,
        features: ['Core product features', 'Email support', '7-day evaluation'] },
      { id: 'pk_' + pid + '_pro', productId: pid, name: 'Professional', tier: 'pro', trialDays: 0,
        priceMonthly: proMonthly, priceAnnual: Math.round(proMonthly * 10), seats: 25, docCredits: 5000, storageGB: 50, apiCalls: 50000,
        features: ['Advanced AI processing', 'Priority support (24/7)', 'Analytics & reporting', 'Custom integrations'] },
      { id: 'pk_' + pid + '_ent', productId: pid, name: 'Enterprise', tier: 'ent', trialDays: 0,
        priceMonthly: entMonthly, priceAnnual: Math.round(entMonthly * 10), seats: 100, docCredits: 25000, storageGB: 250, apiCalls: 250000,
        features: ['Everything in Professional', 'White-label options', 'Dedicated CSM', 'SSO & SCIM', 'Data residency controls'] }
    ];
  }

  const PRODUCTS = [
    { id: 'concord',  name: 'Concord',         icon: 'bank',       color: '#2E6B5E', tagline: 'Mortgage & lending intelligence' },
    { id: 'ap',       name: 'AP Intelligence', icon: 'file-lines', color: '#B8973E', tagline: 'Accounts payable automation' },
    { id: 'provenza', name: 'Provenza',        icon: 'flask',      color: '#7A5BA6', tagline: 'Regulated manufacturing / MES' },
    { id: 'vendor',   name: 'Vendor Resolution', icon: 'link',     color: '#2F6FB0', tagline: 'Vendor master & golden record' },
    { id: 'cortus',   name: 'Cortus',          icon: 'cogs',       color: '#C25D3A', tagline: 'Conversational data intelligence' },
    { id: 'risklens', name: 'Risk Lens',       icon: 'sliders',    color: '#4F7A4A', tagline: 'Probabilistic risk scoring' }
  ];

  const PACKAGES = [].concat(
    pkgsFor('concord', 1499, 3999), pkgsFor('ap', 1799, 4499), pkgsFor('provenza', 2499, 5999),
    pkgsFor('vendor', 999, 2999), pkgsFor('cortus', 799, 2499), pkgsFor('risklens', 1299, 3499)
  );

  const ROLES = [
    { id: 'r_co_applicant', key: 'loan_applicant', label: 'Loan Applicant', productId: 'concord', description: 'Borrower-facing application access.' },
    { id: 'r_co_officer',   key: 'loan_officer',   label: 'Loan Officer',   productId: 'concord', description: 'Originates and manages loan files.' },
    { id: 'r_co_processor', key: 'processor',      label: 'Processor',      productId: 'concord', description: 'Processes and verifies documentation.' },
    { id: 'r_co_uw',        key: 'underwriter',    label: 'Underwriter',    productId: 'concord', description: 'Risk decisioning and conditions.' },
    { id: 'r_co_closer',    key: 'closer',         label: 'Closer',         productId: 'concord', description: 'Closing and funding workflow.' },

    { id: 'r_ap_manager',   key: 'ap_manager',       label: 'AP Manager',         productId: 'ap', description: 'First-level invoice review & approvals.' },
    { id: 'r_ap_clerk',     key: 'ap_clerk',         label: 'AP Clerk',           productId: 'ap', description: 'Invoice ingestion & matching.' },
    { id: 'r_ap_fc',        key: 'finance_controller', label: 'Finance Controller', productId: 'ap', description: 'High-value sign-off & payment release.' },
    { id: 'r_ap_approver',  key: 'approver',         label: 'Approver',           productId: 'ap', description: 'Delegated approval authority.' },

    { id: 'r_pv_client_admin', key: 'client-admin',      label: 'Client Admin',       productId: 'provenza', description: 'Platform-level provisioning and governance for a workspace.' },
    { id: 'r_pv_qa_reviewer', key: 'qa-reviewer',      label: 'QA Reviewer',        productId: 'provenza', description: 'Reviews batches and handles QA workflows.' },
    { id: 'r_pv_cerner',      key: 'cerner',           label: 'Cerner',             productId: 'provenza', description: 'Specialist intake and PA queue operator.' },

    { id: 'r_vr_steward',   key: 'data_steward',  label: 'Data Steward',  productId: 'vendor', description: 'Curates vendor master records.' },
    { id: 'r_vr_admin',     key: 'vendor_admin',  label: 'Vendor Admin',  productId: 'vendor', description: 'Manages SOT push & convergence rules.' },

    { id: 'r_ct_analyst',   key: 'analyst', label: 'Analyst', productId: 'cortus', description: 'Queries data conversationally.' },
    { id: 'r_ct_viewer',    key: 'viewer',  label: 'Viewer',  productId: 'cortus', description: 'Read-only saved queries.' },

    { id: 'r_rl_analyst',   key: 'risk_analyst', label: 'Risk Analyst', productId: 'risklens', description: 'Reviews and explores risk scores.' },
    { id: 'r_rl_admin',     key: 'risk_admin',   label: 'Risk Admin',   productId: 'risklens', description: 'Configures scoring models.' }
  ];

  function M(id, name, pid, icon, cat, url, parent, order) {
    return { id: id, name: name, productId: pid, icon: icon, category: cat, url: url, parentId: parent || null, order: order };
  }
  const MENUS = [
    M('m_co_dash','Dashboard','concord','home','Main','/dashboard',null,0),
    M('m_co_queue','Loan Queue','concord','list','Main','/loan-queue',null,1),
    M('m_co_vault','Document Vault','concord','vault','Main','/document-vault','m_co_queue',0),
    M('m_co_lender','Lender Portal','concord','users','Main','/lender-portal',null,2),
    M('m_co_preclose','Pre-Closing','concord','clipboard-check','Main','/pre-closing',null,3),
    M('m_co_uw','Underwriting','concord','shield','Main','/underwriting',null,4),
    M('m_co_pricing','Pricing Framework','concord','sliders','Settings','/pricing',null,5),
    M('m_co_prefs','Preferences','concord','cog','Settings','/preferences',null,6),
    M('m_co_1003','1003 Form (URLA)','concord','file-lines','Application','/1003-form',null,7),

    M('m_ap_dash','PO Dashboard','ap','home','Main','/po-dashboard',null,0),
    M('m_ap_match','Matching Center','ap','layers','Main','/matching',null,1),
    M('m_ap_exc','Exception Queue','ap','list','Main','/exceptions',null,2),
    M('m_ap_vendor','Vendor Onboarding','ap','users','Main','/vendor-onboarding',null,3),
    M('m_ap_pay','Payment Release','ap','clipboard-check','Main','/payment-release',null,4),
    M('m_ap_inv','Invoice Approval','ap','file-lines','Main','/invoice-approval',null,5),

    M('m_pv_ingestion','Ingestion Queue','provenza','inbox','Main','/app/ingestion',null,1),
    M('m_pv_workbench','QA Workbench','provenza','clipboard-check','Main','/app/workbench',null,2),
    M('m_pv_pa_queue','PA Queue','provenza','list-checks','Main','/app/pa-queue',null,3),
    M('m_pv_recon','Reconciliation','provenza','refresh-cw','Main','/app/reconciliation',null,4),
    M('m_pv_cerner_dispatch','Cerner Dispatch','provenza','send','Integrations','/app/cerner-dispatch',null,5),
    M('m_pv_audit_log','Audit Log','provenza','history','Administration','/app/audit-log',null,6),
    M('m_pv_team_roles','Team & Roles','provenza','users','Administration','/app/team',null,7),

    M('m_vr_master','Vendor Master','vendor','vault','Main','/vendor-master',null,0),
    M('m_vr_conv','Convergence Queue','vendor','layers','Main','/convergence',null,1),
    M('m_vr_cur','Curative Queue','vendor','list','Main','/curative',null,2),
    M('m_vr_sot','SOT Push','vendor','link','Integrations','/sot-push',null,3),

    M('m_ct_chat','Chat Console','cortus','home','Main','/chat',null,0),
    M('m_ct_saved','Saved Queries','cortus','list','Main','/saved',null,1),
    M('m_ct_src','Data Sources','cortus','cogs','Settings','/data-sources',null,2),

    M('m_rl_dash','Risk Dashboard','risklens','home','Main','/risk',null,0),
    M('m_rl_explore','Score Explorer','risklens','layers','Main','/scores',null,1),
    M('m_rl_model','Model Config','risklens','sliders','Settings','/models',null,2)
  ];

  const MAP = [
    ['r_co_officer','m_co_dash'],['r_co_processor','m_co_dash'],['r_co_uw','m_co_dash'],
    ['r_co_officer','m_co_queue'],['r_co_processor','m_co_queue'],
    ['r_co_officer','m_co_vault'],['r_co_processor','m_co_vault'],
    ['r_co_officer','m_co_lender'],
    ['r_co_processor','m_co_preclose'],['r_co_closer','m_co_preclose'],
    ['r_co_uw','m_co_uw'],
    ['r_co_applicant','m_co_1003'],
    ['r_co_officer','m_co_pricing'],
    ['r_co_officer','m_co_prefs'],['r_co_uw','m_co_prefs'],['r_co_processor','m_co_prefs'],

    ['r_ap_manager','m_ap_dash'],['r_ap_clerk','m_ap_dash'],['r_ap_fc','m_ap_dash'],
    ['r_ap_clerk','m_ap_match'],['r_ap_manager','m_ap_match'],
    ['r_ap_manager','m_ap_exc'],['r_ap_clerk','m_ap_exc'],
    ['r_ap_clerk','m_ap_vendor'],
    ['r_ap_fc','m_ap_pay'],['r_ap_manager','m_ap_pay'],
    ['r_ap_manager','m_ap_inv'],['r_ap_approver','m_ap_inv'],

    ['r_pv_client_admin','m_pv_team_roles'],['r_pv_client_admin','m_pv_recon'],['r_pv_client_admin','m_pv_audit_log'],
    ['r_pv_qa_reviewer','m_pv_ingestion'],['r_pv_qa_reviewer','m_pv_workbench'],['r_pv_qa_reviewer','m_pv_recon'],['r_pv_qa_reviewer','m_pv_audit_log'],
    ['r_pv_cerner','m_pv_pa_queue'],['r_pv_cerner','m_pv_recon'],['r_pv_cerner','m_pv_audit_log'],

    ['r_vr_steward','m_vr_master'],['r_vr_admin','m_vr_master'],
    ['r_vr_steward','m_vr_conv'],['r_vr_steward','m_vr_cur'],
    ['r_vr_admin','m_vr_sot'],

    ['r_ct_analyst','m_ct_chat'],['r_ct_viewer','m_ct_chat'],
    ['r_ct_analyst','m_ct_saved'],['r_ct_viewer','m_ct_saved'],
    ['r_ct_analyst','m_ct_src'],

    ['r_rl_analyst','m_rl_dash'],['r_rl_admin','m_rl_dash'],
    ['r_rl_analyst','m_rl_explore'],
    ['r_rl_admin','m_rl_model']
  ].map(function (e) { return { roleId: e[0], menuId: e[1] }; });

  /* platform roles — informational (assignment happens in tenant console) */
  const PLATFORM_ROLES = [
    { id: 'pr_client_admin', key: 'client_admin', label: 'Client Admin', scope: 'platform',
      description: 'Default role for the first registrant of a tenant. No product access until Aurus-admin vets and provisions the client.' },
    { id: 'pr_aurus_admin', key: 'aurus_admin', label: 'Aurus Admin', scope: 'platform',
      description: 'Aurus platform super-admin. Owns the gateway, due diligence, packages/pricing and the product catalog.' }
  ];

  function vrf(type, label, status, note, at) { return { id: uid('v'), type: type, label: label, status: status, note: note || '', at: at || '' }; }
  function ack(type, label, version, accepted, by, at) { return { id: uid('a'), type: type, label: label, version: version, accepted: !!accepted, acceptedBy: by || '', at: at || '' }; }
  function ent(pid, enabled, pkgId, override) {
    return { productId: pid, enabled: !!enabled, packageId: pkgId || null,
      override: override || { type: 'none', value: 0, reason: '', approvedBy: '', at: '' } };
  }
  function reqVerifs(extra) {
    return [vrf('tax_id', 'Tax ID / EIN', 'pending'), vrf('business_reg', 'Business registration', 'pending'), vrf('gov_id', 'Authorized-signer government ID', 'pending')].map(function (v, i) {
      return extra && extra[i] ? Object.assign(v, extra[i]) : v;
    });
  }
  function reqAcks(state) {
    state = state || {};
    return [
      ack('tos', 'Terms of Service', 'v4.2', state.tos, state.tosBy, state.tosAt),
      ack('privacy', 'Privacy Policy', 'v3.1', state.privacy, state.privacyBy, state.privacyAt),
      ack('payment', 'Payment Agreement (agrees to pay)', 'v2.0', state.payment, state.paymentBy, state.paymentAt),
      ack('dpa', 'Data Processing Addendum', 'v1.4', state.dpa, state.dpaBy, state.dpaAt)
    ];
  }

  const CLIENTS = [
    { id: 'c_oakstone', orgName: 'Oakstone Lending', legalName: 'Oakstone Lending LLC', country: 'US', taxId: '',
      contact: { name: 'Sarah Gray', email: 'sgray@oakstone.com', phone: '+1 (415) 555-0102' },
      productRequested: 'concord', status: 'under_review', createdAt: '2h ago',
      verifications: reqVerifs(), acknowledgements: reqAcks({ tos: true, tosBy: 'Sarah Gray', tosAt: '2h ago', privacy: true, privacyBy: 'Sarah Gray', privacyAt: '2h ago' }),
      billing: { cardOnFile: false, last4: '', brand: '', paymentStatus: 'none' },
      entitlements: [], trial: { active: false, days: 7, hoursLeft: 0 },
      activity: [{ at: '2h ago', kind: 'register', text: 'Registered as organization, requested Concord' }] },

    { id: 'c_meridian', orgName: 'Meridian Capital', legalName: 'Meridian Capital Partners Inc.', country: 'US', taxId: '84-2910044',
      contact: { name: 'David Osei', email: 'dosei@meridiancap.com', phone: '+1 (212) 555-0188' },
      productRequested: 'ap', status: 'awaiting_card', createdAt: '6h ago',
      verifications: reqVerifs([{ status: 'verified', note: 'EIN matched IRS TIN match', at: '4h ago' }, { status: 'verified', note: 'Cert of incorporation OK', at: '4h ago' }, { status: 'verified', note: 'Driver license verified', at: '4h ago' }]),
      acknowledgements: reqAcks({ tos: true, tosBy: 'David Osei', tosAt: '6h ago', privacy: true, privacyBy: 'David Osei', privacyAt: '6h ago' }),
      billing: { cardOnFile: false, last4: '', brand: '', paymentStatus: 'none' },
      entitlements: [], trial: { active: false, days: 7, hoursLeft: 0 },
      activity: [{ at: '4h ago', kind: 'verify', text: 'All due-diligence documents verified' }, { at: '6h ago', kind: 'register', text: 'Registered, requested AP Intelligence' }] },

    { id: 'c_summit', orgName: 'Summit Lending', legalName: 'Summit Lending Co.', country: 'US', taxId: '47-7781120',
      contact: { name: 'Maria Lopez', email: 'mlopez@summit.com', phone: '+1 (305) 555-0143' },
      productRequested: 'concord', status: 'provisioned_trial', createdAt: '1d ago',
      verifications: reqVerifs([{ status: 'verified', at: '20h ago' }, { status: 'verified', at: '20h ago' }, { status: 'verified', at: '20h ago' }]),
      acknowledgements: reqAcks({ tos: true, tosBy: 'Maria Lopez', tosAt: '1d ago', privacy: true, privacyBy: 'Maria Lopez', privacyAt: '1d ago', payment: true, paymentBy: 'Maria Lopez', paymentAt: '18h ago' }),
      billing: { cardOnFile: true, last4: '4242', brand: 'Visa', paymentStatus: 'trial' },
      entitlements: [ent('concord', true, 'pk_concord_trial')], trial: { active: true, days: 7, hoursLeft: 144 },
      activity: [{ at: '18h ago', kind: 'provision', text: 'Concord trial provisioned (7 days), card on file' }, { at: '20h ago', kind: 'verify', text: 'Due diligence cleared' }] },

    { id: 'c_helix', orgName: 'Helix Pharma', legalName: 'Helix Pharmaceuticals GmbH', country: 'DE', taxId: 'DE2284410',
      contact: { name: 'Rushabh Shah', email: 'rshah@helixpharma.de', phone: '+49 30 5550 188' },
      productRequested: 'provenza', status: 'under_review', createdAt: '2d ago',
      verifications: reqVerifs([{ status: 'verified', at: '1d ago' }, { status: 'verified', at: '1d ago' }, { status: 'pending' }]),
      acknowledgements: reqAcks({ tos: true, tosBy: 'Rushabh Shah', tosAt: '2d ago', privacy: true, privacyBy: 'Rushabh Shah', privacyAt: '2d ago' }),
      billing: { cardOnFile: false, last4: '', brand: '', paymentStatus: 'none' },
      entitlements: [], trial: { active: false, days: 7, hoursLeft: 0 },
      activity: [{ at: '1d ago', kind: 'verify', text: 'Tax ID & business registration verified; signer ID pending' }, { at: '2d ago', kind: 'register', text: 'Registered, requested Provenza' }] },

    { id: 'c_northwind', orgName: 'Northwind Title', legalName: 'Northwind Title Services LLC', country: 'US', taxId: '32-1100929',
      contact: { name: 'Karan Shah', email: 'kshah@northwind.com', phone: '+1 (206) 555-0166' },
      productRequested: 'concord', status: 'provisioned_trial', createdAt: '5d ago',
      verifications: reqVerifs([{ status: 'verified', at: '5d ago' }, { status: 'verified', at: '5d ago' }, { status: 'verified', at: '5d ago' }]),
      acknowledgements: reqAcks({ tos: true, tosBy: 'Karan Shah', tosAt: '5d ago', privacy: true, privacyBy: 'Karan Shah', privacyAt: '5d ago', payment: true, paymentBy: 'Karan Shah', paymentAt: '5d ago' }),
      billing: { cardOnFile: true, last4: '1881', brand: 'Mastercard', paymentStatus: 'trial' },
      entitlements: [ent('concord', true, 'pk_concord_trial')], trial: { active: true, days: 7, hoursLeft: 28 },
      activity: [{ at: '5d ago', kind: 'provision', text: 'Concord trial provisioned' }] },

    { id: 'c_cedar', orgName: 'Cedar Mortgage', legalName: 'Cedar Mortgage Inc.', country: 'US', taxId: '90-4412277',
      contact: { name: 'Elena Vasquez', email: 'evasquez@cedarmtg.com', phone: '+1 (512) 555-0121' },
      productRequested: 'concord', status: 'provisioned_trial', createdAt: '5d ago',
      verifications: reqVerifs([{ status: 'verified', at: '5d ago' }, { status: 'verified', at: '5d ago' }, { status: 'verified', at: '5d ago' }]),
      acknowledgements: reqAcks({ tos: true, tosBy: 'Elena Vasquez', tosAt: '5d ago', privacy: true, privacyBy: 'Elena Vasquez', privacyAt: '5d ago', payment: true, paymentBy: 'Elena Vasquez', paymentAt: '5d ago' }),
      billing: { cardOnFile: true, last4: '7702', brand: 'Visa', paymentStatus: 'trial' },
      entitlements: [ent('concord', true, 'pk_concord_trial')], trial: { active: true, days: 7, hoursLeft: 41 },
      activity: [{ at: '5d ago', kind: 'provision', text: 'Concord trial provisioned' }] },

    { id: 'c_atlas', orgName: 'Atlas Procurement', legalName: 'Atlas Procurement Group', country: 'US', taxId: '11-9920331',
      contact: { name: 'James Okafor', email: 'jokafor@atlasproc.com', phone: '+1 (646) 555-0199' },
      productRequested: 'ap', status: 'active', createdAt: '38d ago',
      verifications: reqVerifs([{ status: 'verified', at: '37d ago' }, { status: 'verified', at: '37d ago' }, { status: 'verified', at: '37d ago' }]),
      acknowledgements: reqAcks({ tos: true, tosBy: 'James Okafor', tosAt: '38d ago', privacy: true, privacyBy: 'James Okafor', privacyAt: '38d ago', payment: true, paymentBy: 'James Okafor', paymentAt: '36d ago', dpa: true, dpaBy: 'James Okafor', dpaAt: '36d ago' }),
      billing: { cardOnFile: true, last4: '0117', brand: 'Amex', paymentStatus: 'current' },
      entitlements: [ent('ap', true, 'pk_ap_pro', { type: 'percent', value: 15, reason: 'Launch partner discount', approvedBy: 'Kartar Singh', at: '36d ago' })],
      trial: { active: false, days: 7, hoursLeft: 0 },
      activity: [{ at: '36d ago', kind: 'convert', text: 'Converted to AP Professional with 15% partner discount' }, { at: '37d ago', kind: 'verify', text: 'Due diligence cleared' }] }
  ];

  const SEED = { products: PRODUCTS, packages: PACKAGES, roles: ROLES, menus: MENUS, mappings: MAP, platformRoles: PLATFORM_ROLES, clients: CLIENTS };

  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch (e) {}
    const fresh = JSON.parse(JSON.stringify(SEED)); persist(fresh); return fresh;
  }
  function persist(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} }
  let db = load();

  const REQ_VERIFS = ['tax_id', 'business_reg', 'gov_id'];
  const REQ_ACKS = ['tos', 'privacy', 'payment'];

  const Store = {
    reset() { db = JSON.parse(JSON.stringify(SEED)); persist(db); return db; },
    all() { return db; },

    /* ---- products ---- */
    products() { return db.products.slice(); },
    product(id) { return db.products.find(function (p) { return p.id === id; }); },
    saveProduct(p) {
      if (p.id && this.product(p.id)) { const i = db.products.findIndex(function (x) { return x.id === p.id; }); db.products[i] = Object.assign({}, db.products[i], p); }
      else { p.id = p.id || uid('prod'); db.products.push(p); }
      persist(db); return p;
    },

    /* ---- packages / pricing ---- */
    packages(productId) { return db.packages.filter(function (k) { return !productId || k.productId === productId; }); },
    package(id) { return db.packages.find(function (k) { return k.id === id; }); },
    savePackage(k) {
      if (k.id && this.package(k.id)) { const i = db.packages.findIndex(function (x) { return x.id === k.id; }); db.packages[i] = Object.assign({}, db.packages[i], k); }
      else { k.id = uid('pk'); db.packages.push(k); }
      persist(db); return k;
    },
    deletePackage(id) { db.packages = db.packages.filter(function (k) { return k.id !== id; }); persist(db); },

    /* ---- roles ---- */
    roles(productId) { return db.roles.filter(function (r) { return !productId || r.productId === productId; }); },
    role(id) { return db.roles.find(function (r) { return r.id === id; }); },
    platformRoles() { return db.platformRoles.slice(); },
    saveRole(role) {
      if (role.id && this.role(role.id)) { const i = db.roles.findIndex(function (r) { return r.id === role.id; }); db.roles[i] = Object.assign({}, db.roles[i], role); }
      else { role.id = uid('r'); db.roles.push(role); }
      persist(db); return role;
    },
    deleteRole(id) { db.roles = db.roles.filter(function (r) { return r.id !== id; }); db.mappings = db.mappings.filter(function (m) { return m.roleId !== id; }); persist(db); },

    /* ---- menus ---- */
    menus(productId) {
      return db.menus.filter(function (m) { return !productId || m.productId === productId; })
        .slice().sort(function (a, b) { return (a.order - b.order) || a.name.localeCompare(b.name); });
    },
    menu(id) { return db.menus.find(function (m) { return m.id === id; }); },
    saveMenu(menu) {
      if (menu.id && this.menu(menu.id)) { const i = db.menus.findIndex(function (m) { return m.id === menu.id; }); db.menus[i] = Object.assign({}, db.menus[i], menu); }
      else { menu.id = uid('m'); db.menus.push(menu); }
      persist(db); return menu;
    },
    deleteMenu(id) {
      db.menus = db.menus.filter(function (m) { return m.id !== id; });
      db.menus.forEach(function (m) { if (m.parentId === id) m.parentId = null; });
      db.mappings = db.mappings.filter(function (mp) { return mp.menuId !== id; });
      persist(db);
    },

    /* ---- mappings ---- */
    isMapped(roleId, menuId) { return db.mappings.some(function (m) { return m.roleId === roleId && m.menuId === menuId; }); },
    toggleMapping(roleId, menuId, on) {
      const exists = this.isMapped(roleId, menuId); const want = (typeof on === 'boolean') ? on : !exists;
      if (want && !exists) db.mappings.push({ roleId: roleId, menuId: menuId });
      if (!want && exists) db.mappings = db.mappings.filter(function (m) { return !(m.roleId === roleId && m.menuId === menuId); });
      persist(db); return want;
    },
    menusForRole(roleId) { const ids = db.mappings.filter(function (m) { return m.roleId === roleId; }).map(function (m) { return m.menuId; }); return db.menus.filter(function (m) { return ids.indexOf(m.id) >= 0; }); },
    rolesForMenu(menuId) { const ids = db.mappings.filter(function (m) { return m.menuId === menuId; }).map(function (m) { return m.roleId; }); return db.roles.filter(function (r) { return ids.indexOf(r.id) >= 0; }); },
    setRoleMenus(roleId, menuIds) { db.mappings = db.mappings.filter(function (m) { return m.roleId !== roleId; }); menuIds.forEach(function (mid) { db.mappings.push({ roleId: roleId, menuId: mid }); }); persist(db); },
    setMenuRoles(menuId, roleIds) { db.mappings = db.mappings.filter(function (m) { return m.menuId !== menuId; }); roleIds.forEach(function (rid) { db.mappings.push({ roleId: rid, menuId: menuId }); }); persist(db); },

    /* ---- nav tree for a single role (catalog QA; no user dimension) ---- */
    navForRole(roleId) {
      const role = this.role(roleId); if (!role) return [];
      const pid = role.productId;
      const set = {}; db.mappings.forEach(function (m) { if (m.roleId === roleId) set[m.menuId] = true; });
      let menus = db.menus.filter(function (m) { return m.productId === pid && set[m.id]; });
      const have = {}; menus.forEach(function (m) { have[m.id] = true; });
      menus.forEach(function (m) { if (m.parentId && !have[m.parentId]) { const p = db.menus.find(function (x) { return x.id === m.parentId; }); if (p) { menus.push(p); have[p.id] = true; } } });
      const byParent = {}; menus.forEach(function (m) { (byParent[m.parentId || 'root'] = byParent[m.parentId || 'root'] || []).push(m); });
      function sortFn(a, b) { return (a.order - b.order) || a.name.localeCompare(b.name); }
      function build(k) { return (byParent[k] || []).sort(sortFn).map(function (m) { return { menu: m, children: build(m.id) }; }); }
      return build('root');
    },

    /* ---- clients ---- */
    clients() { return db.clients.slice(); },
    client(id) { return db.clients.find(function (c) { return c.id === id; }); },
    saveClient(c) {
      if (c.id && this.client(c.id)) { const i = db.clients.findIndex(function (x) { return x.id === c.id; }); db.clients[i] = Object.assign({}, db.clients[i], c); }
      else {
        c.id = uid('c');
        c.verifications = c.verifications || reqVerifs();
        c.acknowledgements = c.acknowledgements || reqAcks();
        c.billing = c.billing || { cardOnFile: false, last4: '', brand: '', paymentStatus: 'none' };
        c.entitlements = c.entitlements || [];
        c.trial = c.trial || { active: false, days: 7, hoursLeft: 0 };
        c.activity = c.activity || [];
        c.status = c.status || 'registered';
        c.createdAt = c.createdAt || 'just now';
        db.clients.push(c);
      }
      persist(db); return c;
    },
    deleteClient(id) { db.clients = db.clients.filter(function (c) { return c.id !== id; }); persist(db); },
    addActivity(id, kind, text) { const c = this.client(id); if (!c) return; c.activity.unshift({ at: 'just now', kind: kind, text: text }); persist(db); },

    /* gates: the four conditions the Aurus-admin holds */
    gates(id) {
      const c = this.client(id); if (!c) return {};
      const verified = REQ_VERIFS.every(function (t) { const v = c.verifications.find(function (x) { return x.type === t; }); return v && v.status === 'verified'; });
      const acks = REQ_ACKS.every(function (t) { const a = c.acknowledgements.find(function (x) { return x.type === t; }); return a && a.accepted; });
      const card = !!c.billing.cardOnFile;
      const products = c.entitlements.some(function (e) { return e.enabled && e.packageId; });
      const trialExpired = c.trial.active && c.trial.hoursLeft <= 0;
      return { verified: verified, ack: acks, card: card, products: products, trialExpired: trialExpired, open: verified && acks && card && products && !trialExpired };
    },

    setVerification(id, vId, status, note) {
      const c = this.client(id); if (!c) return; const v = c.verifications.find(function (x) { return x.id === vId; }); if (!v) return;
      v.status = status; v.note = note || v.note; v.at = 'just now';
      this.addActivity(id, 'verify', (status === 'verified' ? 'Verified' : status === 'rejected' ? 'Rejected' : 'Reset') + ': ' + v.label);
      persist(db);
    },
    setAck(id, ackId, accepted, by) {
      const c = this.client(id); if (!c) return; const a = c.acknowledgements.find(function (x) { return x.id === ackId; }); if (!a) return;
      a.accepted = !!accepted; a.acceptedBy = accepted ? (by || c.contact.name) : ''; a.at = accepted ? 'just now' : '';
      this.addActivity(id, 'ack', (accepted ? 'Acknowledged' : 'Cleared') + ': ' + a.label + ' (' + a.version + ')');
      persist(db);
    },
    setCard(id, brand, last4) {
      const c = this.client(id); if (!c) return;
      if (brand) { c.billing.cardOnFile = true; c.billing.brand = brand; c.billing.last4 = last4 || '0000'; c.billing.paymentStatus = c.billing.paymentStatus === 'none' ? 'pending' : c.billing.paymentStatus; this.addActivity(id, 'card', brand + ' card ending ' + (last4 || '0000') + ' added'); }
      else { c.billing.cardOnFile = false; c.billing.brand = ''; c.billing.last4 = ''; c.billing.paymentStatus = 'none'; this.addActivity(id, 'card', 'Card removed'); }
      persist(db);
    },

    setEntitlement(id, productId, patch) {
      const c = this.client(id); if (!c) return;
      let e = c.entitlements.find(function (x) { return x.productId === productId; });
      if (!e) { e = ent(productId, false, null); c.entitlements.push(e); }
      Object.assign(e, patch);
      if (patch.override) e.override = Object.assign({ type: 'none', value: 0, reason: '', approvedBy: '', at: '' }, patch.override);
      persist(db); return e;
    },

    effectivePrice(productId, packageId, override) {
      const k = this.package(packageId); if (!k) return { base: 0, final: 0, monthly: 0 };
      const base = k.priceMonthly;
      let final = base;
      if (override && override.type === 'percent') final = Math.round(base * (1 - (override.value || 0) / 100));
      else if (override && override.type === 'fixed') final = Math.max(0, base - (override.value || 0));
      else if (override && override.type === 'custom') final = override.value || 0;
      return { base: base, final: final };
    },

    /* lifecycle actions */
    startTrial(id, productId, packageId) {
      const c = this.client(id); if (!c) return;
      const k = packageId ? this.package(packageId) : this.packages(productId).find(function (x) { return x.tier === 'trial'; });
      this.setEntitlement(id, productId, { enabled: true, packageId: k.id });
      c.trial = { active: true, days: k.trialDays || 7, hoursLeft: (k.trialDays || 7) * 24 };
      c.status = 'provisioned_trial';
      c.billing.paymentStatus = 'trial';
      this.addActivity(id, 'provision', this.product(productId).name + ' trial provisioned (' + (k.trialDays || 7) + ' days)');
      persist(db);
    },
    convertToPaid(id, productId, packageId, override) {
      const c = this.client(id); if (!c) return;
      this.setEntitlement(id, productId, { enabled: true, packageId: packageId, override: override });
      c.trial = { active: false, days: 7, hoursLeft: 0 };
      c.status = 'active'; c.billing.paymentStatus = 'current';
      const k = this.package(packageId);
      this.addActivity(id, 'convert', 'Converted to ' + this.product(productId).name + ' ' + (k ? k.name : '') + (override && override.type !== 'none' ? ' with discount' : ''));
      persist(db);
    },
    suspend(id) { const c = this.client(id); if (!c) return; c._prev = c.status; c.status = 'suspended'; this.addActivity(id, 'suspend', 'Access suspended by Aurus-admin'); persist(db); },
    reinstate(id) { const c = this.client(id); if (!c) return; c.status = c._prev || 'active'; this.addActivity(id, 'reinstate', 'Access reinstated'); persist(db); },
    disable(id) { const c = this.client(id); if (!c) return; c.status = 'expired'; c.trial.active = false; c.trial.hoursLeft = 0; c.entitlements.forEach(function (e) { e.enabled = false; }); this.addActivity(id, 'disable', 'All access disabled'); persist(db); },

    /* dashboard rollup — driven by lifecycle status so KPIs match badges */
    dashboard() {
      let pendingReview = 0, awaitingCard = 0, inTrial = 0, active = 0, expiringSoon = 0, suspended = 0;
      db.clients.forEach(function (c) {
        if (c.status === 'registered' || c.status === 'under_review') pendingReview++;
        if (c.status === 'awaiting_card') awaitingCard++;
        if (c.trial.active && c.trial.hoursLeft > 0) { inTrial++; if (c.trial.hoursLeft <= 48) expiringSoon++; }
        if (c.status === 'active') active++;
        if (c.status === 'suspended') suspended++;
      });
      return { pendingReview: pendingReview, awaitingCard: awaitingCard, inTrial: inTrial, active: active, expiringSoon: expiringSoon, suspended: suspended, total: db.clients.length };
    },

    counts() {
      return { products: db.products.length, menus: db.menus.length, roles: db.roles.length,
        mappings: db.mappings.length, packages: db.packages.length, clients: db.clients.length };
    }
  };

  global.Store = Store;
})(window);
