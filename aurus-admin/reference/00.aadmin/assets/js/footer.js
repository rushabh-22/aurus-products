/*
 * footer.js — Aurus Pharma Modular Footer
 *
 * Usage:
 *   <div id="footer-root"></div>
 *   <script src="assets/js/footer.js"></script>
 *   AurusFooter.init({ site: 'Medisyn Biopharma · Site A', version: 'v1.0' })
 *
 * Structure:
 *   • Left:   copyright + confidentiality
 *   • Mid:    compliance badges (21 CFR, SOC 2, GxP)
 *   • Right:  site/version meta + small "powered by Aurus" banner (inconspicuous)
 */

(function () {
  'use strict';

  var CSS = [
    '.dk-footer{display:flex;align-items:center;justify-content:space-between;padding:10px 24px;background:#fafbfc;border-top:1px solid #e2e8f0;font-family:\'Inter\',-apple-system,sans-serif;font-size:10.5px;color:#64748b;flex-shrink:0;gap:16px;flex-wrap:wrap}',
    '.dk-footer-left{display:flex;align-items:center;gap:12px;flex-shrink:0}',
    '.dk-footer-copyright{font-weight:500;color:#475569}',
    '.dk-footer-confidential{font-family:\'JetBrains Mono\',monospace;font-size:9px;letter-spacing:.08em;text-transform:uppercase;color:#94a3b8;padding:2px 7px;background:#fff;border:1px solid #e2e8f0;border-radius:3px}',
    '.dk-footer-badges{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:center;flex:1;min-width:0}',
    '.dk-footer-badge{font-family:\'JetBrains Mono\',monospace;font-size:9px;letter-spacing:.06em;text-transform:uppercase;color:#64748b;padding:3px 8px;background:#fff;border:1px solid #e2e8f0;border-radius:3px;font-weight:600}',
    '.dk-footer-right{display:flex;align-items:center;gap:14px;flex-shrink:0}',
    '.dk-footer-site{font-family:\'JetBrains Mono\',monospace;font-size:10px;color:#94a3b8;letter-spacing:.02em}',
    '.dk-footer-powered{display:flex;align-items:center;gap:6px;opacity:.6;transition:opacity .15s;padding-left:12px;border-left:1px solid #e2e8f0}',
    '.dk-footer-powered:hover{opacity:.95}',
    '.dk-footer-powered-label{font-family:\'JetBrains Mono\',monospace;font-size:8.5px;letter-spacing:.08em;text-transform:uppercase;color:#94a3b8;font-weight:600;white-space:nowrap}',
    '.dk-footer-powered-img{height:14px;width:auto;display:block}',
    '@media (max-width: 720px){.dk-footer{padding:10px 14px;gap:10px}.dk-footer-badges{order:3;width:100%;justify-content:flex-start}}'
  ].join('');

  function injectStyles() {
    if (document.getElementById('dk-footer-styles')) return;
    var s = document.createElement('style');
    s.id = 'dk-footer-styles';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function init(cfg) {
    cfg = cfg || {};
    var site = cfg.site || 'Medisyn Biopharma · Site A';
    var version = cfg.version || 'v1.0';

    injectStyles();

    var el = document.getElementById('footer-root');
    if (!el) return;

    el.outerHTML =
      '<footer class="dk-footer">' +
        '<div class="dk-footer-left">' +
          '<span class="dk-footer-copyright">© 2026 ' + site.split('·')[0].trim() + '</span>' +
          '<span class="dk-footer-confidential">Confidential</span>' +
        '</div>' +
        '<div class="dk-footer-badges">' +
          '<span class="dk-footer-badge">21 CFR Part 11</span>' +
          '<span class="dk-footer-badge">SOC 2 Type II</span>' +
          '<span class="dk-footer-badge">GxP</span>' +
        '</div>' +
        '<div class="dk-footer-right">' +
          '<span class="dk-footer-site">' + site + ' · ' + version + '</span>' +
          '<div class="dk-footer-powered" title="Powered by Aurus">' +
            '<span class="dk-footer-powered-label">powered by</span>' +
            '<span style="font-family:\'Inter\',sans-serif;font-size:11px;font-weight:700;color:#061C39;letter-spacing:-.2px">Aurus<span style="color:#B8973E">.ai</span></span>' +
          '</div>' +
        '</div>' +
      '</footer>';
  }

  window.AurusFooter = { init: init };
}());
