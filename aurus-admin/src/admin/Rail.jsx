/* Rail.jsx — collapsible navy left rail, ported from admin-shell.js railHTML()/
   NAV(). Preferences (collapse + section open/closed + product context) persist
   to localStorage via adminStore, matching the reference behavior. */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RawIcon } from './Icon.jsx'
import { SV } from './railIcons.js'
import { navigate } from './router.js'
import {
  Store,
  getProduct,
  setProduct,
  getPrefs,
  setPref,
  sectionOpen,
  setSectionOpen,
} from './adminStore.js'

function buildNav() {
  const d = Store.dashboard()
  const pendVerify = Store.clients().filter((c) =>
    c.verifications.some((v) => v.status === 'pending'),
  ).length
  const pid = getProduct()
  return [
    {
      label: 'Overview',
      items: [{ id: 'home', label: 'Command center', href: 'index.html', icon: 'dashboard' }],
    },
    {
      label: 'Client lifecycle',
      items: [
        { id: 'queue', label: 'Provisioning queue', href: 'queue.html', icon: 'inbox', badge: d.pendingReview, tone: 'red' },
        { id: 'clients', label: 'Clients', href: 'clients.html', icon: 'building' },
        { id: 'diligence', label: 'Due diligence', href: 'diligence.html', icon: 'shieldcheck', badge: pendVerify, tone: 'amber' },
        { id: 'billing', label: 'Billing & payments', href: 'billing.html', icon: 'card' },
      ],
    },
    {
      label: 'Product config',
      items: [
        { id: 'products', label: 'Products', href: 'products.html', icon: 'apps' },
        { id: 'menus', label: 'Menus', href: 'menus.html', icon: 'list', badge: Store.menus(pid).length },
        { id: 'roles', label: 'Roles', href: 'roles.html', icon: 'shield', badge: Store.roles(pid).length },
        { id: 'mapping', label: 'Role × menu', href: 'mapping.html', icon: 'link' },
        { id: 'packages', label: 'Packages & pricing', href: 'packages.html', icon: 'package' },
        { id: 'preview', label: 'Nav preview', href: 'preview.html', icon: 'eye' },
      ],
    },
    {
      label: 'Platform',
      items: [
        { id: 'usage', label: 'Usage & credits', href: 'usage.html', icon: 'gauge' },
        { id: 'catalog', label: 'Solution catalog', href: 'catalog.html', icon: 'bag' },
        { id: 'integrations', label: 'Integrations', href: 'integrations.html', icon: 'plug' },
        { id: 'audit', label: 'Audit log', href: 'audit.html', icon: 'history' },
        { id: 'compliance', label: 'Compliance', href: 'compliance.html', icon: 'cert' },
      ],
    },
    {
      label: 'Settings',
      items: [{ id: 'preferences', label: 'Preferences', href: 'preferences.html', icon: 'settings' }],
    },
  ]
}

export default function Rail({ active }) {
  const [collapsed, setCollapsed] = useState(getPrefs().railCollapsed)
  const [openSections, setOpenSections] = useState(() => {
    const map = {}
    buildNav().forEach((s) => (map[s.label] = sectionOpen(s.label)))
    return map
  })
  const [ctxOpen, setCtxOpen] = useState(false)
  const [ctxPos, setCtxPos] = useState(null) // fixed-position coords for the dropdown

  const nav = buildNav()
  const products = Store.products()
  const cur = Store.product(getProduct())
  const trigRef = useRef(null)

  function toggleRail() {
    const next = !collapsed
    setCollapsed(next)
    setPref('railCollapsed', next)
    setCtxOpen(false)
  }
  function toggleSection(label) {
    const next = !openSections[label]
    setOpenSections((s) => ({ ...s, [label]: next }))
    setSectionOpen(label, next)
  }
  function switchProduct(id) {
    setProduct(id)
    window.location.reload()
  }

  // Open the dropdown anchored above the trigger with fixed coords, so it
  // escapes the rail's overflow:hidden (see admin.css .dk-ctx-dd { position:fixed }).
  function toggleCtx() {
    if (ctxOpen) {
      setCtxOpen(false)
      return
    }
    const r = trigRef.current.getBoundingClientRect()
    setCtxPos({
      left: r.left,
      bottom: window.innerHeight - r.top + 6,
      width: Math.max(r.width, 200),
    })
    setCtxOpen(true)
  }

  // close the context dropdown on outside click
  useEffect(() => {
    if (!ctxOpen) return
    const onDoc = (e) => {
      if (trigRef.current && trigRef.current.contains(e.target)) return
      if (e.target.closest && e.target.closest('.dk-ctx-dd')) return
      setCtxOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [ctxOpen])

  return (
    <aside id="sidenav-root" className={collapsed ? 'collapsed' : ''}>
      <div className="dk-logo-wrap">
        <button className="dk-burger" onClick={toggleRail} aria-label="Toggle navigation">
          <RawIcon html={SV.menu} />
        </button>
        <div className="dk-logo-mark" title="Aurus.ai Admin">
          <span className="dk-logo-fallback">
            AURUS<span style={{ color: '#fff', fontWeight: 700 }}>.AI</span>
          </span>
        </div>
      </div>

      <div className="dk-nav-scroll">
        {nav.map((sec) => {
          const open = openSections[sec.label]
          return (
            <div className={'dk-section' + (open ? '' : ' collapsed')} key={sec.label}>
              <div className="dk-section-hdr" onClick={() => toggleSection(sec.label)}>
                <div className="dk-section-label">{sec.label}</div>
                <div className="dk-section-caret">
                  <RawIcon html={SV.caret} />
                </div>
              </div>
              <div className="dk-section-items">
                {sec.items.map((it) => {
                  const isActive = it.id === active
                  const showBadge = it.badge != null && it.badge !== '' && it.badge !== 0
                  return (
                    <a
                      className={'dk-item' + (isActive ? ' active' : '')}
                      href={'#/' + it.id}
                      key={it.id}
                      onClick={(e) => {
                        e.preventDefault()
                        navigate(it.id)
                      }}
                    >
                      <RawIcon html={SV[it.icon] || SV.dashboard} />
                      <span className="dk-item-label">{it.label}</span>
                      {showBadge && <span className={'dk-count ' + (it.tone || '')}>{it.badge}</span>}
                    </a>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      <div className="dk-rail-foot">
        <div className="dk-ctx-label">Config product context</div>
        <div className="dk-ctx-trigger" ref={trigRef} onClick={toggleCtx}>
          <span className="dk-ctx-dot" style={{ background: cur.color }} />
          <span className="dk-ctx-name">{cur.name}</span>
          <span className="dk-ctx-caret">
            <RawIcon html={SV.caret} />
          </span>
        </div>
      </div>

      {ctxOpen &&
        ctxPos &&
        createPortal(
          <div
            className="dk-ctx-dd open"
            style={{
              position: 'fixed',
              left: ctxPos.left,
              bottom: ctxPos.bottom,
              width: ctxPos.width,
            }}
          >
            <div className="dk-ctx-dd-hdr">Switch product context</div>
            {products.map((p) => {
              const on = p.id === cur.id
              return (
                <div
                  className={'dk-ctx-opt' + (on ? ' active' : '')}
                  key={p.id}
                  onClick={() => switchProduct(p.id)}
                >
                  <span className="dk-ctx-dot" style={{ background: p.color }} />
                  {p.name}
                  {on && (
                    <span className="ck">
                      <RawIcon html={SV.check} />
                    </span>
                  )}
                </div>
              )
            })}
          </div>,
          document.body,
        )}
    </aside>
  )
}
