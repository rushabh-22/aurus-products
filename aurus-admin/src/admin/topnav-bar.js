/**
 * topnav-bar.js — Aurus Pharma Top Navigation + Live SORs strip
 *
 * Usage:
 *   AurusTopNav.init({
 *     title, org, subtitle, crumbs, search, credits, user, sorBar
 *   })
 */

(function () {
  'use strict';

  /* ═══════════════════════════════════════════
     CSS
  ═══════════════════════════════════════════ */
  var CSS = [
    '#topnav-root{height:60px;background:#fff;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;padding:0 20px;gap:10px;flex-shrink:0;position:relative;z-index:50}',

    /* org block */
    '.dk-org-block{display:flex;flex-direction:column;gap:0;min-width:0;flex-shrink:0}',
    '.dk-org-name{font-size:14.5px;font-weight:600;letter-spacing:-.3px;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px;line-height:1.2}',
    '.dk-org-sub{font-size:9.5px;color:#94a3b8;display:flex;align-items:center;gap:3px;white-space:nowrap;margin-top:1px}',
    '.dk-page-crumb{font-size:9.5px;color:#94a3b8;display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:1px}',
    '.dk-page-crumb a{color:#3b82f6;text-decoration:none;cursor:pointer}',
    '.dk-page-crumb a:hover{text-decoration:underline}',
    '.dk-page-crumb span.sep{color:#cbd5e1;margin:0 4px}',
    '.dk-page-crumb .current{color:#0f172a;font-weight:500}',

    /* search */
    '.dk-search{width:340px;max-width:340px;position:relative;margin-left:18px}',
    '.dk-search input{width:100%;padding:7px 12px 7px 32px;border:1px solid #e2e8f0;border-radius:8px;font-size:12px;color:#475569;background:#f2f5fa;outline:none;font-family:inherit;transition:border .15s,background .15s}',
    '.dk-search input:focus{border-color:#061C39;background:#fff}',
    '.dk-search input::placeholder{color:#94a3b8}',
    '.dk-search-icon{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:#94a3b8;pointer-events:none}',
    '.dk-search-icon svg{width:13px;height:13px;display:block}',

    /* credits pill */
    '.dk-credits{display:flex;flex-direction:column;align-items:center;gap:0;padding:3px 11px;border-radius:8px;border:1px solid #e2e8f0;background:#f2f5fa;flex-shrink:0;white-space:nowrap;margin-left:auto}',
    '.dk-credits-label{font-size:7.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:#94a3b8;line-height:1.2}',
    '.dk-credits-val{font-family:"JetBrains Mono","DM Mono",monospace;font-size:13px;font-weight:700;color:#0f172a;line-height:1.1}',
    '.dk-credits-sub{font-size:8px;color:#94a3b8;line-height:1}',

    /* action row */
    '.dk-hdr-actions{display:flex;align-items:center;gap:4px;flex-shrink:0}',
    '.dk-hdr-btn{width:32px;height:32px;border-radius:8px;border:1px solid #e2e8f0;background:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;color:#475569;position:relative;transition:all .15s;flex-shrink:0;font-family:inherit}',
    '.dk-hdr-btn:hover{background:#f2f5fa;border-color:#cbd5e1}',
    '.dk-hdr-btn svg{width:14px;height:14px}',
    '.dk-notif-dot{position:absolute;top:5px;right:5px;width:6px;height:6px;background:#ef4444;border-radius:50%;border:1.5px solid #fff}',
    '.dk-cortus-btn{padding:0 14px;height:32px;background:#061C39;color:#FFC000;border:none;border-radius:8px;font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit;display:flex;align-items:center;gap:5px;transition:filter .15s;white-space:nowrap;flex-shrink:0}',
    '.dk-cortus-btn:hover{filter:brightness(1.12)}',
    '.dk-cortus-btn svg{width:12px;height:12px}',
    '.dk-hdr-avatar{width:32px;height:32px;border-radius:50%;background:#061C39;color:#FFC000;border:2px solid #e2e8f0;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex-shrink:0;cursor:pointer;transition:border .15s;font-family:inherit}',
    '.dk-hdr-avatar:hover{border-color:#061C39}',

    /* SOR strip */
    '#sorbar-root{background:#fff;border-bottom:1px solid #e2e8f0;padding:0 20px;display:flex;align-items:center;gap:5px;height:34px;flex-shrink:0;overflow:hidden}',
    '.dk-sor-lbl{font-size:9.5px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:#94a3b8;margin-right:4px;white-space:nowrap}',
    '.dk-sor-chip{display:flex;align-items:center;gap:4px;padding:2px 9px;border-radius:20px;border:1px solid #e2e8f0;font-size:10px;font-weight:500;color:#475569;white-space:nowrap;flex-shrink:0}',
    '.dk-sor-chip.edi{border-color:rgba(255,192,0,.35);background:#fff8e1;color:#92650a}',
    '.dk-sor-dot{width:5px;height:5px;border-radius:50%;flex-shrink:0}',
    '.dk-dot-live{background:#10b981}',
    '.dk-dot-warn{background:#f59e0b}',
    '.dk-dot-off{background:#cbd5e1}',
    '@keyframes dk-pulse-top{0%,100%{opacity:1}50%{opacity:.35}}',
    '.dk-pulse-top{animation:dk-pulse-top 2s infinite}',
    '.dk-sor-divider{width:1px;height:16px;background:#e2e8f0;margin:0 2px;flex-shrink:0}',
    '.dk-sor-right{margin-left:auto;font-size:10px;color:#94a3b8;display:flex;align-items:center;gap:4px;white-space:nowrap}',
    '.dk-sor-right svg{width:11px;height:11px;flex-shrink:0}',
    '.dk-sor-right .hl-green{color:#10b981;font-weight:600}',
    '.dk-sor-right .hl-red{color:#ef4444;font-weight:600}',
    '.dk-sor-right .hl-amber{color:#f59e0b;font-weight:600}',

    /* sign-out modal */
    '.dk-signout-overlay{position:fixed;inset:0;background:rgba(6,28,57,.55);backdrop-filter:blur(6px);z-index:9998;display:flex;align-items:center;justify-content:center;opacity:0;pointer-events:none;transition:opacity .2s}',
    '.dk-signout-overlay.open{opacity:1;pointer-events:all}',
    '.dk-signout-card{background:#fff;border-radius:14px;width:340px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.25);transform:translateY(10px);transition:transform .22s;font-family:inherit}',
    '.dk-signout-overlay.open .dk-signout-card{transform:translateY(0)}',
    '.dk-signout-top{padding:20px 22px 16px;border-bottom:1px solid #e2e8f0}',
    '.dk-signout-icon{width:38px;height:38px;border-radius:10px;background:rgba(6,28,57,.07);display:flex;align-items:center;justify-content:center;margin-bottom:12px}',
    '.dk-signout-icon svg{width:18px;height:18px;color:#061C39}',
    '.dk-signout-h{font-size:15px;font-weight:700;color:#0f172a;margin-bottom:4px}',
    '.dk-signout-p{font-size:12.5px;color:#64748b;line-height:1.5}',
    '.dk-signout-actions{display:flex;gap:8px;padding:16px 22px}',
    '.dk-signout-cancel{flex:1;height:38px;border:1.5px solid #e2e8f0;border-radius:8px;background:#fff;font-size:13px;font-weight:600;color:#475569;cursor:pointer;font-family:inherit}',
    '.dk-signout-cancel:hover{background:#f1f5f9}',
    '.dk-signout-confirm{flex:1;height:38px;border:none;border-radius:8px;background:#061C39;color:#FFC000;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;display:flex;align-items:center;justify-content:center;gap:6px}',
    '.dk-signout-confirm:hover{background:#0a2a52}',
    '.dk-signout-confirm svg{width:13px;height:13px}'
  ].join('');

  /* SVG */
  var SVG = {
    search:  '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" stroke-width="1.5"/><path d="M21 21l-4.35-4.35" stroke-width="1.5"/></svg>',
    notif:   '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" stroke-width="1.5"/></svg>',
    cortus:  '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9.663 17h4.673M12 3v1m0 16v1M3 12h1m16 0h1M6.343 6.343l.707.707M17.657 17.657l.707.707M6.343 17.657l.707-.707M17.657 6.343l.707-.707" stroke-width="1.5"/></svg>',
    sync:    '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" stroke-width="1.5"/></svg>',
    barchart:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 19V9m4 10V5m4 14v-7M5 19v-4" stroke-width="1.8" stroke-linecap="round"/></svg>',
    theme:   '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8z" stroke-width="1.5" stroke-linejoin="round"/><circle cx="6.5" cy="11.5" r="1.3" fill="currentColor"/><circle cx="9.5" cy="7.5" r="1.3" fill="currentColor"/><circle cx="14.5" cy="7.5" r="1.3" fill="currentColor"/><circle cx="17.5" cy="11.5" r="1.3" fill="currentColor"/></svg>',
    help:    '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" stroke-width="1.5"/><path d="M9.5 9a2.5 2.5 0 015 0c0 1.5-2.5 2-2.5 3.5M12 16.5h.01" stroke-width="1.5" stroke-linecap="round"/></svg>',
    logout:  '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" stroke-width="1.5" stroke-linecap="round"/></svg>'
  };

  var DEFAULT_SOR_ITEMS = [
    { label: 'MES',       status: 'live' },
    { label: 'QMS',       status: 'live' },
    { label: 'LIMS',      status: 'live' },
    { label: 'ERP SAP',   status: 'warn' },
    { divider: true },
    { label: 'Email + SFTP',   status: 'live', edi: true },
    { label: 'SharePoint',     status: 'live', edi: true }
  ];

  function injectStyles() {
    if (document.getElementById('dk-topnav-styles')) return;
    var s = document.createElement('style');
    s.id = 'dk-topnav-styles';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function crumbHTML(crumbs) {
    if (!crumbs || !crumbs.length) return '';
    return crumbs.map(function(c, i) {
      var last = i === crumbs.length - 1;
      var txt = last
        ? '<span class="current">' + c.label + '</span>'
        : (c.href ? '<a onclick="location.href=\'' + c.href + '\'">' + c.label + '</a>' : '<span>' + c.label + '</span>');
      return txt + (last ? '' : '<span class="sep">/</span>');
    }).join('');
  }

  function sorChips(items) {
    return items.map(function(item) {
      if (item.divider) return '<div class="dk-sor-divider"></div>';
      var dotCls = 'dk-sor-dot dk-dot-' + (item.status || 'off') + (item.status === 'live' ? ' dk-pulse-top' : '');
      return '<div class="dk-sor-chip' + (item.edi ? ' edi' : '') + '"><span class="' + dotCls + '"></span>' + item.label + '</div>';
    }).join('');
  }

  function renderTopNav(config) {
    var el = document.getElementById('topnav-root');
    if (!el) return;

    var org      = config.org      || 'Medisyn Biopharma';
    var subtitle = config.subtitle !== undefined ? config.subtitle
                   : 'Powered by Aurus from <strong style="color:#061C39">aurus.ai</strong>';
    var crumbs   = config.crumbs   || [];
    var search   = config.search   || 'Search documents, batches, suppliers, deviations…';
    var credits  = config.credits  !== undefined ? config.credits : 3466;
    var initials = (config.user && config.user.initials) || 'SC';

    el.innerHTML =
      '<div class="dk-org-block">' +
        '<div class="dk-org-name">' + org + '</div>' +
        (crumbs.length
          ? '<div class="dk-page-crumb">' + crumbHTML(crumbs) + '</div>'
          : '<div class="dk-org-sub">' + subtitle + '</div>') +
      '</div>' +
      '<div class="dk-search">' +
        '<span class="dk-search-icon">' + SVG.search + '</span>' +
        '<input type="text" placeholder="' + search + '">' +
      '</div>' +
      (credits !== null
        ? '<div class="dk-credits" title="Document processing credits remaining">' +
            '<span class="dk-credits-label">Document Credits</span>' +
            '<span class="dk-credits-val">' + Number(credits).toLocaleString() + '</span>' +
            '<span class="dk-credits-sub">left</span>' +
          '</div>'
        : '') +
      '<div class="dk-hdr-actions"' + (credits === null ? ' style="margin-left:auto"' : '') + '>' +
        '<button class="dk-cortus-btn" onclick="alert(\'Cortus AI — coming soon\')">' + SVG.cortus + 'Try Cortus</button>' +
        '<button class="dk-hdr-btn" title="Analytics">' + SVG.barchart + '</button>' +
        '<button class="dk-hdr-btn" title="Theme / appearance" onclick="alert(\'Theme picker — coming soon\')">' + SVG.theme + '</button>' +
        '<button class="dk-hdr-btn" title="Help &amp; support · report a bug" onclick="alert(\'Help &amp; support — coming soon\')">' + SVG.help + '</button>' +
        '<button class="dk-hdr-btn" title="Notifications">' + SVG.notif + '<span class="dk-notif-dot"></span></button>' +
        '<div class="dk-hdr-avatar" title="Account">' + initials + '</div>' +
        '<button class="dk-hdr-btn" title="Sign out" onclick="AurusTopNav.showSignOutModal()">' + SVG.logout + '</button>' +
      '</div>';
  }

  function renderSORBar(config) {
    var el = document.getElementById('sorbar-root');
    if (!el) return;
    var sor   = config.sorBar || {};
    var items = sor.items     || DEFAULT_SOR_ITEMS;
    var right = sor.rightText || 'Last sync: 4 min ago';
    var hl    = sor.rightHighlight || 'All systems operational';
    var hlc   = sor.rightColor     || 'green';
    el.innerHTML =
      '<span class="dk-sor-lbl">Live SORs</span>' +
      sorChips(items) +
      '<div class="dk-sor-right">' + SVG.sync + ' ' + right +
        (hl ? '&nbsp;&middot;&nbsp;<span class="hl-' + hlc + '">' + hl + '</span>' : '') +
      '</div>';
  }

  function render(config) {
    config = config || {};
    renderTopNav(config);
    renderSORBar(config);
  }

  window.AurusTopNav = {
    init: function(config) {
      injectStyles();
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function(){ render(config); });
      } else {
        render(config);
      }
    },
    update: function(config) { render(config); },

    showSignOutModal: function() {
      var existing = document.getElementById('dk-signout-overlay');
      if (!existing) {
        var el = document.createElement('div');
        el.id = 'dk-signout-overlay';
        el.className = 'dk-signout-overlay';
        el.innerHTML =
          '<div class="dk-signout-card">' +
            '<div class="dk-signout-top">' +
              '<div class="dk-signout-icon">' +
                '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" stroke-width="1.5"/></svg>' +
              '</div>' +
              '<div class="dk-signout-h">Sign out?</div>' +
              '<div class="dk-signout-p">You will return to the login page. Any unsaved work will be lost.</div>' +
            '</div>' +
            '<div class="dk-signout-actions">' +
              '<button class="dk-signout-cancel" onclick="AurusTopNav.hideSignOutModal()">Cancel</button>' +
              '<button class="dk-signout-confirm" onclick="AurusTopNav.confirmSignOut()">' +
                '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" stroke-width="1.5"/></svg>' +
                'Sign out' +
              '</button>' +
            '</div>' +
          '</div>';
        el.addEventListener('click', function(e) {
          if (e.target === el) AurusTopNav.hideSignOutModal();
        });
        document.body.appendChild(el);
      }
      setTimeout(function(){
        document.getElementById('dk-signout-overlay').classList.add('open');
      }, 10);
    },
    hideSignOutModal: function() {
      var el = document.getElementById('dk-signout-overlay');
      if (el) el.classList.remove('open');
    },
    confirmSignOut: function() {
      AurusTopNav.hideSignOutModal();
      setTimeout(function(){
        if (typeof window.AurusAdminSignOut === 'function') {
          window.AurusAdminSignOut();
        } else {
          location.href = 'index.html';
        }
      }, 180);
    }
  };

}());
