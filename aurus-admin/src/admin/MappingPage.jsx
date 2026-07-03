/* MappingPage.jsx — React port of reference/00.aadmin/mapping.html.
   The Role × menu access matrix: toggle a cell to grant/revoke a menu for a
   role. Menus are ordered parents-then-children. */
import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import PageHead from './PageHead.jsx'
import { Store, productObj } from './adminStore.js'
import { useAdminUI } from './AdminUI.jsx'
import { platformProductDetail, updatePlatformRole } from './adminApi.js'

export default function MappingPage() {
  const [, setTick] = useState(0)
  const refresh = () => setTick((t) => t + 1)
  const { toast } = useAdminUI()

  const p = productObj()
  const productSlug = p.slug || p.id
  const [loading, setLoading] = useState(false)
  const [remoteConnected, setRemoteConnected] = useState(false)
  const [roles, setRoles] = useState(() =>
    Store.roles(p.id).map((r) => ({ ...r, key: r.key || r.code, label: r.label || r.name })),
  )
  const [menus, setMenus] = useState(() => Store.menus(p.id))
  const [roleMenuMap, setRoleMenuMap] = useState([])

  useEffect(() => {
    let mounted = true
    async function load() {
      if (!productSlug) return
      setLoading(true)
      try {
        const cfg = await platformProductDetail(productSlug)
        if (!mounted) return

        setRemoteConnected(true)
        setRoles(
          (cfg.roles || []).map((r) => ({
            id: r.id,
            code: r.code,
            key: r.code,
            label: r.name,
            productId: p.id,
          })),
        )
        setMenus(
          (cfg.menus || []).map((m) => ({
            id: m.id,
            code: m.code,
            key: m.code,
            name: m.name,
            parentId: m.parent || null,
            url: m.url,
            order: m.order ?? 0,
            category: m.category || 'Main',
          })),
        )
        setRoleMenuMap(cfg.role_menus || [])
      } catch {
        if (!mounted) return
        setRemoteConnected(false)
        setRoles(
          Store.roles(p.id).map((r) => ({
            ...r,
            key: r.key || r.code,
            label: r.label || r.name,
          })),
        )
        setMenus(Store.menus(p.id))
        setRoleMenuMap(Store.all().mappings || [])
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [productSlug, p.id])

  const ordered = []
  const parentless = menus.filter((m) => !m.parentId)
  parentless.forEach((m) => {
    ordered.push(m)
    menus.filter((k) => k.parentId === m.id).forEach((k) => ordered.push(k))
  })
  menus.forEach((m) => {
    if (ordered.indexOf(m) < 0) ordered.push(m)
  })

  function isMapped(role, menu) {
    if (remoteConnected) {
      const roleCode = role.code || role.key
      const menuCode = menu.code || menu.key
      return roleMenuMap.some((rm) => rm.role_code === roleCode && rm.menu_code === menuCode)
    }
    return Store.isMapped(role.id, menu.id)
  }

  async function toggle(role, menu) {
    if (remoteConnected) {
      const roleCode = role.code || role.key
      const menuCode = menu.code || menu.key
      const currentMenus = new Set(
        roleMenuMap.filter((rm) => rm.role_code === roleCode).map((rm) => rm.menu_code),
      )
      const nextMenus = new Set(currentMenus)
      if (currentMenus.has(menuCode)) nextMenus.delete(menuCode)
      else nextMenus.add(menuCode)

      try {
        const defaultLandingCodes = roleMenuMap
          .filter((rm) => rm.role_code === roleCode && rm.is_default_landing)
          .map((rm) => rm.menu_code)
          .filter((code) => nextMenus.has(code))
        await updatePlatformRole(productSlug, role.code || role.key, {
          menu_codes: Array.from(nextMenus),
          default_landing_menu_code: defaultLandingCodes[0] || '',
        })
        const cfg = await platformProductDetail(productSlug)
        if (!cfg) return
        setRoleMenuMap(cfg.role_menus || [])
        refresh()
      } catch (err) {
        toast(err.message || 'Unable to save access matrix', true)
      }
    } else {
      Store.toggleMapping(role.id, menu.id)
      refresh()
    }
  }

  return (
    <>
      <PageHead
        eyebrow={p.name + ' · access matrix'}
        title="Role × menu"
        sub="Grant menus to roles. A role’s navigation is the union of everything it is granted — toggle a cell to add or remove access."
      />

      <div className="adm-card" style={{ overflow: 'auto' }}>
        <table className="mx-table">
          <thead>
            <tr>
              <th className="mx-corner">Menu \ Role</th>
              {roles.map((r) => (
                <th className="mx-rolehd" key={r.id}>
                  <span>{r.label}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ordered.map((m) => (
              <tr key={m.id}>
                <td className="mx-menuhd">
                  {m.parentId && <span style={{ color: 'var(--text-3)' }}>↳ </span>}
                  {m.name}{' '}
                  <code style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--text-3)' }}>
                    {m.url}
                  </code>
                </td>
                {roles.map((r) => {
                  const on = isMapped(r, m)
                  return (
                    <td className="mx-cell" key={r.id}>
                      <button
                        className={'mx-tog' + (on ? ' on' : '')}
                        onClick={() => toggle(r, m)}
                      >
                        {on && <Icon name="check" size={14} />}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="adm-note" style={{ marginTop: 14 }}>
        {roles.length} roles · {menus.length} menus · {remoteConnected ? roleMenuMap.length : Store.all().mappings.length} grants in {p.name}. Parent menus are
        pulled in automatically when a child is granted (see Nav preview).
      </div>

      {loading && <div className="adm-note" style={{ marginTop: 12 }}>Loading live matrix...</div>}
    </>
  )
}
