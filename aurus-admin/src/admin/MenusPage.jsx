/* MenusPage.jsx — React port of reference/00.aadmin/menus.html.
   Lists a product's menus grouped by category (parents then children), with
   new/edit/delete via modal. */
import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import Modal from './Modal.jsx'
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'
import { Store, productObj, iconNames } from './adminStore.js'
import { useAdminUI } from './AdminUI.jsx'
import {
  createPlatformMenu,
  deletePlatformMenu,
  platformProductDetail,
  updatePlatformMenu,
} from './adminApi.js'

export default function MenusPage() {
  const [, setTick] = useState(0)
  const refresh = () => setTick((t) => t + 1)
  const [editing, setEditing] = useState(null)
  const [loading, setLoading] = useState(false)
  const [remoteConnected, setRemoteConnected] = useState(false)
  const [roleMenuCounts, setRoleMenuCounts] = useState({})
  const { toast, confirm } = useAdminUI()

  const p = productObj()
  const productSlug = p.slug || p.id
  const [menus, setMenus] = useState(() => Store.menus(p.id))

  useEffect(() => {
    let mounted = true

    async function load() {
      if (!productSlug) return
      setLoading(true)
      try {
        const cfg = await platformProductDetail(productSlug)
        if (!mounted) return

        const counts = {}
        ;(cfg.role_menus || []).forEach((m) => {
          counts[m.menu_code] = (counts[m.menu_code] || 0) + 1
        })
        setRoleMenuCounts(counts)
        setMenus(
          (cfg.menus || []).map((m) => ({
            id: m.id,
            code: m.code,
            _backendCode: m.code,
            name: m.name,
            productId: p.id,
            icon: m.icon || 'circle',
            category: m.category || 'Main',
            url: m.url,
            parentId: m.parent || null,
            order: m.order ?? 0,
          })),
        )
        setRemoteConnected(true)
      } catch {
        if (!mounted) return
        setRemoteConnected(false)
        setMenus(Store.menus(p.id))
        setRoleMenuCounts({})
      } finally {
        if (mounted) setLoading(false)
      }
    }

    load()
    return () => {
      mounted = false
    }
  }, [productSlug, p.id])

  async function reloadRemote() {
    const cfg = await platformProductDetail(productSlug)
    const counts = {}
    ;(cfg.role_menus || []).forEach((m) => {
      counts[m.menu_code] = (counts[m.menu_code] || 0) + 1
    })
    setRoleMenuCounts(counts)
    setMenus(
      (cfg.menus || []).map((m) => ({
        id: m.id,
        code: m.code,
        _backendCode: m.code,
        name: m.name,
        productId: p.id,
        icon: m.icon || 'circle',
        category: m.category || 'Main',
        url: m.url,
        parentId: m.parent || null,
        order: m.order ?? 0,
      })),
    )
    return cfg
  }

  function openEdit(mid) {
    const m = mid
      ? menus.find((x) => x.id === mid)
      : {
          name: '',
          productId: p.id,
          icon: 'circle',
          category: 'Main',
          url: '/',
          code: '',
          parentId: null,
          order: menus.length,
          is_active: true,
        }
    setEditing({ ...m })
  }

  async function save(form) {
    const payload = {
      name: form.name,
      category: form.category,
      url: form.url,
      icon: form.icon,
      order: Number(form.order || 0),
      parent_id: form.parentId || null,
      is_active: form.is_active ?? true,
    }
    const backendCode = (form.code || form.codeField || '').toLowerCase().replace(/[^a-z0-9_-]/g, '-')

    try {
      if (remoteConnected) {
        if (editing && editing._backendCode) {
          if (backendCode) payload.code = backendCode
          await updatePlatformMenu(productSlug, editing._backendCode, payload)
          await reloadRemote()
          toast('Menu saved')
        } else {
          if (backendCode) payload.code = backendCode
          await createPlatformMenu(productSlug, payload)
          await reloadRemote()
          toast('Menu created')
        }
      } else {
        Store.saveMenu({ ...editing, ...form, code: backendCode || form.code })
        refresh()
        toast('Menu saved')
      }

      setEditing(null)
    } catch (err) {
      toast(err.message || 'Unable to save menu', true)
    }
  }

  function del(m) {
    confirm(
      {
        title: 'Delete menu',
        message: `Delete "${m.name}"? It will be removed from all role mappings.`,
        confirmLabel: 'Delete',
        danger: true,
      },
      async () => {
        try {
          if (remoteConnected) {
            await deletePlatformMenu(productSlug, m._backendCode || m.code || m.id)
            await reloadRemote()
          } else {
            Store.deleteMenu(m.id)
            setMenus(Store.menus(p.id))
            refresh()
          }
          toast('Deleted', true)
        } catch (err) {
          toast(err.message || 'Unable to delete menu', true)
        }
      },
    )
  }

  const cats = {}
  menus.forEach((m) => {
    cats[m.category || 'Main'] = cats[m.category || 'Main'] || []
    cats[m.category || 'Main'].push(m)
  })

  return (
    <>
      <PageHead
        eyebrow={p.name + ' · navigation atoms'}
        title="Menus"
        sub={`Every screen ${p.name} can expose. Roles are granted menus on the Role × menu matrix; the nav builds itself from there.`}
        actions={
          <button className="dk-btn primary" onClick={() => openEdit(null)}>
            <Icon name="plus" size={14} /> New menu
          </button>
        }
      />

      <Card title={p.name + ' menus'}>
        {menus.length === 0 ? (
          <div className="adm-empty">
            <p>No menus yet.</p>
          </div>
        ) : (
          Object.keys(cats).map((cat) => {
            const inCategory = cats[cat]
            const tops = inCategory.filter((m) => !m.parentId)
            const rows = tops.flatMap((m) => [m, ...inCategory.filter((k) => k.parentId === m.id)])
            return (
              <div key={cat}>
                <div className="adm-seclabel" style={{ padding: '12px 16px 0' }}>
                  {cat}
                </div>
                {rows.map((m) => {
                  const roleCount = remoteConnected
                    ? roleMenuCounts[m.code] || 0
                    : Store.rolesForMenu(m.id).length
                  return (
                    <div
                      className="adm-vrow"
                      key={m.id}
                      style={
                        m.parentId
                          ? { paddingLeft: 34, background: '#fbfcfd' }
                          : undefined
                      }
                    >
                      <span
                        className="adm-vstate pending"
                        style={{ border: 'none', background: p.color + '14', color: p.color }}
                      >
                        <Icon name={m.icon || 'circle'} size={14} />
                      </span>
                      <div className="adm-vmid">
                        <div className="nm">
                          {m.parentId ? '↳ ' : ''}
                          {m.name}
                        </div>
                        <div className="nt">
                          <code style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>{m.url}</code>
                          {' · '}
                          {roleCount} role{roleCount === 1 ? '' : 's'}
                        </div>
                      </div>
                      <div className="adm-vact">
                        <button className="adm-iconbtn" title="Edit" onClick={() => openEdit(m.id)}>
                          <Icon name="pencil" size={14} />
                        </button>
                        <button
                          className="adm-iconbtn danger"
                          title="Delete"
                          onClick={() => del(m)}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          })
        )}
      </Card>

      {loading && <div className="adm-note" style={{ marginTop: 12 }}>Loading live catalog...</div>}

      {editing && (
        <MenuModal
          menu={editing}
          product={p}
          remoteConnected={remoteConnected}
          onCancel={() => setEditing(null)}
          onSave={save}
        />
      )}
    </>
  )
}

function MenuModal({ menu, product, remoteConnected, onCancel, onSave }) {
  const [name, setName] = useState(menu.name || '')
  const [code, setCode] = useState(menu.code || '')
  const [category, setCategory] = useState(menu.category || 'Main')
  const [url, setUrl] = useState(menu.url || '/')
  const [icon, setIcon] = useState(menu.icon || 'circle')
  const [parentId, setParentId] = useState(menu.parentId || '')
  const [order, setOrder] = useState(menu.order ?? 0)
  const [isActive, setIsActive] = useState(menu.is_active !== false)
  const names = iconNames()
  const parents = Store.menus(product.id).filter((x) => !x.parentId && x.id !== menu.id)

  return (
    <Modal
      title={menu.id ? 'Edit menu' : 'New menu'}
      onClose={onCancel}
      footer={
        <>
          <button className="dk-btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            className="dk-btn primary"
            onClick={() =>
              onSave({
                name,
                code,
                category,
                url,
                icon,
                parentId: parentId || null,
                order: Number(order || 0),
                is_active: isActive,
              })
            }
          >
            Save
          </button>
        </>
      }
    >
      <div className="adm-field">
        <label className="adm-label">Name</label>
        <input className="adm-input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="adm-field">
        <label className="adm-label">Code</label>
        <input
          className="adm-input"
          value={code}
          placeholder="menu_code"
          disabled={remoteConnected && !menu.id}
          onChange={(e) => setCode(e.target.value)}
        />
      </div>
      <div className="adm-field row2">
        <div>
          <label className="adm-label">Category</label>
          <input
            className="adm-input"
            value={category}
            list="catList"
            onChange={(e) => setCategory(e.target.value)}
          />
          <datalist id="catList">
            <option>Main</option>
            <option>Settings</option>
            <option>Integrations</option>
            <option>Application</option>
          </datalist>
        </div>
        <div>
          <label className="adm-label">URL</label>
          <input className="adm-input" value={url} onChange={(e) => setUrl(e.target.value)} />
        </div>
      </div>
      <div className="adm-field row2">
        <div>
          <label className="adm-label">Icon</label>
          <select className="adm-input" value={icon} onChange={(e) => setIcon(e.target.value)}>
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="adm-label">Parent</label>
          <select
            className="adm-input"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
          >
            <option value="">— none (top level) —</option>
            {parents.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="adm-field">
        <label className="adm-label">Order</label>
        <input
          className="adm-input"
          type="number"
          value={order}
          onChange={(e) => setOrder(e.target.value)}
        />
      </div>
      <div className="adm-field">
        <label className="adm-label">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />{' '}
          Active
        </label>
      </div>
    </Modal>
  )
}
