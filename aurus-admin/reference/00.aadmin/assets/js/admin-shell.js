/* admin-shell.js — Aurus Product Admin chrome.
   Collapsible navy rail (hamburger + per-section + parent/child), per-user
   preferences persistence, standard AurusTopNav/Footer wiring, and shared
   render helpers (pageHead, kpi, card, gates, statusPill, money). */
(function (global) {
  'use strict';
  const PROD_KEY = 'aurus_admin_product';
  const PREF_KEY = 'aurus_admin_prefs';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return '$' + Number(n || 0).toLocaleString('en-US'); }

  const SV = {
    dashboard:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3.5" y="3.5" width="7" height="7" rx="1.3"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.3"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.3"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.3"/></svg>',
    inbox:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 13h4l1.5 3h7L17 13h4"/><path d="M3 13 5 5h14l2 8v6H3z"/></svg>',
    building:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M8 7h2M8 11h2M8 15h2M14 7h2M14 11h2M14 15h2"/></svg>',
    shieldcheck:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
    card:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M6 14h4"/></svg>',
    apps:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3.5" y="3.5" width="7" height="7" rx="1.3"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.3"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.3"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.3"/></svg>',
    list:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>',
    shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
    link:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9 13a4 4 0 0 0 6 .5l2.5-2.5a4 4 0 0 0-5.7-5.7L10.5 6.5"/><path d="M15 11a4 4 0 0 0-6-.5L6.5 13a4 4 0 0 0 5.7 5.7L13.5 17.5"/></svg>',
    package:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/></svg>',
    eye:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    gauge:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 15a8 8 0 1 1 16 0"/><path d="M12 15l4-4"/></svg>',
    bag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/></svg>',
    plug:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0z M12 16v5"/></svg>',
    history:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4v4h4"/><path d="M12 8v4l3 2"/></svg>',
    cert:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><circle cx="12" cy="9" r="5"/><path d="M9 13l-1.5 7L12 18l4.5 2L15 13"/></svg>',
    settings:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.5 5.5l2 2M16.5 16.5l2 2M5.5 18.5l2-2M16.5 7.5l2-2"/></svg>',
    caret:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>',
    menu:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg>',
    x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };

  function getProduct() {
    const saved = localStorage.getItem(PROD_KEY); const products = Store.products();
    if (saved && products.some(function (p) { return p.id === saved; })) return saved;
    return products[0].id;
  }
  function setProduct(id) { localStorage.setItem(PROD_KEY, id); }

  function getPrefs() {
    try { const r = localStorage.getItem(PREF_KEY); if (r) return JSON.parse(r); } catch (e) {}
    return { railCollapsed: false, landing: 'index.html', sections: {} };
  }
  function setPrefs(p) { try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) {} }
  function setPref(k, v) { const p = getPrefs(); p[k] = v; setPrefs(p); }
  function sectionOpen(label) { const p = getPrefs(); return p.sections[label] !== false; }
  function setSectionOpen(label, open) { const p = getPrefs(); p.sections = p.sections || {}; p.sections[label] = open; setPrefs(p); }

  function NAV() {
    const d = Store.dashboard();
    const pendVerify = Store.clients().filter(function (c) { return c.verifications.some(function (v) { return v.status === 'pending'; }); }).length;
    return [
      { label: 'Overview', items: [
        { id: 'home', label: 'Command center', href: 'index.html', icon: 'dashboard' }
      ]},
      { label: 'Client lifecycle', items: [
        { id: 'queue', label: 'Provisioning queue', href: 'queue.html', icon: 'inbox', badge: d.pendingReview, tone: 'red' },
        { id: 'clients', label: 'Clients', href: 'clients.html', icon: 'building' },
        { id: 'diligence', label: 'Due diligence', href: 'diligence.html', icon: 'shieldcheck', badge: pendVerify, tone: 'amber' },
        { id: 'billing', label: 'Billing & payments', href: 'billing.html', icon: 'card' }
      ]},
      { label: 'Product config', items: [
        { id: 'products', label: 'Products', href: 'products.html', icon: 'apps' },
        { id: 'menus', label: 'Menus', href: 'menus.html', icon: 'list', badge: Store.menus(getProduct()).length },
        { id: 'roles', label: 'Roles', href: 'roles.html', icon: 'shield', badge: Store.roles(getProduct()).length },
        { id: 'mapping', label: 'Role \u00d7 menu', href: 'mapping.html', icon: 'link' },
        { id: 'packages', label: 'Packages & pricing', href: 'packages.html', icon: 'package' },
        { id: 'preview', label: 'Nav preview', href: 'preview.html', icon: 'eye' }
      ]},
      { label: 'Platform', items: [
        { id: 'usage', label: 'Usage & credits', href: 'usage.html', icon: 'gauge' },
        { id: 'catalog', label: 'Solution catalog', href: 'catalog.html', icon: 'bag' },
        { id: 'integrations', label: 'Integrations', href: 'integrations.html', icon: 'plug' },
        { id: 'audit', label: 'Audit log', href: 'audit.html', icon: 'history' },
        { id: 'compliance', label: 'Compliance', href: 'compliance.html', icon: 'cert' }
      ]},
      { label: 'Settings', items: [
        { id: 'preferences', label: 'Preferences', href: 'preferences.html', icon: 'settings' }
      ]}
    ];
  }

  let _collapsed = getPrefs().railCollapsed;

  function railHTML(activeId) {
    const cur = Store.product(getProduct());
    const products = Store.products();
    const nav = NAV().map(function (sec) {
      const open = sectionOpen(sec.label);
      const items = sec.items.map(function (it) {
        const active = it.id === activeId ? ' active' : '';
        const badge = (it.badge != null && it.badge !== '' && it.badge !== 0)
          ? '<span class="dk-count ' + (it.tone || '') + '">' + it.badge + '</span>' : '';
        return '<a class="dk-item' + active + '" href="' + it.href + '">' + (SV[it.icon] || SV.dashboard) +
          '<span class="dk-item-label">' + esc(it.label) + '</span>' + badge + '</a>';
      }).join('');
      return '<div class="dk-section' + (open ? '' : ' collapsed') + '" data-sec="' + esc(sec.label) + '">' +
        '<div class="dk-section-hdr" onclick="Shell.toggleSection(this)"><div class="dk-section-label">' + esc(sec.label) + '</div>' +
        '<div class="dk-section-caret">' + SV.caret + '</div></div>' +
        '<div class="dk-section-items">' + items + '</div></div>';
    }).join('');

    const ctxOpts = products.map(function (p) {
      const on = p.id === cur.id;
      return '<div class="dk-ctx-opt' + (on ? ' active' : '') + '" data-pid="' + p.id + '">' +
        '<span class="dk-ctx-dot" style="background:' + p.color + '"></span>' + esc(p.name) +
        (on ? '<span class="ck">' + SV.check + '</span>' : '') + '</div>';
    }).join('');

    return '<div class="dk-logo-wrap">' +
        '<button class="dk-burger" onclick="Shell.toggleRail()" aria-label="Toggle navigation">' + SV.menu + '</button>' +
        '<div class="dk-logo-mark" onclick="location.href=(Shell.getPrefs().landing||\'index.html\')" title="Aurus.ai Admin">' +
          '<span class="dk-logo-fallback">AURUS<span style="color:#fff;font-weight:700">.AI</span></span></div>' +
      '</div>' +
      '<div class="dk-nav-scroll">' + nav + '</div>' +
      '<div class="dk-rail-foot">' +
        '<div class="dk-ctx-label">Config product context</div>' +
        '<div class="dk-ctx-trigger" id="ctxTrig"><span class="dk-ctx-dot" style="background:' + cur.color + '"></span>' +
          '<span class="dk-ctx-name">' + esc(cur.name) + '</span><span class="dk-ctx-caret">' + SV.caret + '</span></div>' +
        '<div class="dk-ctx-dd" id="ctxDd"><div class="dk-ctx-dd-hdr">Switch product context</div>' + ctxOpts + '</div>' +
      '</div>';
  }

  const Shell = {
    esc: esc, money: money, SV: SV,
    icon: function (n, s) { return AurusIcons.svg(n, s); },
    getProduct: getProduct, setProduct: setProduct, productObj: function () { return Store.product(getProduct()); },
    getPrefs: getPrefs, setPref: setPref,

    mount: function (opts) {
      opts = opts || {};
      const cur = Store.product(getProduct());
      document.body.insertAdjacentHTML('afterbegin',
        '<aside id="sidenav-root"' + (_collapsed ? ' class="collapsed"' : '') + '>' + railHTML(opts.active) + '</aside>' +
        '<div class="main"><header id="topnav-root"></header>' +
          '<main class="dk-content"><div id="pageWrap"></div></main><div id="footer-root"></div></div>');
      document.body.insertAdjacentHTML('beforeend',
        '<div class="adm-toastwrap" id="toastWrap"></div><div class="adm-backdrop" id="modalHost"></div>');

      const crumbs = [{ label: 'Aurus admin', href: 'index.html' }].concat(opts.crumbs || []);
      AurusTopNav.init({ org: opts.org || 'Aurus.ai \u00b7 Platform admin', subtitle: 'Powered by Aurus', crumbs: crumbs, credits: null, search: opts.search || 'Search clients, products, roles\u2026', user: { initials: 'KS' } });
      AurusFooter.init({ site: 'Aurus.ai \u00b7 Platform admin', version: 'v0.2' });

      this._wireRail();
      return document.getElementById('pageWrap');
    },

    _wireRail: function () {
      const trig = document.getElementById('ctxTrig'), dd = document.getElementById('ctxDd');
      if (trig && dd) {
        trig.addEventListener('click', function (e) {
          e.stopPropagation();
          if (dd.classList.contains('open')) { dd.classList.remove('open'); return; }
          if (dd.parentNode !== document.body) document.body.appendChild(dd);
          const r = trig.getBoundingClientRect(); dd.style.visibility = 'hidden'; dd.classList.add('open');
          const h = dd.offsetHeight; dd.style.top = (r.top - h - 6) + 'px'; dd.style.left = r.left + 'px'; dd.style.width = Math.max(r.width, 200) + 'px'; dd.style.visibility = 'visible';
          const close = function (ev) { if (!trig.contains(ev.target) && !dd.contains(ev.target)) { dd.classList.remove('open'); document.removeEventListener('click', close); } };
          setTimeout(function () { document.addEventListener('click', close); }, 0);
        });
        Array.prototype.forEach.call(dd.querySelectorAll('.dk-ctx-opt'), function (opt) {
          opt.addEventListener('click', function () { setProduct(opt.getAttribute('data-pid')); location.reload(); });
        });
      }
    },

    toggleRail: function () {
      _collapsed = !_collapsed; setPref('railCollapsed', _collapsed);
      const el = document.getElementById('sidenav-root'); if (el) el.classList.toggle('collapsed', _collapsed);
      const dd = document.getElementById('ctxDd'); if (dd) dd.classList.remove('open');
    },
    toggleSection: function (hdr) {
      const sec = hdr.closest('.dk-section'); const open = !sec.classList.contains('collapsed');
      sec.classList.toggle('collapsed', open); setSectionOpen(sec.getAttribute('data-sec'), !open);
    },

    /* ---- shared render helpers ---- */
    pageHead: function (o) {
      o = o || {};
      return '<div class="dk-headline"><div class="dk-headline-left">' +
        (o.eyebrow ? '<div class="dk-eyebrow">' + esc(o.eyebrow) + '</div>' : '') +
        '<h1 class="dk-title">' + (o.title || '') + (o.em ? ' <em>' + esc(o.em) + '</em>' : '') + '</h1>' +
        (o.sub ? '<div class="dk-subtitle">' + esc(o.sub) + '</div>' : '') +
        '</div>' + (o.actions ? '<div class="ph-actions">' + o.actions + '</div>' : '') + '</div>';
    },
    kpi: function (label, val, sub, tone) {
      return '<div class="dk-kpi"><div class="dk-kpi-lbl">' + esc(label) + '</div>' +
        '<div class="dk-kpi-val' + (tone ? ' ' + tone : '') + '">' + val + '</div>' +
        (sub ? '<div class="dk-kpi-sub">' + esc(sub) + '</div>' : '') + '</div>';
    },
    card: function (title, body, meta) {
      return '<div class="adm-card"><div class="adm-chdr"><span class="adm-ctitle">' + esc(title) + '</span>' +
        (meta ? '<span style="margin-left:auto">' + meta + '</span>' : '') + '</div>' + body + '</div>';
    },
    empty: function (icon, title, desc, action) {
      return '<div class="adm-card"><div class="adm-empty"><div class="ei">' + this.icon(icon, 24) + '</div>' +
        '<h3>' + esc(title) + '</h3><p>' + esc(desc) + '</p>' + (action || '') + '</div></div>';
    },
    lifecycle: function (status) {
      const m = { registered: ['Registered', 'neutral'], under_review: ['Under review', 'warn'],
        awaiting_card: ['Awaiting card', 'info'], provisioned_trial: ['Trial', 'trial'],
        active: ['Active', 'ok'], suspended: ['Suspended', 'warn'], expired: ['Expired', 'crit'] };
      const x = m[status] || [status, 'neutral'];
      return '<span class="adm-life L-' + x[1] + '">' + esc(x[0]) + '</span>';
    },
    gateChips: function (clientId, compact) {
      const g = Store.gates(clientId);
      const defs = [['verified', 'shield', 'Due diligence'], ['ack', 'clipboard-check', 'Acknowledgements'], ['card', 'credit-card', 'Card on file'], ['products', 'apps', 'Products enabled']];
      return '<div class="adm-gaterow">' + defs.map(function (d) {
        const ok = g[d[0]];
        return '<span class="adm-gate ' + (ok ? 'ok' : 'no') + '" title="' + d[2] + (ok ? ' — cleared' : ' — pending') + '">' +
          AurusIcons.svg(ok ? 'check' : d[1], 13) + (compact ? '' : '<span>' + d[2] + '</span>') + '</span>';
      }).join('') + '</div>';
    },

    toast: function (msg, icon) {
      const wrap = document.getElementById('toastWrap'); const el = document.createElement('div');
      el.className = 'adm-toast'; el.innerHTML = (icon === 'x' ? SV.x : SV.check) + '<span>' + esc(msg) + '</span>';
      wrap.appendChild(el); setTimeout(function () { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; setTimeout(function () { el.remove(); }, 260); }, 2000);
    },
    openModal: function (opts) {
      const host = document.getElementById('modalHost');
      host.innerHTML = '<div class="adm-modal' + (opts.wide ? ' wide' : '') + '"><div class="adm-modal-head"><h3>' + esc(opts.title) + '</h3><div class="sp"></div>' +
        '<button class="adm-iconbtn" id="modalClose" aria-label="Close">' + SV.x + '</button></div>' +
        '<div class="adm-modal-body" id="modalBody">' + opts.body + '</div>' + (opts.footer ? '<div class="adm-modal-foot">' + opts.footer + '</div>' : '') + '</div>';
      host.classList.add('open');
      const close = function () { host.classList.remove('open'); host.innerHTML = ''; document.removeEventListener('keydown', onKey); };
      function onKey(e) { if (e.key === 'Escape') close(); }
      document.getElementById('modalClose').addEventListener('click', close);
      host.addEventListener('mousedown', function (e) { if (e.target === host) close(); });
      document.addEventListener('keydown', onKey); host._close = close; return host;
    },
    closeModal: function () { const h = document.getElementById('modalHost'); if (h && h._close) h._close(); },
    confirm: function (opts, onYes) {
      this.openModal({ title: opts.title || 'Please confirm',
        body: '<p style="margin:0;color:var(--text-2);font-size:13px;line-height:1.5">' + esc(opts.message) + '</p>',
        footer: '<button class="dk-btn" id="cfNo">Cancel</button><button class="dk-btn primary" id="cfYes"' + (opts.danger ? ' style="background:var(--red);border-color:var(--red);color:#fff"' : '') + '>' + esc(opts.confirmLabel || 'Confirm') + '</button>' });
      document.getElementById('cfNo').addEventListener('click', this.closeModal.bind(this));
      document.getElementById('cfYes').addEventListener('click', function () { Shell.closeModal(); onYes(); });
    }
  };

  global.Shell = Shell;
})(window);
