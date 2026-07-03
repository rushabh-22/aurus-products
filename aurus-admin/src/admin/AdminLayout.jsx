/* AdminLayout.jsx — the admin chrome: navy rail (React) + AurusTopNav (reused
   vanilla component) + content area + footer. Mirrors Shell.mount() from
   admin-shell.js but keeps React in control of the DOM. */
import { useEffect } from 'react'
import './shell.css'
import './admin.css'
import './overrides.css'
import './topnav-bar.js' // side-effect: registers window.AurusTopNav (+ its CSS)
import Rail from './Rail.jsx'
import AdminUIProvider from './AdminUI.jsx'

export default function AdminLayout({ active, crumbs = [], children, onLogout }) {
  useEffect(() => {
    window.AurusAdminSignOut = () => {
      if (typeof onLogout === 'function') onLogout()
    }

    return () => {
      if (window.AurusAdminSignOut) delete window.AurusAdminSignOut
    }
  }, [onLogout])

  useEffect(() => {
    const full = [{ label: 'Aurus admin', href: 'index.html' }].concat(crumbs)
    window.AurusTopNav.init({
      org: 'Aurus.ai · Platform admin',
      subtitle: 'Powered by Aurus',
      crumbs: full,
      credits: null,
      search: 'Search clients, products, roles…',
      user: { initials: 'KS' },
    })
  }, [crumbs])

  return (
    <AdminUIProvider>
      <div className="aurus-admin">
        <Rail active={active} />
        <div className="main">
          <header id="topnav-root" />
          <main className="dk-content">
            <div id="pageWrap">{children}</div>
          </main>
        <footer className="dk-footer">
          <div className="dk-footer-left">
            <span className="dk-footer-copyright">© 2026 Aurus.ai</span>
            <span className="dk-footer-confidential">Confidential</span>
          </div>
          <div className="dk-footer-badges">
            <span className="dk-footer-badge">21 CFR Part 11</span>
            <span className="dk-footer-badge">SOC 2 Type II</span>
            <span className="dk-footer-badge">GxP</span>
          </div>
          <div className="dk-footer-right">Aurus.ai · Platform admin · v0.2</div>
        </footer>
        </div>
      </div>
    </AdminUIProvider>
  )
}
