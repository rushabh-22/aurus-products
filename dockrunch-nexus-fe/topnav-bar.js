/**
 * topnav-bar.js — DoKrunch Modular Top Navigation + SOR Status Bar  v2
 *
 * Usage: DoKrunchTopNav.init({ title, org, crumbs, search, credits, sorBar })
 *
 * Config:
 *   title     {string}  Page heading / tab title
 *   org       {string}  Organisation shown in top-left  (default 'Sealogix LLC')
 *   subtitle  {string}  Muted line below org
 *   crumbs    {array}   [{ label, href }]  — replaces subtitle when present
 *   search    {string}  Placeholder text
 *   credits   {number}  Document-credits counter  (null to hide)
 *   user      {object}  { initials }
 *   sorBar    {object}  { items, rightText, rightHighlight, rightColor }
 *
 * Theme API:
 *   DoKrunchTopNav.setTheme('aurus'|'light'|'dark'|'supply-chain')
 *   — writes data-theme on <html>, persists in localStorage
 */

(function () {
  'use strict';

  /* ═══════════════════════════════════════════
     COMPONENT CSS  — all scoped to --tn-* tokens
  ═══════════════════════════════════════════ */
  var CSS = [
    '#topnav-root{height:var(--hdr-h,60px);background:var(--tn-bg,#fff);border-bottom:1px solid var(--tn-border,#e2e8f0);display:flex;align-items:center;padding:0 20px;gap:10px;flex-shrink:0;position:relative;z-index:50;transition:background .25s,border .25s}',

    /* org block */
    '.dk-org-block{display:flex;flex-direction:column;gap:0;min-width:0;flex-shrink:0}',
    '.dk-org-name{font-size:14.5px;font-weight:600;letter-spacing:-.3px;color:var(--tn-text,#0f172a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px;line-height:1.2}',
    '.dk-org-sub{font-size:9.5px;color:var(--tn-muted,#94a3b8);display:flex;align-items:center;gap:3px;white-space:nowrap;margin-top:1px}',
    '.dk-page-crumb{font-size:9.5px;color:var(--tn-muted,#94a3b8);display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:1px}',
    '.dk-page-crumb a{color:var(--blue,#3b82f6);text-decoration:none;cursor:pointer}',
    '.dk-page-crumb a:hover{text-decoration:underline}',
    '.dk-page-crumb span{color:var(--tn-muted,#94a3b8)}',

    /* search */
    '.dk-search{width:340px;max-width:340px;position:relative}',
    '.dk-search input{width:100%;padding:7px 12px 7px 32px;border:1px solid var(--tn-border,#e2e8f0);border-radius:8px;font-size:12px;color:var(--tn-text,#475569);background:var(--tn-search-bg,#f2f5fa);outline:none;font-family:"Aptos","Aptos Display",Segoe UI,system-ui,-apple-system,sans-serif;transition:border .15s,background .15s}',
    '.dk-search input:focus{border-color:var(--navy,#061C39);background:var(--tn-search-focus,#fff)}',
    '.dk-search input::placeholder{color:var(--tn-muted,#94a3b8)}',
    '.dk-search-icon{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--tn-muted,#94a3b8);pointer-events:none}',
    '.dk-search-icon svg{width:13px;height:13px;display:block}',

    /* credits pill */
    '.dk-credits{display:flex;flex-direction:column;align-items:center;gap:0;padding:3px 11px;border-radius:8px;border:1px solid var(--tn-border,#e2e8f0);background:var(--tn-credits-bg,#f2f5fa);flex-shrink:0;white-space:nowrap;margin-left:auto}',
    '.dk-credits-label{font-size:7.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--tn-muted,#94a3b8);line-height:1.2}',
    '.dk-credits-val{font-family:"DM Mono",monospace;font-size:13px;font-weight:700;color:var(--tn-text,#0f172a);line-height:1.1}',
    '.dk-credits-sub{font-size:8px;color:var(--tn-muted,#94a3b8);line-height:1}',

    /* action row */
    '.dk-hdr-actions{display:flex;align-items:center;gap:4px;flex-shrink:0}',
    '.dk-hdr-btn{width:32px;height:32px;border-radius:8px;border:1px solid var(--tn-border,#e2e8f0);background:var(--tn-btn-bg,#fff);display:flex;align-items:center;justify-content:center;cursor:pointer;color:var(--tn-icon,#475569);position:relative;transition:all .15s;flex-shrink:0;font-family:"Aptos","Aptos Display",Segoe UI,system-ui,-apple-system,sans-serif}',
    '.dk-hdr-btn:hover{background:var(--tn-btn-hover,#f2f5fa);border-color:var(--tn-border,#cbd5e1)}',
    '.dk-hdr-btn.dk-charts-active{background:var(--tn-cortus-bg,#061C39) !important;color:var(--tn-cortus-fg,#FFC000) !important;border-color:var(--tn-cortus-bg,#061C39) !important}',
    '.dk-hdr-btn svg{width:14px;height:14px}',
    '.dk-notif-dot{position:absolute;top:5px;right:5px;width:6px;height:6px;background:var(--red,#ef4444);border-radius:50%;border:1.5px solid var(--tn-bg,#fff)}',
    '.dk-cortus-btn{padding:0 14px;height:32px;background:var(--tn-cortus-bg,#061C39);color:var(--tn-cortus-fg,#FFC000);border:none;border-radius:8px;font-size:11.5px;font-weight:700;cursor:pointer;font-family:"Aptos","Aptos Display",Segoe UI,system-ui,-apple-system,sans-serif;display:flex;align-items:center;gap:5px;transition:filter .15s;white-space:nowrap;flex-shrink:0}',
    '.dk-cortus-btn:hover{filter:brightness(1.12)}',
    '.dk-cortus-btn svg{width:12px;height:12px}',
    '.dk-hdr-avatar{width:32px;height:32px;border-radius:50%;background:var(--tn-avatar-bg,#061C39);color:var(--tn-avatar-fg,#FFC000);border:2px solid var(--tn-border,#e2e8f0);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex-shrink:0;cursor:pointer;transition:border .15s;font-family:"Aptos","Aptos Display",Segoe UI,system-ui,-apple-system,sans-serif}',
    '.dk-hdr-avatar:hover{border-color:var(--navy,#061C39)}',

    /* theme menu */
    '.dk-theme-wrap{position:relative;flex-shrink:0}',
    '.dk-theme-menu{position:absolute;top:calc(100% + 7px);right:0;background:var(--tn-menu-bg,#fff);border:1px solid var(--tn-border,#e2e8f0);border-radius:11px;min-width:158px;box-shadow:0 10px 30px rgba(6,28,57,.13);z-index:300;overflow:hidden;opacity:0;pointer-events:none;transform:translateY(-6px);transition:opacity .16s,transform .16s}',
    '.dk-theme-menu.open{opacity:1;pointer-events:all;transform:translateY(0)}',
    '.dk-tm-hdr{padding:7px 13px 6px;font-size:8.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--tn-muted,#94a3b8);border-bottom:1px solid var(--tn-border,#e2e8f0)}',
    '.dk-ti{display:flex;align-items:center;gap:9px;padding:8px 13px;cursor:pointer;font-size:12px;color:var(--tn-text,#0f172a);font-family:"Aptos","Aptos Display",Segoe UI,system-ui,-apple-system,sans-serif;transition:background .12s;position:relative}',
    '.dk-ti:hover{background:var(--tn-menu-hover,#f2f5fa)}',
    '.dk-ti.active{font-weight:600}',
    '.dk-ti .ck{margin-left:auto;color:var(--green,#10b981);font-size:12px;font-weight:700}',
    '.dk-swatch{width:13px;height:13px;border-radius:50%;flex-shrink:0}',

    /* SOR bar */
    '#sorbar-root{background:var(--tn-bg,#fff);border-bottom:1px solid var(--tn-border,#e2e8f0);padding:0 20px;display:flex;align-items:center;gap:5px;height:34px;flex-shrink:0;overflow:hidden;transition:background .25s}',
    '.dk-sor-lbl{font-size:9.5px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--tn-muted,#94a3b8);margin-right:4px;white-space:nowrap}',
    '.dk-sor-chip{display:flex;align-items:center;gap:4px;padding:2px 9px;border-radius:20px;border:1px solid var(--tn-border,#e2e8f0);font-size:10px;font-weight:500;color:var(--tn-text,#475569);white-space:nowrap;flex-shrink:0}',
    '.dk-sor-chip.edi{border-color:rgba(255,192,0,.35);background:#fff8e1;color:#92650a}',
    '.dk-sor-dot{width:5px;height:5px;border-radius:50%;flex-shrink:0}',
    '.dk-dot-live{background:var(--green,#10b981)}',
    '.dk-dot-warn{background:var(--amber,#f59e0b)}',
    '.dk-dot-off{background:#cbd5e1}',
    '@keyframes dk-pulse{0%,100%{opacity:1}50%{opacity:.35}}',
    '.dk-pulse{animation:dk-pulse 2s infinite}',
    '.dk-sor-divider{width:1px;height:16px;background:var(--tn-border,#e2e8f0);margin:0 2px;flex-shrink:0}',
    '.dk-sor-right{margin-left:auto;font-size:10px;color:var(--tn-muted,#94a3b8);display:flex;align-items:center;gap:4px;white-space:nowrap}',
    '.dk-sor-right svg{width:11px;height:11px;flex-shrink:0}',
    '.dk-sor-right .hl-green{color:var(--green,#10b981);font-weight:600}',
    '.dk-sor-right .hl-red{color:var(--red,#ef4444);font-weight:600}',
    '.dk-sor-right .hl-amber{color:var(--amber,#f59e0b);font-weight:600}',
    /* Sign-out modal */
    '.dk-signout-overlay{position:fixed;inset:0;background:rgba(6,28,57,.55);backdrop-filter:blur(6px);z-index:9998;display:flex;align-items:center;justify-content:center;opacity:0;pointer-events:none;transition:opacity .2s}',
    '.dk-signout-overlay.open{opacity:1;pointer-events:all}',
    '.dk-signout-card{background:#fff;border-radius:14px;width:340px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.25);transform:translateY(10px);transition:transform .22s}',
    '.dk-signout-overlay.open .dk-signout-card{transform:translateY(0)}',
    '.dk-signout-top{padding:20px 22px 16px;border-bottom:1px solid #e2e8f0}',
    '.dk-signout-icon{width:38px;height:38px;border-radius:10px;background:rgba(6,28,57,.07);display:flex;align-items:center;justify-content:center;margin-bottom:12px}',
    '.dk-signout-icon svg{width:18px;height:18px;color:#061C39}',
    '.dk-signout-h{font-size:15px;font-weight:700;color:#0f172a;margin-bottom:4px;font-family:inherit}',
    '.dk-signout-p{font-size:12.5px;color:#64748b;line-height:1.5}',
    '.dk-signout-actions{display:flex;gap:8px;padding:16px 22px}',
    '.dk-signout-cancel{flex:1;height:38px;border:1.5px solid #e2e8f0;border-radius:8px;background:#fff;font-size:13px;font-weight:600;color:#475569;cursor:pointer;font-family:inherit;transition:all .13s}',
    '.dk-signout-cancel:hover{background:#f1f5f9;border-color:#cbd5e1}',
    '.dk-signout-confirm{flex:1;height:38px;border:none;border-radius:8px;background:#061C39;color:#FFC000;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;transition:all .13s;display:flex;align-items:center;justify-content:center;gap:6px}',
    '.dk-signout-confirm:hover{background:#0a2a52;box-shadow:0 4px 14px rgba(6,28,57,.3)}',
    '.dk-signout-confirm svg{width:13px;height:13px}',
  ].join('');

  /* ═══════════════════════════════════════════
     THEME CSS  — pure CSS variable overrides
     each block only touches --tn-* plus a few
     layout variables that vary between themes
  ═══════════════════════════════════════════ */
  var THEME_CSS = `
/* ════════════════════════════════════════════════════════════════
   DoKrunch Theme System
   Selectors use html[data-theme] (specificity 0,1,1) to BEAT
   page-level :root (0,1,0) declarations in source order.
   All text/background rules carry !important so they override
   any inline or page-level color declarations.
════════════════════════════════════════════════════════════════ */

/* ── BASE (:root sets the aurus defaults as fallback) ── */
:root{
  --tn-bg:#ffffff; --tn-border:#e2e8f0; --tn-text:#0f172a; --tn-muted:#94a3b8;
  --tn-search-bg:#f2f5fa; --tn-search-focus:#ffffff; --tn-btn-bg:#ffffff;
  --tn-btn-hover:#f2f5fa; --tn-icon:#475569; --tn-credits-bg:#f2f5fa;
  --tn-cortus-bg:#061C39; --tn-cortus-fg:#FFC000;
  --tn-avatar-bg:#061C39; --tn-avatar-fg:#FFC000;
  --tn-menu-bg:#ffffff; --tn-menu-hover:#f2f5fa;
}

/* ══════════════════════════════
   AURUS  (navy / gold — default)
══════════════════════════════ */
html[data-theme="aurus"]{
  --tn-bg:#ffffff; --tn-border:#e2e8f0; --tn-text:#0f172a; --tn-muted:#94a3b8;
  --tn-search-bg:#f2f5fa; --tn-search-focus:#ffffff;
  --tn-btn-bg:#ffffff; --tn-btn-hover:#f2f5fa; --tn-icon:#475569;
  --tn-credits-bg:#f2f5fa; --tn-cortus-bg:#061C39; --tn-cortus-fg:#FFC000;
  --tn-avatar-bg:#061C39; --tn-avatar-fg:#FFC000;
  --tn-menu-bg:#ffffff; --tn-menu-hover:#f2f5fa;
}

/* ══════════════════════════════
   LIGHT  (clean slate / sky)
══════════════════════════════ */
html[data-theme="light"]{
  --tn-bg:#f8fafc; --tn-border:#e2e8f0; --tn-text:#1e293b; --tn-muted:#64748b;
  --tn-search-bg:#ffffff; --tn-search-focus:#ffffff;
  --tn-btn-bg:#ffffff; --tn-btn-hover:#f1f5f9; --tn-icon:#64748b;
  --tn-credits-bg:#ffffff; --tn-cortus-bg:#1e293b; --tn-cortus-fg:#f8fafc;
  --tn-avatar-bg:#3b82f6; --tn-avatar-fg:#ffffff;
  --tn-menu-bg:#ffffff; --tn-menu-hover:#f1f5f9;
  /* page palette — CSS vars cascade to any page using them */
  --surface:#f1f5f9 !important;
  --white:#ffffff !important;
  --border:#e2e8f0 !important;
  --border-dark:#cbd5e1 !important;
  --text-1:#1e293b !important;
  --text-2:#475569 !important;
  --text-3:#64748b !important;
  --text-4:#94a3b8 !important;
  --navy:#1e293b !important;
  --navy-2:#334155 !important;
  --gold:#3b82f6 !important;
  --gold-pale:#eff6ff !important;
  --gold-dim:#93c5fd !important;
}

/* ── Universal baseline: body + main content areas ── */
html[data-theme="light"] body { background:#f1f5f9 !important; color:#1e293b !important }
html[data-theme="light"] .main { background:#f1f5f9 !important }
html[data-theme="light"] .content { background:#f1f5f9 !important }
html[data-theme="light"] .ca-content { background:#f1f5f9 !important }

/* ── Universal text override: ANY element that might have dark-hardcoded text ──
   Using the attribute selector on html means we always beat page :root */
html[data-theme="light"] *:not(svg):not(path):not(circle):not(rect):not(polygon):not(polyline):not(line):not(g) {
  color: inherit;
}

/* ── Headers and navigation bars (white in light) ── */
html[data-theme="light"] .header,
html[data-theme="light"] .sor-bar,
html[data-theme="light"] #topnav-root,
html[data-theme="light"] .dk-topnav { background:#ffffff !important; border-color:#e2e8f0 !important }

/* ── Page text hierarchy ── */
html[data-theme="light"] .page-title,
html[data-theme="light"] .panel-title,
html[data-theme="light"] .kpi-value,
html[data-theme="light"] .kpi-v,
html[data-theme="light"] .stat-v,
html[data-theme="light"] .stat-c .stat-v,
html[data-theme="light"] .pg-title,
html[data-theme="light"] .erp-card-name,
html[data-theme="light"] .erp-stat-v,
html[data-theme="light"] .erp-name,
html[data-theme="light"] .can-val,
html[data-theme="light"] .sot-val,
html[data-theme="light"] .pg-kpi-v,
html[data-theme="light"] .pc-stat-v,
html[data-theme="light"] .metric-val,
html[data-theme="light"] .metric-name,
html[data-theme="light"] .vendor-name,
html[data-theme="light"] .exc-vendor,
html[data-theme="light"] .user-name,
html[data-theme="light"] .mono { color:#1e293b !important }

html[data-theme="light"] .kpi-label,
html[data-theme="light"] .kpi-l,
html[data-theme="light"] .stat-l,
html[data-theme="light"] .page-sub,
html[data-theme="light"] .pg-sub,
html[data-theme="light"] .panel-sub,
html[data-theme="light"] .kpi-sub,
html[data-theme="light"] .kpi-delta,
html[data-theme="light"] .kpi-d,
html[data-theme="light"] .metric-desc,
html[data-theme="light"] .vendor-meta,
html[data-theme="light"] .exc-age,
html[data-theme="light"] .erp-card-system,
html[data-theme="light"] .erp-stat-l,
html[data-theme="light"] .erp-sub,
html[data-theme="light"] .sync-ts,
html[data-theme="light"] .pg-kpi-l,
html[data-theme="light"] .pc-stat-l,
html[data-theme="light"] .sor-label,
html[data-theme="light"] .last-sync { color:#64748b !important }

/* ── Cards, panels, kpi-cards (white background) ── */
html[data-theme="light"] .panel,
html[data-theme="light"] .kpi,
html[data-theme="light"] .kpi-card,
html[data-theme="light"] .stat-c,
html[data-theme="light"] .stat-card,
html[data-theme="light"] .erp-card,
html[data-theme="light"] .erp-health .erp-card,
html[data-theme="light"] .cluster-card,
html[data-theme="light"] .detail-panel,
html[data-theme="light"] .conflict-list,
html[data-theme="light"] .publish-ctrl,
html[data-theme="light"] .activity-feed,
html[data-theme="light"] .pc-erp,
html[data-theme="light"] .exc-ticker,
html[data-theme="light"] .modal,
html[data-theme="light"] .dp,
html[data-theme="light"] .cmd-grid .dp,
html[data-theme="light"] .two-col .panel { background:#ffffff !important; border-color:#e2e8f0 !important }

/* ── Panel headers and sub-rows ── */
html[data-theme="light"] .panel-hdr { background:#ffffff !important; border-color:#e2e8f0 !important }
html[data-theme="light"] .panel-hdr .panel-title { color:#1e293b !important }

/* ── Tables ── */
html[data-theme="light"] table,
html[data-theme="light"] .vtable { background:#ffffff !important }
html[data-theme="light"] table th,
html[data-theme="light"] .vtable th { background:#f8fafc !important; color:#64748b !important; border-color:#e2e8f0 !important }
html[data-theme="light"] table td,
html[data-theme="light"] .vtable td { color:#334155 !important; border-color:#e2e8f0 !important }
html[data-theme="light"] table tr:hover td,
html[data-theme="light"] .vtable tr:hover td { background:#f8fafc !important }

/* ── Form inputs ── */
html[data-theme="light"] input,
html[data-theme="light"] select,
html[data-theme="light"] textarea { background:#ffffff !important; color:#1e293b !important; border-color:#e2e8f0 !important }
html[data-theme="light"] .hdr-search input { background:#f8fafc !important }
html[data-theme="light"] .hdr-search input:focus { background:#ffffff !important; border-color:#1e293b !important }

/* ── Buttons ── */
html[data-theme="light"] .btn-sm,
html[data-theme="light"] .collapse-btn,
html[data-theme="light"] .act-btn,
html[data-theme="light"] .hdr-btn,
html[data-theme="light"] .upstream-btn { background:#ffffff !important; border-color:#e2e8f0 !important; color:#475569 !important }
html[data-theme="light"] .btn-navy,
html[data-theme="light"] .cortus-btn { background:#1e293b !important; color:#f8fafc !important; border-color:#1e293b !important }

/* ── SOR chips ── */
html[data-theme="light"] .sor-chip { background:#ffffff !important; border-color:#e2e8f0 !important; color:#334155 !important }
html[data-theme="light"] .sor-chip:hover { border-color:#1e293b !important; color:#1e293b !important }

/* ── Dark-background pages (ingest, ERP bridge) that use inline bg colors ──
   These pages use .main {background:#061C39 !important} which we must beat */
html[data-theme="light"] .main * { background-color: inherit; }
html[data-theme="light"] .cmd-strip .cmd-h1 { color:#1e293b !important }
html[data-theme="light"] .cmd-strip .cmd-eyebrow { color:#3b82f6 !important }
html[data-theme="light"] .cmd-strip .cmd-sub { color:#64748b !important }
html[data-theme="light"] .live-badge { background:#ecfdf5 !important; border-color:#a7f3d0 !important; color:#065f46 !important }
html[data-theme="light"] .dp-hdr { background:#f8fafc !important; border-color:#e2e8f0 !important }
html[data-theme="light"] .dp-title { color:#64748b !important }
html[data-theme="light"] .dp { background:#ffffff !important; border-color:#e2e8f0 !important }
html[data-theme="light"] .dp-scroll { scrollbar-color:#e2e8f0 transparent }

/* ── Nav sidebar (always stays navy regardless of theme) ── */
html[data-theme="light"] #sidenav-root { background:#061C39 !important }

/* ── Misc ── */
html[data-theme="light"] .kpi-d.up { color:#059669 !important }
html[data-theme="light"] .kpi-d.dn { color:#dc2626 !important }
html[data-theme="light"] .kpi-d.nt { color:#d97706 !important }
html[data-theme="light"] .delta-up { color:#059669 !important }
html[data-theme="light"] .delta-dn { color:#dc2626 !important }
html[data-theme="light"] .erp-sync-bar { background:#e2e8f0 !important }
html[data-theme="light"] .pc-erp { background:#f8fafc !important }
html[data-theme="light"] .pc-stat { background:#f8fafc !important; border-color:#e2e8f0 !important }
html[data-theme="light"] .cf-item { background:#ffffff !important; border-color:#e2e8f0 !important }
html[data-theme="light"] .cf-item:hover { background:#f8fafc !important }
html[data-theme="light"] .cf-item.active { background:#eff6ff !important; border-left-color:#3b82f6 !important }
html[data-theme="light"] .cf-id,html[data-theme="light"] .cf-vendor { color:#1e293b !important }
html[data-theme="light"] .res-opt { background:#f8fafc !important; border-color:#e2e8f0 !important }
html[data-theme="light"] .res-opt:hover { background:#ffffff !important }
html[data-theme="light"] .res-title { color:#1e293b !important }
html[data-theme="light"] .res-desc { color:#64748b !important }
html[data-theme="light"] .entity-name { color:#1e293b !important }
html[data-theme="light"] .entity-id { color:#64748b !important }
html[data-theme="light"] .ef-tag { background:#f1f5f9 !important; color:#475569 !important; border-color:#e2e8f0 !important }
html[data-theme="light"] .canonical { background:#eff6ff !important; border-color:#bfdbfe !important }
html[data-theme="light"] .cl-hdr { background:#f8fafc !important; border-color:#e2e8f0 !important }
html[data-theme="light"] .af-msg { color:#334155 !important }
html[data-theme="light"] .af-ts { color:#94a3b8 !important }
html[data-theme="light"] .cg-label { background:#f8fafc !important; color:#64748b !important; border-color:#e2e8f0 !important }
html[data-theme="light"] .cg-hdr { background:#f8fafc !important; border-color:#e2e8f0 !important }
html[data-theme="light"] .cg-val { border-color:#e2e8f0 !important; color:#1e293b !important }
html[data-theme="light"] .log-table th,html[data-theme="light"] .sot-table th { background:#f8fafc !important }
html[data-theme="light"] .log-table td,html[data-theme="light"] .sot-table td { color:#334155 !important; border-color:#e2e8f0 !important }

/* ══════════════════════════════
   DARK  (charcoal / emerald)
══════════════════════════════ */
html[data-theme="dark"]{
  --tn-bg:#0f172a; --tn-border:rgba(255,255,255,.1); --tn-text:#e2e8f0; --tn-muted:#64748b;
  --tn-search-bg:#1e293b; --tn-search-focus:#1e293b;
  --tn-btn-bg:#1e293b; --tn-btn-hover:#334155; --tn-icon:#94a3b8;
  --tn-credits-bg:#1e293b; --tn-cortus-bg:#10b981; --tn-cortus-fg:#ffffff;
  --tn-avatar-bg:#10b981; --tn-avatar-fg:#ffffff;
  --tn-menu-bg:#1e293b; --tn-menu-hover:#334155;
  /* page palette — all !important to beat :root */
  --surface:#1e293b !important; --white:#0f172a !important;
  --border:rgba(255,255,255,.1) !important; --border-dark:rgba(255,255,255,.18) !important;
  --text-1:#e2e8f0 !important; --text-2:#cbd5e1 !important;
  --text-3:#94a3b8 !important; --text-4:#334155 !important;
  --navy:#0f172a !important; --navy-2:#1e293b !important;
  --gold:#10b981 !important;
  --green-bg:rgba(16,185,129,.15) !important; --green-dk:#34d399 !important;
  --red-bg:rgba(239,68,68,.15) !important; --red-dk:#f87171 !important;
  --amber-bg:rgba(245,158,11,.15) !important; --amber-dk:#fbbf24 !important;
  --blue-bg:rgba(59,130,246,.15) !important; --blue-dk:#93c5fd !important;
  --purple-bg:rgba(139,92,246,.15) !important; --purple-dk:#c4b5fd !important;
}
html[data-theme="dark"] body { background:#0f172a !important; color:#e2e8f0 !important }
html[data-theme="dark"] .main { background:#0f172a !important }
html[data-theme="dark"] .content { background:#0f172a !important }

/* ── Cards and panels ── */
html[data-theme="dark"] .kpi,
html[data-theme="dark"] .panel,
html[data-theme="dark"] .stat-c,
html[data-theme="dark"] .stat-card,
html[data-theme="dark"] .erp-card,
html[data-theme="dark"] .erp-health .erp-card,
html[data-theme="dark"] .cluster-card,
html[data-theme="dark"] .detail-panel,
html[data-theme="dark"] .conflict-list,
html[data-theme="dark"] .publish-ctrl,
html[data-theme="dark"] .activity-feed,
html[data-theme="dark"] .pc-erp { background:#1e293b !important; border-color:rgba(255,255,255,.1) !important }

/* ── Big metric numbers MUST be white/near-white ── */
html[data-theme="dark"] .kpi-v,
html[data-theme="dark"] .stat-v,
html[data-theme="dark"] .pg-title,
html[data-theme="dark"] .erp-stat-v,
html[data-theme="dark"] .erp-card-name,
html[data-theme="dark"] .erp-name,
html[data-theme="dark"] .panel-title,
html[data-theme="dark"] .can-val,
html[data-theme="dark"] .sot-val,
html[data-theme="dark"] .pc-stat-v,
html[data-theme="dark"] .pg-kpi-v { color:#e2e8f0 !important }

/* ── Override any inline color:var(--text-1) remaining dark ── */
html[data-theme="dark"] .kpi-l,
html[data-theme="dark"] .stat-l,
html[data-theme="dark"] .pg-sub,
html[data-theme="dark"] .panel-sub,
html[data-theme="dark"] .erp-card-system,
html[data-theme="dark"] .erp-stat-l,
html[data-theme="dark"] .erp-sub,
html[data-theme="dark"] .sync-ts,
html[data-theme="dark"] .pg-kpi-l,
html[data-theme="dark"] .pc-stat-l { color:#94a3b8 !important }

/* ── Table contrast ── */
html[data-theme="dark"] table { background:#1e293b }
html[data-theme="dark"] table th {
  background:#162032 !important; color:#94a3b8 !important;
  border-color:rgba(255,255,255,.08) !important }
html[data-theme="dark"] table td {
  color:#cbd5e1 !important; border-color:rgba(255,255,255,.07) !important }
html[data-theme="dark"] table tr:hover td { background:rgba(255,255,255,.04) !important }

/* ── Nav sidebar ── */
html[data-theme="dark"] #sidenav-root { background:#0f172a !important }
html[data-theme="dark"] .dk-nav-item.active { background:rgba(16,185,129,.12) !important; color:#10b981 !important; border-left-color:#10b981 !important }
html[data-theme="dark"] .dk-edi-pill { background:rgba(16,185,129,.1) !important; border-color:rgba(16,185,129,.25) !important }
html[data-theme="dark"] .dk-edi-pill-label { color:#10b981 !important }

/* ── Misc elements ── */
html[data-theme="dark"] .kpi-d { color:#94a3b8 !important }
html[data-theme="dark"] .kpi-d.up { color:#34d399 !important }
html[data-theme="dark"] .kpi-d.dn { color:#f87171 !important }
html[data-theme="dark"] .kpi-d.nt { color:#fbbf24 !important }
html[data-theme="dark"] input, html[data-theme="dark"] select {
  background:#1e293b !important; color:#e2e8f0 !important;
  border-color:rgba(255,255,255,.12) !important }
html[data-theme="dark"] .cf-item { background:#1e293b !important; border-color:rgba(255,255,255,.07) !important }
html[data-theme="dark"] .cf-item:hover { background:#243047 !important }
html[data-theme="dark"] .cf-item.active { background:rgba(99,102,241,.15) !important; border-left-color:#818cf8 !important }
html[data-theme="dark"] .cf-id,html[data-theme="dark"] .cf-vendor { color:#e2e8f0 !important }
html[data-theme="dark"] .cf-meta { color:#64748b !important }
html[data-theme="dark"] .can-lbl { color:#64748b !important }
html[data-theme="dark"] .sot-lbl { color:#64748b !important }
html[data-theme="dark"] .erp-sync-bar { background:rgba(255,255,255,.1) !important }
html[data-theme="dark"] .pc-erp { background:#162032 !important }
html[data-theme="dark"] .pc-stat { background:#162032 !important; border-color:rgba(255,255,255,.08) !important }
html[data-theme="dark"] .compare-grid { border-color:rgba(255,255,255,.1) !important }
html[data-theme="dark"] .cg-label { background:#162032 !important; color:#94a3b8 !important; border-color:rgba(255,255,255,.07) !important }
html[data-theme="dark"] .cg-hdr { background:#162032 !important; border-color:rgba(255,255,255,.07) !important }
html[data-theme="dark"] .cg-val { border-color:rgba(255,255,255,.07) !important; color:#e2e8f0 !important }
html[data-theme="dark"] .res-opt { background:#162032 !important; border-color:rgba(255,255,255,.1) !important }
html[data-theme="dark"] .res-opt:hover { background:#1e293b !important }
html[data-theme="dark"] .res-title { color:#e2e8f0 !important }
html[data-theme="dark"] .res-desc { color:#64748b !important }
html[data-theme="dark"] .entity-name { color:#e2e8f0 !important }
html[data-theme="dark"] .entity-id { color:#64748b !important }
html[data-theme="dark"] .ef-tag { background:#162032 !important; color:#94a3b8 !important; border-color:rgba(255,255,255,.08) !important }
html[data-theme="dark"] .canonical { background:rgba(99,102,241,.1) !important; border-color:rgba(99,102,241,.25) !important }
html[data-theme="dark"] .log-table th { background:#162032 !important }
html[data-theme="dark"] .log-table td { color:#cbd5e1 !important; border-color:rgba(255,255,255,.06) !important }
html[data-theme="dark"] .sot-table th { background:#162032 !important }
html[data-theme="dark"] .sot-table td { color:#cbd5e1 !important; border-color:rgba(255,255,255,.06) !important }
html[data-theme="dark"] .cl-hdr { background:#1e293b !important; border-color:rgba(255,255,255,.08) !important }
html[data-theme="dark"] .af-msg { color:#cbd5e1 !important }
html[data-theme="dark"] .af-ts { color:#475569 !important }
html[data-theme="dark"] .af-erp { color:#475569 !important }

/* ══════════════════════════════
   SUPPLY-CHAIN  (deep purple / violet)
══════════════════════════════ */
html[data-theme="supply-chain"]{
  --tn-bg:#1a0a2e; --tn-border:rgba(139,92,246,.22); --tn-text:#e0d7ff; --tn-muted:#7c6b9e;
  --tn-search-bg:#2d1b4e; --tn-search-focus:#2d1b4e;
  --tn-btn-bg:#2d1b4e; --tn-btn-hover:#3d2568; --tn-icon:#a78bfa;
  --tn-credits-bg:#2d1b4e; --tn-cortus-bg:#7c3aed; --tn-cortus-fg:#ffffff;
  --tn-avatar-bg:#7c3aed; --tn-avatar-fg:#ffffff;
  --tn-menu-bg:#2d1b4e; --tn-menu-hover:#3d2568;
  /* page palette */
  --surface:#2d1b4e !important; --white:#1a0a2e !important;
  --border:rgba(139,92,246,.22) !important; --border-dark:rgba(139,92,246,.4) !important;
  --text-1:#e0d7ff !important; --text-2:#c4b5fd !important;
  --text-3:#9575cd !important; --text-4:#4c3d72 !important;
  --navy:#1a0a2e !important; --navy-2:#2d1b4e !important;
  --gold:#a78bfa !important; --gold-pale:rgba(139,92,246,.12) !important;
  --green:#34d399 !important; --amber:#fbbf24 !important; --blue:#818cf8 !important;
  --red:#f87171 !important;
  --green-bg:rgba(52,211,153,.15) !important; --green-dk:#34d399 !important;
  --red-bg:rgba(248,113,113,.15) !important; --red-dk:#fca5a5 !important;
  --amber-bg:rgba(251,191,36,.15) !important; --amber-dk:#fbbf24 !important;
  --blue-bg:rgba(129,140,248,.15) !important; --blue-dk:#c7d2fe !important;
  --purple-bg:rgba(167,139,250,.15) !important; --purple-dk:#ddd6fe !important;
}
html[data-theme="supply-chain"] body { background:#0f0720 !important; color:#e0d7ff !important }
html[data-theme="supply-chain"] .main { background:#0f0720 !important }
html[data-theme="supply-chain"] .content { background:#0f0720 !important }

/* ── Cards ── */
html[data-theme="supply-chain"] .kpi,
html[data-theme="supply-chain"] .panel,
html[data-theme="supply-chain"] .stat-c,
html[data-theme="supply-chain"] .stat-card,
html[data-theme="supply-chain"] .erp-card,
html[data-theme="supply-chain"] .cluster-card,
html[data-theme="supply-chain"] .detail-panel,
html[data-theme="supply-chain"] .conflict-list,
html[data-theme="supply-chain"] .publish-ctrl,
html[data-theme="supply-chain"] .activity-feed,
html[data-theme="supply-chain"] .pc-erp { background:#2d1b4e !important; border-color:rgba(139,92,246,.25) !important }

/* ── Big numbers ── */
html[data-theme="supply-chain"] .kpi-v,
html[data-theme="supply-chain"] .stat-v,
html[data-theme="supply-chain"] .pg-title,
html[data-theme="supply-chain"] .erp-stat-v,
html[data-theme="supply-chain"] .erp-card-name,
html[data-theme="supply-chain"] .erp-name,
html[data-theme="supply-chain"] .panel-title,
html[data-theme="supply-chain"] .can-val,
html[data-theme="supply-chain"] .sot-val,
html[data-theme="supply-chain"] .pc-stat-v,
html[data-theme="supply-chain"] .pg-kpi-v { color:#e0d7ff !important }

/* ── Labels ── */
html[data-theme="supply-chain"] .kpi-l,
html[data-theme="supply-chain"] .stat-l,
html[data-theme="supply-chain"] .pg-sub,
html[data-theme="supply-chain"] .panel-sub,
html[data-theme="supply-chain"] .erp-card-system,
html[data-theme="supply-chain"] .erp-stat-l,
html[data-theme="supply-chain"] .erp-sub,
html[data-theme="supply-chain"] .sync-ts,
html[data-theme="supply-chain"] .pg-kpi-l,
html[data-theme="supply-chain"] .pc-stat-l { color:#9575cd !important }

/* ── Table ── */
html[data-theme="supply-chain"] table th {
  background:#1e0a3c !important; color:#9575cd !important;
  border-color:rgba(139,92,246,.15) !important }
html[data-theme="supply-chain"] table td {
  color:#c4b5fd !important; border-color:rgba(139,92,246,.12) !important }
html[data-theme="supply-chain"] table tr:hover td { background:rgba(139,92,246,.06) !important }
html[data-theme="supply-chain"] .log-table th,
html[data-theme="supply-chain"] .sot-table th { background:#1e0a3c !important }
html[data-theme="supply-chain"] .log-table td,
html[data-theme="supply-chain"] .sot-table td { color:#c4b5fd !important; border-color:rgba(139,92,246,.12) !important }

/* ── Nav ── */
html[data-theme="supply-chain"] #sidenav-root { background:#1a0a2e !important }
html[data-theme="supply-chain"] .dk-logo-mark { background:#7c3aed !important; color:#fff !important }
html[data-theme="supply-chain"] .dk-nav-item.active {
  background:rgba(139,92,246,.18) !important; color:#a78bfa !important;
  border-left-color:#7c3aed !important }
html[data-theme="supply-chain"] .dk-edi-pill { background:rgba(139,92,246,.1) !important; border-color:rgba(139,92,246,.28) !important }
html[data-theme="supply-chain"] .dk-edi-pill-label { color:#a78bfa !important }

/* ── Form controls ── */
html[data-theme="supply-chain"] input, html[data-theme="supply-chain"] select {
  background:#2d1b4e !important; color:#e0d7ff !important;
  border-color:rgba(139,92,246,.3) !important }
html[data-theme="supply-chain"] .kpi-d { color:#9575cd !important }
html[data-theme="supply-chain"] .kpi-d.up { color:#34d399 !important }
html[data-theme="supply-chain"] .kpi-d.dn { color:#f87171 !important }
html[data-theme="supply-chain"] .kpi-d.nt { color:#fbbf24 !important }
html[data-theme="supply-chain"] .erp-sync-bar { background:rgba(139,92,246,.2) !important }
html[data-theme="supply-chain"] .pc-erp { background:#1e0a3c !important }
html[data-theme="supply-chain"] .pc-stat { background:#1e0a3c !important; border-color:rgba(139,92,246,.2) !important }
html[data-theme="supply-chain"] .cf-item { background:#2d1b4e !important; border-color:rgba(139,92,246,.15) !important }
html[data-theme="supply-chain"] .cf-item:hover { background:#3d2568 !important }
html[data-theme="supply-chain"] .cf-item.active { background:rgba(139,92,246,.2) !important; border-left-color:#7c3aed !important }
html[data-theme="supply-chain"] .cf-id,html[data-theme="supply-chain"] .cf-vendor { color:#e0d7ff !important }
html[data-theme="supply-chain"] .entity-name { color:#e0d7ff !important }
html[data-theme="supply-chain"] .entity-id { color:#9575cd !important }
html[data-theme="supply-chain"] .ef-tag { background:#1e0a3c !important; color:#9575cd !important; border-color:rgba(139,92,246,.2) !important }
html[data-theme="supply-chain"] .canonical { background:rgba(139,92,246,.12) !important; border-color:rgba(139,92,246,.3) !important }
html[data-theme="supply-chain"] .res-opt { background:#1e0a3c !important; border-color:rgba(139,92,246,.2) !important }
html[data-theme="supply-chain"] .res-opt:hover { background:#2d1b4e !important }
html[data-theme="supply-chain"] .res-title { color:#e0d7ff !important }
html[data-theme="supply-chain"] .res-desc { color:#9575cd !important }
html[data-theme="supply-chain"] .cl-hdr { background:#2d1b4e !important; border-color:rgba(139,92,246,.15) !important }
html[data-theme="supply-chain"] .compare-grid { border-color:rgba(139,92,246,.2) !important }
html[data-theme="supply-chain"] .cg-label { background:#1e0a3c !important; color:#9575cd !important; border-color:rgba(139,92,246,.12) !important }
html[data-theme="supply-chain"] .cg-hdr { background:#1e0a3c !important; border-color:rgba(139,92,246,.12) !important }
html[data-theme="supply-chain"] .cg-val { border-color:rgba(139,92,246,.12) !important; color:#e0d7ff !important }
html[data-theme="supply-chain"] .af-msg { color:#c4b5fd !important }
html[data-theme="supply-chain"] .af-ts { color:#7c6b9e !important }
`;

  /* ── THEME DEFINITIONS (for picker UI) ── */
  var THEMES = [
    { id:'aurus',         label:'Aurus',         swatch:'#061C39', ring:'#FFC000',  desc:'Navy & gold' },
    { id:'light',         label:'Light',         swatch:'#f8fafc', ring:'#3b82f6',  desc:'Clean & airy' },
    { id:'dark',          label:'Dark',          swatch:'#0f172a', ring:'#10b981',  desc:'Charcoal & emerald' },
    { id:'supply-chain',  label:'Supply Chain',  swatch:'#1a0a2e', ring:'#7c3aed',  desc:'Purple & navy' },
  ];

  /* ── DEFAULT SOR CHIPS ── */
  var DEFAULT_SOR_ITEMS = [
    { label: 'Oracle ERP',  status: 'live' },
    { label: 'SAP Ariba',   status: 'live' },
    { label: 'Coupa',       status: 'live' },
    { label: 'NetSuite',    status: 'warn' },
    { divider: true },
    { label: 'EDI Gateway', status: 'live', edi: true },
  ];

  /* ── SVG FRAGMENTS ── */
  var SVG = {
    search:  '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" stroke-width="1.5"/><path d="M21 21l-4.35-4.35" stroke-width="1.5"/></svg>',
    notif:   '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" stroke-width="1.5"/></svg>',
    cortus:  '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9.663 17h4.673M12 3v1m0 16v1M3 12h1m16 0h1M6.343 6.343l.707.707M17.657 17.657l.707.707M6.343 17.657l.707-.707M17.657 6.343l.707-.707" stroke-width="1.5"/></svg>',
    sync:    '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" stroke-width="1.5"/></svg>',
    palette: '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" stroke-width="1.5"/><circle cx="8" cy="14" r="1.5" fill="currentColor"/><circle cx="12" cy="8" r="1.5" fill="currentColor"/><circle cx="16" cy="14" r="1.5" fill="currentColor"/></svg>',
    activity:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M22 12h-4l-3 9L9 3l-3 9H2" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    barchart:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 19V9m4 10V5m4 14v-7M5 19v-4" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    logout:  '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" stroke-width="1.5" stroke-linecap="round"/></svg>',
  };

  /* ── CURRENT THEME (persisted) ── */
  var _theme = 'aurus';
  try { _theme = localStorage.getItem('dk-theme') || 'aurus'; } catch(e) {}

  /* ── INJECT CSS ── */
  function injectStyles() {
    if (document.getElementById('dk-topnav-styles')) return;
    var s  = document.createElement('style');
    s.id   = 'dk-topnav-styles';
    s.textContent = CSS + '\n' + THEME_CSS;
    document.head.appendChild(s);  /* append AFTER page :root so specificity wins */
    // apply persisted theme immediately
    document.documentElement.setAttribute('data-theme', _theme);
  }

  /* ── BREADCRUMBS ── */
  function crumbHTML(crumbs) {
    if (!crumbs || !crumbs.length) return '';
    return crumbs.map(function (c, i) {
      var last = i === crumbs.length - 1;
      var txt  = last
        ? '<span style="color:var(--tn-text)">' + c.label + '</span>'
        : (c.href ? '<a onclick="location.href=\'' + c.href + '\'">' + c.label + '</a>' : '<span>' + c.label + '</span>');
      return txt + (last ? '' : '<span> / </span>');
    }).join('');
  }

  /* ── SOR CHIPS ── */
  function sorChips(items) {
    return items.map(function (item) {
      if (item.divider) return '<div class="dk-sor-divider"></div>';
      var dot = 'dk-sor-dot dk-dot-' + (item.status || 'off') + (item.status === 'live' ? ' dk-pulse' : '');
      return '<div class="dk-sor-chip' + (item.edi ? ' edi' : '') + '"><span class="' + dot + '"></span>' + item.label + '</div>';
    }).join('');
  }

  /* ── THEME MENU HTML ── */
  function themeMenuHTML() {
    var items = THEMES.map(function (t) {
      var active = t.id === _theme;
      return '<div class="dk-ti' + (active ? ' active' : '') + '" onclick="DoKrunchTopNav.setTheme(\'' + t.id + '\')">' +
        '<span class="dk-swatch" style="background:' + t.swatch + ';border:2px solid ' + t.ring + '"></span>' +
        '<span>' + t.label + '<br><span style="font-size:9px;font-weight:400;color:var(--tn-muted)">' + t.desc + '</span></span>' +
        (active ? '<span class="ck">&#10003;</span>' : '') +
      '</div>';
    }).join('');
    return '<div class="dk-theme-wrap">' +
      '<button class="dk-hdr-btn" id="dk-theme-btn" title="Switch theme" onclick="DoKrunchTopNav.toggleThemeMenu(event)">' + SVG.palette + '</button>' +
      '<div class="dk-theme-menu" id="dk-theme-menu"><div class="dk-tm-hdr">Interface Theme</div>' + items + '</div>' +
    '</div>';
  }

  /* ═══════════════════════════════════════════
     RENDER TOPNAV
  ═══════════════════════════════════════════ */
  function renderTopNav(config) {
    var el = document.getElementById('topnav-root');
    if (!el) return;

    var title    = config.title    || 'DoKrunch';
    var org      = config.org      || 'Sealogix LLC';
    var subtitle = config.subtitle !== undefined ? config.subtitle
                  : 'Powered by DoKrunch&#174; from <strong style="color:var(--tn-cortus-bg)">aurus.ai</strong>';
    var crumbs   = config.crumbs   || [];
    var search   = config.search   || 'Search\u2026';
    var credits  = config.credits  !== undefined ? config.credits : 3466;
    var initials = (config.user && config.user.initials) || 'SG';

    el.innerHTML =
      /* ── left: org / crumbs ── */
      '<div class="dk-org-block">' +
        (config.clientLogo ? '<img src="' + config.clientLogo + '" style="height:28px;max-width:120px;object-fit:contain;margin-bottom:2px" onerror="this.style.display=\'none\'">' : '') +
        '<div class="dk-org-name">' + org + '</div>' +
        (crumbs.length
          ? '<div class="dk-page-crumb">' + crumbHTML(crumbs) + '</div>'
          : '<div class="dk-org-sub">' + subtitle + '</div>') +
      '</div>' +

      /* ── search ── */
      '<div class="dk-search">' +
        '<span class="dk-search-icon">' + SVG.search + '</span>' +
        '<input type="text" placeholder="' + search + '">' +
      '</div>' +

      /* ── credits ── */
      (credits !== null
        ? '<div class="dk-credits" title="Document processing credits remaining">' +
            '<span class="dk-credits-label">Document Credits</span>' +
            '<span class="dk-credits-val">' + Number(credits).toLocaleString() + '</span>' +
            '<span class="dk-credits-sub">left</span>' +
          '</div>'
        : '') +

      /* ── action buttons ── */
      '<div class="dk-hdr-actions" style="' + (credits === null ? 'margin-left:auto;' : '') + 'display:flex;align-items:center;gap:4px;flex-shrink:0">' +
        '<button class="dk-cortus-btn" onclick="alert(\'Cortus AI \u2014 coming soon\')">' + SVG.cortus + 'Try Cortus</button>' +
        '<button class="dk-hdr-btn" id="dk-chart-toggle-btn" title="Toggle charts" onclick="DoKrunchTopNav.toggleCharts()">' + SVG.barchart + '</button>' +
        themeMenuHTML() +
        '<button class="dk-hdr-btn" title="Accessibility" style="font-size:11.5px;font-weight:700;letter-spacing:-.5px">A</button>' +
        '<button class="dk-hdr-btn" title="Notifications">' + SVG.notif + '<span class="dk-notif-dot"></span></button>' +
        '<div class="dk-hdr-avatar" title="Account">' + initials + '</div>' +
        '<button class="dk-hdr-btn" title="Sign out" onclick="DoKrunchTopNav.showSignOutModal()">' + SVG.logout + '</button>' +
      '</div>';

    /* close theme menu on outside click */
    if (!document._dkThemeOutsideListener) {
      document._dkThemeOutsideListener = true;
      document.addEventListener('click', function (e) {
        var menu = document.getElementById('dk-theme-menu');
        var btn  = document.getElementById('dk-theme-btn');
        if (menu && menu.classList.contains('open') && !menu.contains(e.target) && e.target !== btn && !btn.contains(e.target)) {
          menu.classList.remove('open');
        }
      });
    }
  }

  /* ═══════════════════════════════════════════
     RENDER SOR BAR
  ═══════════════════════════════════════════ */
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

  /* ═══════════════════════════════════════════
     PUBLIC API
  ═══════════════════════════════════════════ */
  window.DoKrunchTopNav = {

    init: function (config) {
      injectStyles();
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { render(config); });
      } else {
        render(config);
      }
    },

    update: function (config) { render(config); },

    /**
     * Switch theme.
     * @param {'aurus'|'light'|'dark'|'supply-chain'} id
     */
    setTheme: function (id) {
      _theme = id;
      document.documentElement.setAttribute('data-theme', id);
      try { localStorage.setItem('dk-theme', id); } catch(e) {}
      /* refresh checkmarks in open menu */
      var menu = document.getElementById('dk-theme-menu');
      if (menu) {
        menu.querySelectorAll('.dk-ti').forEach(function (el) {
          var m   = el.getAttribute('onclick').match(/'([^']+)'/);
          var tid = m ? m[1] : '';
          var act = tid === id;
          el.classList.toggle('active', act);
          var existing = el.querySelector('.ck');
          if (act && !existing) {
            var sp = document.createElement('span'); sp.className = 'ck'; sp.textContent = '✓';
            el.appendChild(sp);
          } else if (!act && existing) {
            existing.remove();
          }
        });
        menu.classList.remove('open');
      }
    },

    toggleCharts: function () {
      /* ── Generic chart toggle — works on every page ──
         Handles three patterns:
         1. .chart-body.collapsed  (exception-queue)
         2. .chart-body.hidden     (PO dashboard individual panels)
         3. .charts-grid.collapsed (PO dashboard master grid)
         4. any future .chart-body containers
      */
      var btn = document.getElementById('dk-chart-toggle-btn');

      /* Collect every chart container on this page */
      var bodies   = document.querySelectorAll('.chart-body');
      var grids    = document.querySelectorAll('.charts-grid');
      var hasCharts = bodies.length || grids.length;
      if (!hasCharts) return;

      /* Determine current visibility:
         Charts are "visible" if ANY body is not hidden/collapsed,
         OR any grid is not collapsed */
      var anyVisible =
        Array.prototype.some.call(bodies, function(b){
          return !b.classList.contains('collapsed') && !b.classList.contains('hidden');
        }) ||
        Array.prototype.some.call(grids, function(g){
          return !g.classList.contains('collapsed');
        });

      if (anyVisible) {
        /* ── HIDE ALL ── */
        bodies.forEach(function(b) {
          /* Pattern 1: collapsed (exception-queue) */
          b.classList.add('collapsed');
          /* Pattern 2: hidden (PO dashboard panels) */
          b.classList.add('hidden');
          /* Sync individual collapse buttons if present */
          var btnId = b.id ? b.id.replace('chart-body-','cb') : null;
          var localBtn = btnId ? document.getElementById(btnId) : null;
          if (localBtn) localBtn.classList.add('open');
          /* Rotate any collapse-btn chevron inside the panel header */
          var hdr = b.previousElementSibling;
          if (hdr) {
            var svg = hdr.querySelector('.chart-collapse-btn svg, .collapse-btn svg');
            if (svg) svg.style.transform = 'rotate(-90deg)';
          }
        });
        /* Pattern 3: collapse master grids */
        grids.forEach(function(g){ g.classList.add('collapsed'); });
        /* Sync any page-level master toggle button */
        var masterBtn = document.getElementById('masterToggle');
        if (masterBtn) {
          masterBtn.innerHTML =
            '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M5 15l7-7 7 7" stroke-width="1.5" stroke-linecap="round"/></svg>Show charts';
          masterBtn.classList.add('collapsed');
        }
        if (btn) btn.classList.add('dk-charts-active');

      } else {
        /* ── SHOW ALL ── */
        bodies.forEach(function(b) {
          b.classList.remove('collapsed');
          b.classList.remove('hidden');
          var btnId = b.id ? b.id.replace('chart-body-','cb') : null;
          var localBtn = btnId ? document.getElementById(btnId) : null;
          if (localBtn) localBtn.classList.remove('open');
          var hdr = b.previousElementSibling;
          if (hdr) {
            var svg = hdr.querySelector('.chart-collapse-btn svg, .collapse-btn svg');
            if (svg) svg.style.transform = '';
          }
        });
        grids.forEach(function(g){ g.classList.remove('collapsed'); });
        var masterBtn = document.getElementById('masterToggle');
        if (masterBtn) {
          masterBtn.innerHTML =
            '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M19 9l-7 7-7-7" stroke-width="1.5" stroke-linecap="round"/></svg>Hide charts';
          masterBtn.classList.remove('collapsed');
        }
        if (btn) btn.classList.remove('dk-charts-active');
      }
    },

    showSignOutModal: function () {
      /* Build modal on first call, reuse after */
      var existing = document.getElementById('dk-signout-overlay');
      if (!existing) {
        var el = document.createElement('div');
        el.id = 'dk-signout-overlay';
        el.className = 'dk-signout-overlay';
        el.innerHTML =
          '<div class="dk-signout-card">' +
            '<div class="dk-signout-top">' +
              '<div class="dk-signout-icon">' +
                '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" stroke-width="1.5" stroke-linecap="round"/></svg>' +
              '</div>' +
              '<div class="dk-signout-h">Sign out?</div>' +
              '<div class="dk-signout-p">You will be returned to the login page. Any unsaved work will be lost.</div>' +
            '</div>' +
            '<div class="dk-signout-actions">' +
              '<button class="dk-signout-cancel" onclick="DoKrunchTopNav.hideSignOutModal()">Cancel</button>' +
              '<button class="dk-signout-confirm" onclick="DoKrunchTopNav.confirmSignOut()">' +
                '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" stroke-width="1.5" stroke-linecap="round"/></svg>' +
                'Sign out' +
              '</button>' +
            '</div>' +
          '</div>';
        /* Close on overlay click */
        el.addEventListener('click', function(e){
          if (e.target === el) DoKrunchTopNav.hideSignOutModal();
        });
        document.body.appendChild(el);
      }
      setTimeout(function(){
        document.getElementById('dk-signout-overlay').classList.add('open');
      }, 10);
    },

    hideSignOutModal: function () {
      var el = document.getElementById('dk-signout-overlay');
      if (el) el.classList.remove('open');
    },

    confirmSignOut: function () {
      DoKrunchTopNav.hideSignOutModal();
      /* Small delay so modal closes cleanly before nav */
      setTimeout(function(){ window.location.href = 'nexus-login.html'; }, 180);
    },

    toggleThemeMenu: function (e) {
      e.stopPropagation();
      var menu = document.getElementById('dk-theme-menu');
      if (menu) menu.classList.toggle('open');
    },

    currentTheme: function () { return _theme; },
    DEFAULT_SOR_ITEMS: DEFAULT_SOR_ITEMS,
    THEMES: THEMES,
  };

}());
