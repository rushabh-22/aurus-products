import { useEffect, useState } from 'react'
import AdminLayout from './admin/AdminLayout.jsx'
import AdminLogin from './admin/AdminLogin.jsx'
import ProductsPage from './admin/ProductsPage.jsx'
import MenusPage from './admin/MenusPage.jsx'
import RolesPage from './admin/RolesPage.jsx'
import MappingPage from './admin/MappingPage.jsx'
import PackagesPage from './admin/PackagesPage.jsx'
import PreviewPage from './admin/PreviewPage.jsx'
import HomePage from './admin/HomePage.jsx'
import ClientsPage from './admin/ClientsPage.jsx'
import ClientPage from './admin/ClientPage.jsx'
import DiligencePage from './admin/DiligencePage.jsx'
import BillingPage from './admin/BillingPage.jsx'
import CatalogPage from './admin/CatalogPage.jsx'
import IntegrationsPage from './admin/IntegrationsPage.jsx'
import AuditPage from './admin/AuditPage.jsx'
import CompliancePage from './admin/CompliancePage.jsx'
import QueuePage from './admin/QueuePage.jsx'
import UsagePage from './admin/UsagePage.jsx'
import PreferencesPage from './admin/PreferencesPage.jsx'
import PlaceholderPage from './admin/PlaceholderPage.jsx'
import { useHashRoute } from './admin/router.js'
import { Store } from './admin/adminStore.js'
import { AUTH_EXPIRED_EVENT, clearAdminToken, ensureAdminSession, hasAdminToken } from './admin/adminApi.js'

// Pages ported to React, keyed by rail id.
const PAGES = {
  home: HomePage,
  queue: QueuePage,
  clients: ClientsPage,
  diligence: DiligencePage,
  billing: BillingPage,
  products: ProductsPage,
  menus: MenusPage,
  roles: RolesPage,
  mapping: MappingPage,
  packages: PackagesPage,
  preview: PreviewPage,
  usage: UsagePage,
  catalog: CatalogPage,
  integrations: IntegrationsPage,
  audit: AuditPage,
  compliance: CompliancePage,
  preferences: PreferencesPage,
}

// Every rail destination → crumb label (placeholder pages for the rest).
const LABELS = {
  home: 'Command center',
  queue: 'Provisioning queue',
  clients: 'Clients',
  diligence: 'Due diligence',
  billing: 'Billing & payments',
  products: 'Products',
  menus: 'Menus',
  roles: 'Roles',
  mapping: 'Role × menu',
  packages: 'Packages & pricing',
  preview: 'Nav preview',
  usage: 'Usage & credits',
  catalog: 'Solution catalog',
  integrations: 'Integrations',
  audit: 'Audit log',
  compliance: 'Compliance',
  preferences: 'Preferences',
}

function App() {
  const [authenticated, setAuthenticated] = useState(() => hasAdminToken())
  const [checkingAuth, setCheckingAuth] = useState(() => hasAdminToken())
  const { id: route, param } = useHashRoute()

  useEffect(() => {
    const onExpired = () => {
      clearAdminToken()
      setAuthenticated(false)
      setCheckingAuth(false)
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired)
  }, [])

  useEffect(() => {
    if (!authenticated) {
      setCheckingAuth(false)
      return undefined
    }

    let mounted = true
    setCheckingAuth(true)
    ensureAdminSession()
      .then(() => {
        if (mounted) setCheckingAuth(false)
      })
      .catch(() => {
        if (!mounted) return
        clearAdminToken()
        setAuthenticated(false)
        setCheckingAuth(false)
      })

    return () => {
      mounted = false
    }
  }, [authenticated])

  const logout = () => {
    clearAdminToken()
    setAuthenticated(false)
  }

  if (checkingAuth) {
    return (
      <main className="adm-login-shell">
        <div className="adm-login-card">
          <h1>Aurus Admin</h1>
          <p>Restoring your admin session...</p>
        </div>
      </main>
    )
  }

  if (!authenticated) {
    return <AdminLogin onLogin={() => setAuthenticated(true)} />
  }

  // Client detail page — reached from any client list (#/client/<id>).
  if (route === 'client') {
    const c = Store.client(param)
    return (
      <AdminLayout
        active="clients"
        crumbs={[{ label: 'Clients' }, { label: c ? c.orgName : 'Client' }]}
        onLogout={logout}
      >
        <ClientPage />
      </AdminLayout>
    )
  }

  const id = LABELS[route] ? route : 'products'
  const label = LABELS[id]
  const Page = PAGES[id]

  return (
    <AdminLayout active={id} crumbs={[{ label }]} onLogout={logout}>
      {Page ? <Page /> : <PlaceholderPage title={label} />}
    </AdminLayout>
  )
}

export default App
