/**
 * sidenav-bar.js — DoKrunch Modular Sidebar  v4  (flow-first, sub-menus)
 *
 * Structure:
 *   ① Ingest       — document enters the system
 *   ② Reconcile    — 4-step HITL workflow (auto-expands to sub-items)
 *   ③ Intelligence — portfolio-level insight
 *   ④ ERP Bridge   — Block 2 (collapses when not active)
 *   ⑤ Settings
 *
 * Collapsible sidebar: full (228px) ↔ icon-rail (52px)
 * Toggle + collapse state persisted in localStorage.
 *
 * Usage: DoKrunchNav.init({ active: 'po-dashboard' })
 */

(function () {
  'use strict';

  /* ═══════════════════════════════════════════
     CSS
  ═══════════════════════════════════════════ */
  var CSS = [
    ':root{--navy:#061C39;--navy-2:#0a2a52;--gold:#FFC000;' +
    '--surface:#f2f5fa;--white:#fff;--border:#e2e8f0;--border-dark:#cbd5e1;' +
    '--text-1:#0f172a;--text-2:#475569;--text-3:#94a3b8;--text-4:#cbd5e1;' +
    '--green:#10b981;--green-bg:#ecfdf5;--green-dk:#065f46;' +
    '--red:#ef4444;--red-bg:#fef2f2;--red-dk:#991b1b;' +
    '--amber:#f59e0b;--amber-bg:#fffbeb;--amber-dk:#92400e;' +
    '--blue:#3b82f6;--blue-bg:#eff6ff;--blue-dk:#1e40af;' +
    '--purple:#8b5cf6;--purple-bg:#f5f3ff;--purple-dk:#5b21b6;' +
    '--sidebar-w:228px;--sidebar-col:52px;--hdr-h:60px}',

    '@keyframes dk-pulse{0%,100%{opacity:1}50%{opacity:.35}}',
    '.dk-pulse{animation:dk-pulse 2s infinite}',

    /* layout */
    'body{display:flex;height:100vh;overflow:hidden;font-family:"Aptos","Aptos Display",Segoe UI,system-ui,-apple-system,sans-serif;font-size:13px;background:var(--surface);color:var(--text-1)}',
    '.main{flex:1;display:flex;flex-direction:column;overflow:hidden;min-width:0}',

    /* sidebar root */
    '#sidenav-root{width:var(--sidebar-w);background:var(--navy);display:flex;flex-direction:column;height:100vh;flex-shrink:0;z-index:10;transition:width .22s cubic-bezier(.4,0,.2,1);overflow:hidden}',
    '#sidenav-root.collapsed{width:var(--sidebar-col)}',

    /* logo row */
    '.dk-logo-wrap{display:flex;flex-direction:column;align-items:center;border-bottom:1px solid rgba(255,255,255,.1);flex-shrink:0;overflow:hidden;position:relative;padding:14px 12px 12px;gap:8px;cursor:pointer;transition:padding .22s}',
    '.dk-logo-mark{width:100%;max-width:164px;height:52px;border-radius:10px;overflow:hidden;display:flex;align-items:center;justify-content:center;flex-shrink:0;cursor:pointer;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);transition:all .22s}',
    '.dk-logo-text{display:flex;flex-direction:column;align-items:center;overflow:hidden;transition:opacity .18s,max-height .22s;max-height:40px;white-space:nowrap}',
    '.dk-logo-name{font-size:13px;font-weight:700;color:#fff;letter-spacing:-.2px;text-align:center}',
    '.dk-logo-sub{font-size:8px;color:rgba(255,255,255,.38);letter-spacing:.1em;text-transform:uppercase;margin-top:2px;text-align:center}',
    '.dk-toggle{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:22px;height:22px;border-radius:6px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);display:flex;align-items:center;justify-content:center;cursor:pointer;color:rgba(255,255,255,.45);transition:all .15s}',
    '.dk-toggle:hover{background:rgba(255,255,255,.14);color:#fff}',
    '.dk-toggle svg{width:12px;height:12px;transition:transform .22s}',
    '#sidenav-root.collapsed .dk-toggle svg{transform:rotate(180deg)}',
    '#sidenav-root.collapsed .dk-logo-text{opacity:0;max-height:0;overflow:hidden}',
    '#sidenav-root.collapsed .dk-logo-wrap{padding:8px 8px 6px}',
    '#sidenav-root.collapsed .dk-logo-mark{width:36px;height:36px;max-width:36px;border-radius:8px;border-color:rgba(255,255,255,.15)}',
    '#sidenav-root.collapsed .dk-toggle{right:0;left:50%;transform:translate(-50%,-50%)}',

    /* scroll area */
    '.dk-nav-scroll{overflow-y:auto;overflow-x:hidden;flex:1;min-height:0;scrollbar-width:none}',
    '.dk-nav-scroll::-webkit-scrollbar{width:4px}',
    '.dk-nav-scroll::-webkit-scrollbar-track{background:var(--navy);border:none;margin:4px 0}',
    '.dk-nav-scroll::-webkit-scrollbar-thumb{background:rgba(255,255,255,.13);border-radius:0;border:none}',
    '.dk-nav-scroll::-webkit-scrollbar-thumb:hover{background:rgba(255,255,255,.28)}',

    /* section label */
    '.dk-section{padding:16px 0 4px}',
    '.dk-section-hdr{display:flex;align-items:center;gap:6px;padding:4px 10px 5px;margin:0 6px 3px;border-radius:6px;cursor:pointer;user-select:none;transition:background .15s;background:rgba(255,192,0,.1);border:1px solid rgba(255,192,0,.16)}',
    '.dk-section-hdr:hover{background:rgba(255,192,0,.15)}',
    '.dk-section-label{font-size:8.5px;font-weight:800;letter-spacing:.13em;text-transform:uppercase;color:#FFC000;flex:1;white-space:nowrap;overflow:hidden;transition:opacity .18s}',
    '.dk-section-caret{color:rgba(255,192,0,.5);transition:transform .25s;flex-shrink:0}',
    '.dk-section.collapsed .dk-section-caret{transform:rotate(-90deg)}',
    '.dk-section-caret svg{width:10px;height:10px}',
    '.dk-section-items{overflow:hidden;max-height:600px;transition:max-height .28s cubic-bezier(.4,0,.2,1),opacity .2s}',
    '.dk-section.collapsed .dk-section-items{max-height:0;opacity:0;pointer-events:none}',
    '#sidenav-root.collapsed .dk-section-label{opacity:0}',
    '#sidenav-root.collapsed .dk-section-caret{display:none}',
    '#sidenav-root.collapsed .dk-section{padding:8px 0 2px}',
    '#sidenav-root.collapsed .dk-section-hdr{padding:0;justify-content:center;margin-bottom:4px}',

    /* section divider dot row (collapsed only) */
    '.dk-section-dot{display:none;width:4px;height:4px;border-radius:50%;background:rgba(255,255,255,.2);margin:0 auto}',
    '#sidenav-root.collapsed .dk-section-dot{display:block}',

    /* flow step indicator */
    '.dk-flow-step{display:flex;align-items:center;gap:5px;padding:0 12px 4px;margin-top:2px;overflow:hidden;transition:opacity .18s,height .18s;height:18px}',
    '.dk-flow-step-line{height:1px;flex:1;background:rgba(255,255,255,.08)}',
    '.dk-flow-step-num{font-size:7.5px;font-weight:700;color:rgba(255,255,255,.2);font-family:"DM Mono",monospace;letter-spacing:.06em;white-space:nowrap}',
    '#sidenav-root.collapsed .dk-flow-step{opacity:0;height:0;padding:0}',

    /* nav items */
    '.dk-item{display:flex;align-items:center;gap:9px;padding:8px 12px;color:rgba(255,255,255,.58);cursor:pointer;transition:background .12s,color .12s;font-size:12.5px;border-left:2px solid transparent;user-select:none;white-space:nowrap;position:relative}',
    '.dk-item svg{width:14px;height:14px;flex-shrink:0;opacity:.65;transition:opacity .12s}',
    '.dk-item:hover{background:rgba(255,255,255,.05);color:rgba(255,255,255,.88)}',
    '.dk-item:hover svg{opacity:1}',
    '.dk-item.active{background:rgba(255,192,0,.11);color:var(--gold);border-left-color:var(--gold);font-weight:500}',
    '.dk-item.active svg{opacity:1}',
    /* label fade */
    '.dk-item-label{overflow:hidden;max-width:150px;transition:max-width .22s,opacity .18s}',
    '#sidenav-root.collapsed .dk-item-label{max-width:0;opacity:0}',
    '#sidenav-root.collapsed .dk-item{padding:9px 0;justify-content:center;border-left-color:transparent}',
    '#sidenav-root.collapsed .dk-item.active{border-left:none;background:rgba(255,192,0,.14)}',
    '#sidenav-root.collapsed .dk-item.active::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--gold);border-radius:0 2px 2px 0}',

    /* sub-items */
    '.dk-sub-items{overflow:hidden;transition:max-height .22s ease}',
    '.dk-sub-item{display:flex;align-items:center;gap:8px;padding:6px 12px 6px 30px;color:rgba(255,255,255,.42);cursor:pointer;transition:background .12s,color .12s;font-size:11.5px;border-left:2px solid transparent;white-space:nowrap;position:relative}',
    '.dk-sub-item svg{width:12px;height:12px;flex-shrink:0;opacity:.5}',
    '.dk-sub-item::before{content:"";position:absolute;left:22px;top:50%;width:4px;height:4px;border-radius:50%;background:rgba(255,255,255,.15);transform:translateY(-50%)}',
    '.dk-sub-item:hover{background:rgba(255,255,255,.04);color:rgba(255,255,255,.75)}',
    '.dk-sub-item.active{color:var(--gold);font-weight:500;border-left-color:rgba(255,192,0,.4);background:rgba(255,192,0,.06)}',
    '.dk-sub-item.active::before{background:var(--gold)}',
    '#sidenav-root.collapsed .dk-sub-items{display:none}',
    /* sub-item label fade */
    '.dk-sub-item-label{overflow:hidden;max-width:130px;transition:max-width .22s,opacity .18s}',
    '#sidenav-root.collapsed .dk-sub-item-label{max-width:0;opacity:0}',

    /* badges */
    '.dk-nb{margin-left:auto;font-size:8.5px;font-weight:700;padding:1px 5px;border-radius:9px;min-width:16px;text-align:center;flex-shrink:0;transition:opacity .18s}',
    '.dk-nb-red{background:var(--red);color:#fff}',
    '.dk-nb-gold{background:var(--gold);color:var(--navy)}',
    '.dk-nb-blue{background:var(--blue);color:#fff}',
    '.dk-nb-green{background:var(--green);color:#fff}',
    '.dk-nb-purple{background:var(--purple);color:#fff}',
    '.dk-nb-amber{background:var(--amber);color:#fff}',
    '.bd-amber{background:var(--amber)}',
    '#sidenav-root.collapsed .dk-nb{opacity:0;pointer-events:none;position:absolute}',
    /* dot badge in collapsed */
    '.dk-bdot{position:absolute;top:7px;right:9px;width:5px;height:5px;border-radius:50%;border:1.5px solid var(--navy);display:none}',
    '#sidenav-root.collapsed .dk-bdot{display:block}',
    '.bd-red{background:var(--red)} .bd-gold{background:var(--gold)} .bd-blue{background:var(--blue)} .bd-green{background:var(--green)} .bd-purple{background:var(--purple)}',

    /* tooltip */
    '.dk-tip{display:none;position:absolute;left:calc(100% + 10px);top:50%;transform:translateY(-50%);background:#1e293b;color:#e2e8f0;font-size:11px;font-weight:500;padding:5px 10px;border-radius:7px;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .13s;z-index:200;box-shadow:0 4px 14px rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.1)}',
    '#sidenav-root.collapsed .dk-item .dk-tip{display:block}',
    '#sidenav-root.collapsed .dk-item:hover .dk-tip{opacity:1}',

    /* edi pill */
    '.dk-edi-pill{margin:0 8px 8px;background:rgba(255,192,0,.06);border:1px solid rgba(255,192,0,.15);border-radius:6px;padding:6px 10px;transition:all .22s;overflow:hidden;flex-shrink:0}',
    '.dk-edi-pill-label{font-size:8.5px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--gold);margin-bottom:0;display:flex;align-items:center;gap:5px;white-space:nowrap}',
    '.dk-edi-dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--green);flex-shrink:0}',
    '.dk-edi-text{font-size:9.5px;color:rgba(255,255,255,.45);line-height:1.5;display:none}',
    '#sidenav-root.collapsed .dk-edi-pill{margin:0 6px 8px;padding:7px 0;display:flex;align-items:center;justify-content:center}',
    '#sidenav-root.collapsed .dk-edi-pill-label{margin:0;font-size:0}',
    '#sidenav-root.collapsed .dk-edi-dot{width:8px;height:8px;margin:0}',
    '#sidenav-root.collapsed .dk-edi-text{max-height:0;opacity:0}',

    /* user strip */








    '.dk-user-av{width:28px;height:28px;border-radius:50%;background:var(--gold);display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:var(--navy);flex-shrink:0}',
    '.dk-user-info{overflow:hidden;transition:max-width .22s,opacity .18s;max-width:140px;white-space:nowrap}',
    '.dk-user-name{font-size:11.5px;font-weight:500;color:#fff}',
    '.dk-user-role{font-size:9.5px;color:rgba(255,255,255,.38)}',
    '.dk-user-strip{padding:8px 12px 10px;border-top:1px solid rgba(255,255,255,.07);display:flex;flex-direction:column;gap:6px;flex-shrink:0;overflow:hidden}',
    '.dk-user-row{display:flex;align-items:center;gap:8px;width:100%}',
    '.dk-role-sw{overflow:hidden;transition:max-height .22s,opacity .18s;max-height:80px}',
    '.dk-role-sw-label{font-size:7.5px;font-weight:700;text-transform:uppercase;letter-spacing:.09em;color:rgba(255,255,255,.28);margin-bottom:3px}',
    '.dk-role-trigger{display:flex;align-items:center;gap:7px;cursor:pointer;padding:5px 8px;border-radius:6px;border:1px solid rgba(255,192,0,.22);background:rgba(255,192,0,.07);transition:background .15s;position:relative}',
    '.dk-role-trigger:hover{background:rgba(255,192,0,.12)}',
    '.dk-role-trigger-dot{width:6px;height:6px;border-radius:50%;background:var(--gold);flex-shrink:0}',
    '.dk-role-trigger-txt{font-size:11px;font-weight:700;color:var(--gold);flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.dk-role-trigger-caret{color:rgba(255,192,0,.55);transition:transform .2s;flex-shrink:0}',
    '.dk-role-trigger-caret svg{width:10px;height:10px}',
    '.dk-role-dd{display:none;position:absolute;bottom:calc(100% + 6px);left:0;right:0;background:#1e293b;border:1px solid rgba(255,255,255,.12);border-radius:9px;overflow:hidden;box-shadow:0 -8px 28px rgba(0,0,0,.45);z-index:200}',
    '.dk-role-dd.open{display:block}',
    '.dk-role-dd-hdr{padding:6px 10px 3px;font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:rgba(255,255,255,.28)}',
    '.dk-role-dd-div{height:1px;background:rgba(255,255,255,.07);margin:3px 0}',
    '.dk-role-opt{display:flex;align-items:center;gap:8px;padding:8px 12px;font-size:11.5px;color:rgba(255,255,255,.65);cursor:pointer;transition:background .12s}',
    '.dk-role-opt:hover{background:rgba(255,255,255,.06);color:#fff}',
    '.dk-role-opt.dk-role-active{background:rgba(255,192,0,.1);color:var(--gold)}',
    '.dk-role-opt-badge{font-size:8px;padding:1px 6px;border-radius:3px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}',
    '.dk-role-check svg{width:11px;height:11px;color:var(--gold);margin-left:auto}',
    '#sidenav-root.collapsed .dk-role-sw{max-height:0;opacity:0;pointer-events:none}',
    '#sidenav-root.collapsed .dk-user-strip{padding:10px 0;justify-content:center}',
    '#sidenav-root.collapsed .dk-user-info{max-width:0;opacity:0}',
  ].join('');

  /* ═══════════════════════════════════════════
     ICONS
  ═══════════════════════════════════════════ */
  var IC = {
    ingest:   '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" stroke-width="1.5"/></svg>',
    po:       '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" stroke-width="1.5"/></svg>',
    invoice:  '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" stroke-width="1.5"/></svg>',
    match:    '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" stroke-width="1.5"/></svg>',
    exception:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 9v2m0 4h.01M5.07 19H19a2 2 0 001.75-2.96L13.75 4a2 2 0 00-3.5 0L3.25 16A2 2 0 005.07 19z" stroke-width="1.5"/></svg>',
    vendor:   '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" stroke-width="1.5"/></svg>',
    dashboard:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1" stroke-width="1.5"/><rect x="14" y="3" width="7" height="7" rx="1" stroke-width="1.5"/><rect x="3" y="14" width="7" height="7" rx="1" stroke-width="1.5"/><rect x="14" y="14" width="7" height="7" rx="1" stroke-width="1.5"/></svg>',
    vault:    '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" stroke-width="1.5"/></svg>',
    recon:    '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" stroke-width="1.5"/></svg>',
    insight:  '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" stroke-width="1.5"/></svg>',
    edi:      '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" stroke-width="1.5"/></svg>',
    bridge:   '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M3 17h18M3 17V9m18 8V9M3 9a9 9 0 0118 0M9 17V9m6 8V9" stroke-width="1.5" stroke-linecap="round"/></svg>',
    conflict: '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" stroke-width="1.5"/></svg>',
    master:   '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" stroke-width="1.5"/></svg>',
    publish:  '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" stroke-width="1.5" stroke-linecap="round"/></svg>',
    config:   '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M4 4h16M4 12h10M4 20h16" stroke-width="1.5" stroke-linecap="round"/></svg>',
    gear:     '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" stroke-width="1.5"/><path d="M19.07 4.93l-1.41 1.41M5.34 18.66l-1.41 1.41M12 2v2M12 20v2M2 12H4M20 12h2M18.66 18.66l-1.41-1.41M6.34 6.34L4.93 4.93" stroke-width="1.5"/></svg>',
    chart:    '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" stroke-width="1.5"/></svg>',
    chevron:  '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M15 19l-7-7 7-7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    inbox:    '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" stroke-width="1.5"/></svg>',
    converge: '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M4 8h16M4 12h16M4 16h16" stroke-width="1.5" stroke-linecap="round"/><circle cx="12" cy="12" r="9" stroke-width="1.5"/></svg>',
    caret:    '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M19 9l-7 7-7-7" stroke-width="1.5" stroke-linecap="round"/></svg>',
    user:     '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" stroke-width="1.5"/></svg>',
    adduser:  '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" stroke-width="1.5"/></svg>',
    key:      '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" stroke-width="1.5"/></svg>',
    notif:    '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 00-9.33-5M13 17v1a3 3 0 01-6 0v-1m6 0H7" stroke-width="1.5"/></svg>',
    data:     '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4" stroke-width="1.5"/></svg>',
    flow:     '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-.293.707L13 15.414V20a1 1 0 01-.553.894l-4 2A1 1 0 017 22v-6.586L4.293 7.707A1 1 0 014 7V5z" stroke-width="1.5"/></svg>',
    help:     '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" stroke-width="1.5"/></svg>',
    doc:      '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" stroke-width="1.5"/></svg>',
  };

  /* ═══════════════════════════════════════════
     NAV STRUCTURE
     Each section has: label, icon, items[]
     Items can have sub[] for sub-navigation
     flow: true  → shows step numbers (demo flow indicator)
  ═══════════════════════════════════════════ */
  var NAV_SECTIONS = [
    {
      label: '① Ingest',
      startOpen: true,
      items: [
        {
          id: 'ingest', label: 'Ingestion Workbench', icon: 'ingest',
          href: 'dokrunch-ingest.html',
          badge: { count: '4,947', color: 'blue' },
          tip: 'Ingestion Workbench',
          sub: [
            { id: 'doc-inbox', label: 'Document Inbox', icon: 'inbox',
              href: 'dokrunch-doc-inbox.html', tip: 'Document Inbox — batch arrivals' },
          ]
        },
      ]
    },
    {
      label: '② Reconcile',
      startOpen: true,
      flow: true,  /* shows step numbers */
      flowLabel: 'AP Workflow — 5 steps',
      items: [
        {
          id: 'po-dashboard', label: 'PO Dashboard', icon: 'po',
          href: 'dokrunch-po-dashboard.html',
          badge: { count: 47, color: 'blue' },
          tip: 'PO Dashboard — anchor document',
          sub: [
            { id: 'invoice-queue', label: 'Invoice Detail', icon: 'invoice',
              href: 'dokrunch-invoice-detail.html', tip: 'Invoice Detail' },
          ]
        },
        {
          id: 'matching-center', label: 'Matching Center', icon: 'match',
          href: 'dokrunch-matching-center.html',
          tip: '2W / 3W / 4W Matching',
        },
        {
          id: 'exception-queue', label: 'Exception Queue', icon: 'exception',
          href: 'dokrunch-exception-queue.html',
          badge: { count: 5, color: 'red' },
          tip: 'Exception Queue — HITL Gate 2',
        },
        {
          id: 'convergence', label: 'Convergence Queue', icon: 'converge',
          href: 'dokrunch-convergence.html',
          badge: { count: 23, color: 'amber' },
          tip: 'Convergence Queue — Orphan documents awaiting anchor',
        },
        {
          id: 'vendor-resolution', label: 'Vendor Resolution', icon: 'vendor',
          href: 'dokrunch-vendor-resolution.html',
          badge: { count: 7, color: 'gold' },
          tip: 'Vendor Resolution — HITL Gate 1',
        },
      ]
    },
    {
      label: '③ Intelligence',
      startOpen: false,
      items: [
        {
          id: 'invoice-queue-dash', label: 'Invoice Dashboard', icon: 'dashboard',
          href: 'dokrunch-dashboard.html',
          tip: 'Invoice Dashboard — portfolio view',
          badge: { count: 14, color: 'red' },
        },
        {
          id: 'vendor-detail', label: 'Vendor Detail', icon: 'insight',
          href: 'dokrunch-vendor-detail.html',
          tip: 'Vendor Detail — scorecard',
        },
        {
          id: 'reconcile', label: 'Reconcile + SOT', icon: 'recon',
          href: 'dokrunch-reconcile.html',
          tip: 'Reconcile + Single Source of Truth',
        },
        {
          id: 'document-vault', label: 'Document Vault', icon: 'vault',
          href: 'dokrunch-document-vault.html',
          tip: 'Document Vault',
        },
        {
          id: 'edi-gateway', label: 'EDI Gateway', icon: 'edi',
          href: 'dokrunch-edi-gateway.html',
          tip: 'EDI Gateway — cost & infra',
        },
      ]
    },
    {
      label: '④ ERP Bridge',
      startOpen: false,
      erpBridge: true,  /* collapses when section not active */
      items: [
        {
          id: 'erp-bridge', label: 'Bridge Overview', icon: 'bridge',
          href: 'dokrunch-erp-bridge.html',
          badge: { count: 'NEW', color: 'purple' },
          tip: 'ERP Bridge — live reconciliation',
        },
        {
          id: 'erp-dashboard', label: 'Sync Dashboard', icon: 'chart',
          href: 'dokrunch-erp-dashboard.html',
          tip: 'ERP Sync Dashboard',
        },
        {
          id: 'erp-conflicts', label: 'Conflict Queue', icon: 'conflict',
          href: 'dokrunch-erp-conflicts.html',
          badge: { count: 12, color: 'red' },
          tip: 'ERP Conflict Queue',
        },
        {
          id: 'erp-master-data', label: 'Master Data', icon: 'master',
          href: 'dokrunch-erp-master-data.html',
          tip: 'Master Data Resolver',
        },
        {
          id: 'erp-sot', label: 'SOT Publisher', icon: 'publish',
          href: 'dokrunch-erp-sot.html',
          tip: 'SOT Publisher',
        },
      ]
    },
    {
      label: 'Settings',
      startOpen: false,
      items: [
        {
          id: 'sor-config', label: 'SOR Config', icon: 'config',
          href: 'dokrunch-sor-config.html',
          tip: 'SOR Configuration',
        },
        {
          id: 'preferences', label: 'Preferences', icon: 'gear',
          href: '#',
          tip: 'Preferences',
        },
      ]
    }
  ];


  /* ═══════════════════════════════════════════
     CLIENT ADMIN NAV SECTIONS
     Used when DoKrunchNav.init({ navSet:'client-admin' })
  ═══════════════════════════════════════════ */
  /* ═══════════════════════════════════════════
     STATE
  ═══════════════════════════════════════════ */
  var _collapsed = false;
  var _sectionOpen = {};  /* section label → bool */

  try { _collapsed = localStorage.getItem('dk-nav-col') === '1'; } catch(e) {}

  /* init section open/closed from startOpen + stored state */
  NAV_SECTIONS.forEach(function(sec) {
    var key = 'dk-sec-' + sec.label;
    try {
      var stored = localStorage.getItem(key);
      _sectionOpen[sec.label] = stored !== null ? stored === '1' : sec.startOpen;
    } catch(e) {
      _sectionOpen[sec.label] = sec.startOpen;
    }
  });

  /* ═══════════════════════════════════════════
     HELPERS
  ═══════════════════════════════════════════ */
  function badge(b) {
    if (!b || b.count === null || b.count === undefined) return '';
    return '<span class="dk-nb dk-nb-' + b.color + '">' + b.count + '</span>' +
           '<span class="dk-bdot bd-' + b.color + '"></span>';
  }

  function activeInSection(sec, activeId) {
    return sec.items.some(function(item) {
      if (item.id === activeId) return true;
      /* also check invoice-queue → invoice-queue-dash alias */
      if (activeId === 'invoice-queue' && item.id === 'invoice-queue-dash') return true;
      if (item.sub) return item.sub.some(function(s) { return s.id === activeId; });
      return false;
    });
  }

  /* ═══════════════════════════════════════════
     BUILD HTML
  ═══════════════════════════════════════════ */
  function renderItem(item, activeId, adminMode) {
    var isActive = item.id === activeId ||
      (activeId === 'invoice-queue' && item.id === 'invoice-queue-dash');
    var cls = 'dk-item' + (isActive ? ' active' : '');
    // Admin mode: hrefs with # fragment call showScreen(); others navigate normally
    var nav;
    if (adminMode && item.href && item.href.indexOf('#') > -1) {
      var fragId = item.href.split('#')[1];
      nav = 'onclick="if(typeof showScreen===\'function\'){showScreen(\'' + fragId + '\');return false;}location.href=\'' + item.href + '\'"';
    } else if (item.href && item.href !== '#') {
      nav = 'onclick="location.href=\'' + item.href + '\'"';
    } else {
      nav = '';
    }
    var hasSub = item.sub && item.sub.length;
    var subIsActive = hasSub && item.sub.some(function(s){ return s.id === activeId; });
    var showSub = hasSub && (isActive || subIsActive);

    var subHTML = '';
    if (hasSub) {
      var subItems = item.sub.map(function(s) {
        var sActive = s.id === activeId;
        var sCls = 'dk-sub-item' + (sActive ? ' active' : '');
        var sNav = s.href ? 'onclick="location.href=\'' + s.href + '\'"' : '';
        return '<div class="' + sCls + '" ' + sNav + '>' +
          IC[s.icon] +
          '<span class="dk-sub-item-label">' + s.label + '</span>' +
          '<span class="dk-tip">' + s.tip + '</span>' +
        '</div>';
      }).join('');
      subHTML = '<div class="dk-sub-items" style="max-height:' + (showSub ? '200px' : '0') + '">' + subItems + '</div>';
    }

    return '<div class="' + cls + '" data-id="' + item.id + '" ' + nav + '>' +
      IC[item.icon] +
      '<span class="dk-item-label">' + item.label + '</span>' +
      badge(item.badge) +
      '<span class="dk-tip">' + (item.tip || item.label) + '</span>' +
    '</div>' + subHTML;
  }

  function renderSection(sec, activeId, si, adminMode) {
    var hasActive = activeInSection(sec, activeId);
    // Priority: active section always open > localStorage > startOpen default
    var stored = null;
    try { stored = localStorage.getItem('dk-sec-' + sec.label); } catch(e) {}
    var isOpen;
    if (hasActive) {
      isOpen = true; // active section always open
    } else if (stored !== null) {
      isOpen = stored === '1'; // use persisted state
    } else {
      isOpen = sec.startOpen === true; // fallback to definition
    }
    _sectionOpen[sec.label] = isOpen;

    var itemsHTML = sec.items.map(function(item) {
      return renderItem(item, activeId, adminMode);
    }).join('');

    /* flow step indicator */
    var flowHTML = '';
    if (sec.flow) {
      var steps = sec.items.map(function(item, i) {
        return '<span style="font-size:7px;color:rgba(255,255,255,.2);font-family:DM Mono,monospace">0'+(i+1)+'</span>' +
               (i < sec.items.length-1 ? '<span style="height:1px;flex:1;background:rgba(255,255,255,.08);display:inline-block"></span>' : '');
      }).join('');
      flowHTML = '<div class="dk-flow-step" style="gap:4px;padding:0 12px 6px;display:flex;align-items:center;overflow:hidden;transition:opacity .18s,height .18s;height:18px">' +
        '<span style="font-size:7.5px;font-weight:700;color:rgba(255,255,255,.22);letter-spacing:.06em;white-space:nowrap;font-family:DM Mono,monospace">' + sec.flowLabel + '</span>' +
      '</div>';
    }

    var collapsedCls = isOpen ? '' : ' collapsed';

    return '<div class="dk-section' + collapsedCls + '" id="dk-sec-' + si + '">' +
      /* collapsed-mode dot */
      '<div class="dk-section-dot"></div>' +
      /* section header */
      '<div class="dk-section-hdr" onclick="DoKrunchNav._toggleSection(' + si + ',\'' + sec.label.replace(/'/g,"\\'") + '\')">' +
        '<div class="dk-section-label">' + sec.label + '</div>' +
        '<div class="dk-section-caret">' + IC.caret + '</div>' +
      '</div>' +
      /* items (collapsible) */
      '<div class="dk-section-items">' + flowHTML + itemsHTML + '</div>' +
    '</div>';
  }

  /* ═══════════════════════════════════════════
     FULL RENDER
  ═══════════════════════════════════════════ */
  /* ═══════════════════════════════════════════
     CLIENT ADMIN NAV SECTIONS
     Rendered when DoKrunchNav.init({ mode:'client-admin' })
  ═══════════════════════════════════════════ */
  var CLIENT_ADMIN_SECTIONS = [
    {
      label: 'Main',
      startOpen: true,
      items: [
        { id: 'admin-overview', label: 'Dashboard', icon: 'chart',
          href: 'dokrunch-client-admin.html', tip: 'Admin Overview' }
      ]
    },
    {
      label: 'User Management',
      startOpen: false,
      items: [
        { id: 's-users',   label: 'All Users',           icon: 'user',     href: 'dokrunch-client-admin.html#s-users',   badge:{count:2,color:'blue'} },
        { id: 's-adduser', label: 'Add User',             icon: 'adduser',  href: 'dokrunch-client-admin.html#s-adduser' },
        { id: 's-roles',   label: 'Roles & Permissions',  icon: 'recon',    href: 'dokrunch-client-admin.html#s-roles' },
        { id: 's-access',  label: 'Access Control',       icon: 'key',      href: 'dokrunch-client-admin.html#s-access' },
      ]
    },
    {
      label: 'Products & Solutions',
      startOpen: false,
      items: [
        { id: 's-subscriptions', label: 'My Subscriptions',    icon: 'master',   href: 'dokrunch-client-admin.html#s-subscriptions', badge:{count:2,color:'green'} },
        { id: 's-marketplace',   label: 'Solution Marketplace', icon: 'publish',  href: 'dokrunch-client-admin.html#s-marketplace',   badge:{count:4,color:'purple'} },
        { id: 's-config',        label: 'Product Config',       icon: 'config',   href: 'dokrunch-client-admin.html#s-config' },
        { id: 's-apikeys',       label: 'API & Integrations',   icon: 'edi',      href: 'dokrunch-client-admin.html#s-apikeys' },
      ]
    },
    {
      label: 'Subscription & Billing',
      startOpen: false,
      items: [
        { id: 's-billing',  label: 'Billing Overview', icon: 'invoice', href: 'dokrunch-client-admin.html#s-billing' },
        { id: 's-invoices', label: 'Invoices',          icon: 'doc',     href: 'dokrunch-client-admin.html#s-invoices' },
        { id: 's-usage',    label: 'Usage & Credits',   icon: 'chart',   href: 'dokrunch-client-admin.html#s-usage' },
      ]
    },
    {
      label: 'Governance',
      startOpen: false,
      items: [
        { id: 's-audit',         label: 'Audit & Activity Logs',   icon: 'doc',      href: 'dokrunch-client-admin.html#s-audit' },
        { id: 's-notifications', label: 'Notifications & Alerts',  icon: 'notif',    href: 'dokrunch-client-admin.html#s-notifications', badge:{count:3,color:'red'} },
        { id: 's-datapart',      label: 'Data & Privacy',          icon: 'data',     href: 'dokrunch-client-admin.html#s-datapart' },
      ]
    },
    {
      label: 'Settings',
      startOpen: false,
      items: [
        { id: 's-workflow',    label: 'Workflow Config',  icon: 'flow',  href: 'dokrunch-client-admin.html#s-workflow', badge:{count:'NEW',color:'purple'} },
        { id: 's-preferences', label: 'Preferences',     icon: 'gear',  href: 'dokrunch-client-admin.html#s-preferences' },
        { id: 's-help',        label: 'Help & Support',  icon: 'help',  href: 'dokrunch-client-admin.html#s-help' },
      ]
    },
  ];


  function render(config) {
    config = config || {};
    var el = document.getElementById('sidenav-root');
    if (!el) return;
    var user   = Object.assign({ name: 'Sarah Gray', role: 'AP Manager · Sealogix', initials: 'SG' }, config.user || {});
    var edi    = Object.assign({ label: 'EDI Gateway Active', text: 'Replacing legacy EDI 810/850 with live document intelligence. 3 trading partners synced.' }, config.edi || {});
    var active = config.active || '';

    el.classList.toggle('collapsed', _collapsed);

    /* choose nav set */
    var _isAdmin = config.mode === 'client-admin' || config.navSet === 'client-admin';
    var _sections = _isAdmin ? CLIENT_ADMIN_SECTIONS : NAV_SECTIONS;

    /* for client-admin mode: update logo sub-label + edi pill text */
    var isAdmin = _isAdmin;
    var ediLabel = isAdmin ? 'Client Admin Console' : edi.label;
    var ediText  = isAdmin ? 'Manage users, subscriptions, billing and governance for ' + (config.org || 'your organization') + '.' : edi.text;

    var navHTML = _sections.map(function(sec, i) {
      return renderSection(sec, active, i, isAdmin);
    }).join('');

    el.innerHTML =
      '<div class="dk-logo-wrap" onclick="location.href=\'dokrunch-dashboard.html\'" title="Home">' +
        '<div class="dk-logo-mark">' +
          '<img id="dk-client-logo" src="client-logo.jpg" style="width:100%;height:100%;object-fit:contain;padding:6px" ' +
          'onerror="if(this.src.indexOf(\'aurus-logo.png\')<0){this.src=\'aurus-logo.png\'}else{this.style.display=\'none\';this.parentNode.innerHTML=\'<span style=\\\'font-size:18px;font-weight:800;color:var(--gold);letter-spacing:-.5px\\\'>DK</span>\'}">' +
        '</div>' +
        '<div class="dk-logo-text">' +
          '<div class="dk-logo-name">DoKrunch</div>' +
          '<div class="dk-logo-sub">' + (isAdmin ? 'Client Admin' : 'AP Intelligence') + '</div>' +
        '</div>' +
        '<button class="dk-toggle" style="position:absolute;top:10px;right:6px" onclick="event.stopPropagation();DoKrunchNav.toggle()" title="' + (_collapsed ? 'Expand' : 'Collapse') + ' sidebar">' + IC.chevron + '</button>' +
      '</div>' +
      '<div class="dk-nav-scroll">' + navHTML + '</div>' +
      (!isAdmin ? ('<div class="dk-edi-pill">' +
        '<div class="dk-edi-pill-label"><span class="dk-edi-dot dk-pulse"></span>' + ediLabel + '</div>' +
        '<div class="dk-edi-text">' + ediText + '</div>' +
      '</div>') : '') +
      '<div class="dk-user-strip">' +
        '<div class="dk-user-row">' +
          '<div class="dk-user-av">' + user.initials + '</div>' +
          '<div class="dk-user-info">' +
            '<div class="dk-user-name">' + user.name + '</div>' +
            '<div class="dk-user-role">' + user.role + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="dk-role-sw">' +
          '<div class="dk-role-sw-label">Switch Role</div>' +
          '<div class="dk-role-trigger" onclick="DoKrunchNav._toggleRoleDd()" id="dk-rtrig">' +
            '<span class="dk-role-trigger-dot"></span>' +
            '<span class="dk-role-trigger-txt" id="dk-rtxt">' + (isAdmin ? 'Client Admin' : 'AP Manager') + '</span>' +
            '<span class="dk-role-trigger-caret" id="dk-rcaret"><svg fill=\'none\' stroke=\'currentColor\' viewBox=\'0 0 24 24\'><path d=\'M19 9l-7 7-7-7\' stroke-width=\'2\'/></svg></span>' +
            '<div class="dk-role-dd" id="dk-rdd">' +
              '<div class="dk-role-dd-hdr">Purchasing Intelligence</div>' +
              (isAdmin ?
              '<div class="dk-role-opt" data-role="PO Buyer" data-href="dokrunch-dashboard.html" onclick="DoKrunchNav._selectRole(this,event)"><span class="dk-role-opt-badge" style=\'background:rgba(59,130,246,.18);color:#60a5fa\'>AP</span>PO Buyer</div>' :
              '<div class="dk-role-opt dk-role-active" data-role="PO Buyer" data-href="" onclick="DoKrunchNav._selectRole(this,event)"><span class="dk-role-opt-badge" style=\'background:rgba(59,130,246,.18);color:#60a5fa\'>AP</span>PO Buyer<span class="dk-role-check"><svg fill=\'none\' stroke=\'currentColor\' viewBox=\'0 0 24 24\'><path d=\'M5 13l4 4L19 7\' stroke-width=\'2\'/></svg></span></div>') +
              '<div class="dk-role-dd-div"></div>' +
              '<div class="dk-role-dd-hdr">Admin</div>' +
              (isAdmin ?
              '<div class="dk-role-opt dk-role-active" data-role="Client Admin" data-href="" onclick="DoKrunchNav._selectRole(this,event)"><span class="dk-role-opt-badge" style=\'background:rgba(255,192,0,.18);color:#FFC000\'>ADM</span>Client Admin<span class="dk-role-check"><svg fill=\'none\' stroke=\'currentColor\' viewBox=\'0 0 24 24\'><path d=\'M5 13l4 4L19 7\' stroke-width=\'2\'/></svg></span></div>' :
              '<div class="dk-role-opt" data-role="Client Admin" data-href="dokrunch-client-admin.html" onclick="DoKrunchNav._selectRole(this,event)"><span class="dk-role-opt-badge" style=\'background:rgba(255,192,0,.18);color:#FFC000\'>ADM</span>Client Admin</div>') +
              '<div class="dk-role-dd-div"></div>' +
              '<div class="dk-role-dd-hdr">Nexus</div>' +
              '<div class="dk-role-opt" data-role="Nexus Reviewer" data-href="#" onclick="DoKrunchNav._selectRole(this,event)"><span class="dk-role-opt-badge" style=\'background:rgba(139,92,246,.18);color:#a78bfa\'>NX</span>Nexus Reviewer</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* ═══════════════════════════════════════════
     STYLES
  ═══════════════════════════════════════════ */
  function injectStyles() {
    if (document.getElementById('dk-sidenav-styles')) return;
    var s = document.createElement('style');
    s.id = 'dk-sidenav-styles';
    s.textContent = CSS;
    document.head.insertBefore(s, document.head.firstChild);
  }

  /* ═══════════════════════════════════════════
     PUBLIC API
  ═══════════════════════════════════════════ */
  window.DoKrunchNav = {
    init: function(config) {
      injectStyles();
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() { render(config); });
      } else {
        render(config);
      }
    },
    update: function(config) { render(config); },

    toggle: function() {
      _collapsed = !_collapsed;
      try { localStorage.setItem('dk-nav-col', _collapsed ? '1' : '0'); } catch(e) {}
      var el = document.getElementById('sidenav-root');
      if (el) el.classList.toggle('collapsed', _collapsed);
    },

    _toggleSection: function(si, label) {
      var secEl = document.getElementById('dk-sec-' + si);
      if (!secEl) return;
      // Never collapse the section that contains the active item
      var hasActive = secEl.querySelector('.dk-item.active, .dk-sub-item.active');
      if (hasActive && !secEl.classList.contains('collapsed')) {
        // Trying to collapse the active section — pulse it instead to indicate it's pinned
        secEl.style.transition = 'box-shadow .15s';
        secEl.style.boxShadow = '0 0 0 1px rgba(255,192,0,.4)';
        setTimeout(function(){ secEl.style.boxShadow = ''; }, 500);
        return;
      }
      var isNowCollapsed = secEl.classList.toggle('collapsed');
      _sectionOpen[label] = !isNowCollapsed;
      try { localStorage.setItem('dk-sec-' + label, isNowCollapsed ? '0' : '1'); } catch(e) {}
    },

    NAV_SECTIONS: NAV_SECTIONS,
    _toggleRoleDd: function() {
      var trig = document.getElementById('dk-rtrig');
      var dd   = document.getElementById('dk-rdd');
      var caret = document.getElementById('dk-rcaret');
      if (!dd || !trig) return;

      var isOpen = dd.classList.contains('open');
      if (isOpen) {
        dd.classList.remove('open');
        if (caret) caret.querySelector('svg path').setAttribute('d','M19 9l-7 7-7-7');
        return;
      }

      // Portal: move dropdown to body so sidebar overflow:hidden doesn't clip it
      if (dd.parentNode !== document.body) {
        document.body.appendChild(dd);
        dd.style.position = 'fixed';
        dd.style.zIndex   = '9999';
        dd.style.left     = '0';
        dd.style.width    = 'auto';
        dd.style.minWidth = '220px';
        dd.style.bottom   = 'auto';
        dd.style.borderRadius = '9px';
      }

      // Position relative to trigger
      var rect = trig.getBoundingClientRect();
      dd.style.left   = rect.left + 'px';
      dd.style.width  = rect.width + 'px';
      dd.style.top    = (rect.top - 4) + 'px';
      dd.style.transform = 'translateY(-100%)';

      dd.classList.add('open');
      if (caret) caret.querySelector('svg path').setAttribute('d','M5 15l7-7 7 7');

      var closeFn = function(e) {
        if (trig && !trig.contains(e.target) && !dd.contains(e.target)) {
          dd.classList.remove('open');
          document.removeEventListener('click', closeFn);
          if (caret) caret.querySelector('svg path').setAttribute('d','M19 9l-7 7-7-7');
        }
      };
      setTimeout(function(){ document.addEventListener('click', closeFn); }, 0);
    },
    _selectRole: function(el, e) {
      e.stopPropagation();
      var role = el.dataset.role;
      var href = el.dataset.href;
      document.querySelectorAll('.dk-role-opt').forEach(function(o){
        o.classList.remove('dk-role-active');
        var chk = o.querySelector('.dk-role-check');
        if (chk) chk.remove();
      });
      el.classList.add('dk-role-active');
      var chk = document.createElement('span');
      chk.className = 'dk-role-check';
      chk.innerHTML = '<svg fill=\'none\' stroke=\'currentColor\' viewBox=\'0 0 24 24\'><path d=\'M5 13l4 4L19 7\' stroke-width=\'2\'/></svg>';
      el.appendChild(chk);
      var txt = document.getElementById('dk-rtxt');
      if (txt) txt.textContent = role;
      var dd = document.getElementById('dk-rdd');
      if (dd) dd.classList.remove('open');
      if (href && href !== '' && href !== '#') {
        setTimeout(function(){ location.href = href; }, 120);
      }
    },
    _switchRole: function(href) {
      if (href && href !== '') { setTimeout(function(){ location.href = href; }, 80); }
    },
  };

}());
