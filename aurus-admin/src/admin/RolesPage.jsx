/* RolesPage.jsx — React port of reference/00.aadmin/roles.html.
   Product role catalog + read-only platform roles, with new/edit/delete and a
   "Map menus" shortcut to the Role × menu matrix. */
import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import Modal from './Modal.jsx'
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'
import { Store, productObj } from './adminStore.js'
import { useAdminUI } from './AdminUI.jsx'
import { navigate } from './router.js'
import {
  createPlatformRole,
  deletePlatformRole,
  platformProductDetail,
  updatePlatformRole,
} from './adminApi.js'

export default function RolesPage() {
  const [, setTick] = useState(0)
  const refresh = () => setTick((t) => t + 1)
  const [editing, setEditing] = useState(null)
  const [remoteConnected, setRemoteConnected] = useState(false)
  const [loading, setLoading] = useState(false)
  const { toast, confirm } = useAdminUI()

  const p = productObj()
  const [roles, setRoles] = useState(() =>
    Store.roles(p.id).map((r) => ({ ...r, label: r.label || r.name, key: r.key || r.code })),
  )
  const [platformRoles, setPlatformRoles] = useState(() => Store.platformRoles())
  const [roleMenuCounts, setRoleMenuCounts] = useState({})
  const productSlug = p.slug || p.id

  useEffect(() => {
    let mounted = true

    async function load() {
      if (!productSlug) return
      setLoading(true)
      try {
        const cfg = await platformProductDetail(productSlug)
        if (!mounted) return

        const counts = {}
        ;(cfg.role_menus || []).forEach((mapping) => {
          counts[mapping.role_code] = (counts[mapping.role_code] || 0) + 1
        })

        setRemoteConnected(true)
        setRoles(
          (cfg.roles || []).map((r) => ({
            id: r.id,
            label: r.name,
            key: r.code,
            description: '',
            productId: p.id,
            _backendCode: r.code,
          })),
        )
        setRoleMenuCounts(counts)
        setPlatformRoles(Store.platformRoles())
      } catch {
        if (!mounted) return
        setRemoteConnected(false)
        setRoles(
          Store.roles(p.id).map((r) => ({
            ...r,
            label: r.label || r.name,
            key: r.key || r.code,
          })),
        )
        setRoleMenuCounts({})
        setPlatformRoles(Store.platformRoles())
      } finally {
        if (mounted) setLoading(false)
      }
    }

    load()
    return () => {
      mounted = false
    }
  }, [productSlug, p.id])

  useEffect(() => {
    if (remoteConnected) return
    setRoles(
      Store.roles(p.id).map((r) => ({ ...r, label: r.label || r.name, key: r.key || r.code })),
    )
    setRoleMenuCounts({})
    setPlatformRoles(Store.platformRoles())
  }, [p.id, remoteConnected])

  function openEdit(rid) {
    const r = rid
      ? roles.find((x) => x.id === rid)
      : { label: '', key: '', productId: p.id, description: '' }
    setEditing({ ...r })
  }

  async function reloadRemote() {
    const cfg = await platformProductDetail(productSlug)
    const counts = {}
    ;(cfg.role_menus || []).forEach((mapping) => {
      counts[mapping.role_code] = (counts[mapping.role_code] || 0) + 1
    })
    setRoles(
      (cfg.roles || []).map((r) => ({
        id: r.id,
        label: r.name,
        key: r.code,
        description: '',
        productId: p.id,
        _backendCode: r.code,
      })),
    )
    setRoleMenuCounts(counts)
    return cfg
  }

  async function save(form) {
    const label = form.label
    const code = (form.key || label.toLowerCase().replace(/[^a-z0-9]+/g, '_')).toLowerCase()
    const payload = {
      name: label,
      code,
    }
    if (!editing?.id) payload.menu_codes = editing?.menu_codes || []

    try {
      if (remoteConnected) {
        if (!editing.id) {
          const created = await createPlatformRole(productSlug, payload)
          await reloadRemote()
          toast(`Role "${created.name}" created`)
        } else {
          await updatePlatformRole(productSlug, editing._backendCode || editing.key, payload)
          await reloadRemote()
          toast('Role saved')
        }
      } else {
        const obj = {
          ...editing,
          ...form,
          key: code,
        }
        Store.saveRole(obj)
        refresh()
        toast('Role saved')
      }

      setEditing(null)
    } catch (err) {
      toast(err.message || 'Unable to save role', true)
    }
  }

  function del(r) {
    confirm(
      {
        title: 'Delete role',
        message: `Delete "${r.label}"? Menu mappings for this role are removed.`,
        confirmLabel: 'Delete',
        danger: true,
      },
      async () => {
        try {
          if (remoteConnected) {
            await deletePlatformRole(productSlug, r.key)
            await reloadRemote()
          } else {
            Store.deleteRole(r.id)
            setRoles((prev) => prev.filter((x) => x.id !== r.id))
          }
          refresh()
          toast('Deleted', true)
        } catch (err) {
          toast(err.message || 'Unable to delete role', true)
        }
      },
    )
  }

  return (
    <>
      <PageHead
        eyebrow={p.name + ' · role bundles'}
        title="Roles"
        sub="Product roles bundle menus into a persona. Aurus-admin defines the catalog; the Client Admin assigns individuals to these roles in their own console."
        actions={
          <button className="dk-btn primary" onClick={() => openEdit(null)}>
            <Icon name="plus" size={14} /> New role
          </button>
        }
      />

      <Card title={p.name + ' roles'} style={{ marginBottom: 16 }}>
        {roles.map((r) => {
          const mc = remoteConnected ? roleMenuCounts[r.key] || 0 : Store.menusForRole(r.id).length
          return (
            <div className="adm-vrow" key={r.id}>
              <span
                className="adm-vstate pending"
                style={{ border: 'none', background: p.color + '14', color: p.color }}
              >
                <Icon name="shield" size={14} />
              </span>
              <div className="adm-vmid">
                <div className="nm">
                  {r.label} <span className="adm-muted">{r.key}</span>
                </div>
                <div className="nt">
                  {r.description} · {mc} menu{mc === 1 ? '' : 's'}
                </div>
              </div>
              <div className="adm-vact">
                <button className="dk-btn" onClick={() => navigate('mapping')}>
                  Map menus
                </button>
                <button className="adm-iconbtn" onClick={() => openEdit(r.id)}>
                  <Icon name="pencil" size={14} />
                </button>
                <button className="adm-iconbtn danger" onClick={() => del(r)}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </div>
          )
        })}
      </Card>

      <Card title="Platform roles (assignment lives in the tenant console)">
        {platformRoles.map((r) => (
          <div className="adm-vrow" key={r.id}>
            <span
              className="adm-vstate pending"
              style={{ border: 'none', background: 'var(--navy)', color: '#fff' }}
            >
              <Icon name="shield" size={14} />
            </span>
            <div className="adm-vmid">
              <div className="nm">
                {r.label} <span className="adm-muted">platform</span>
              </div>
              <div className="nt">{r.description}</div>
            </div>
          </div>
        ))}
      </Card>

      {editing && (
        <RoleModal role={editing} onCancel={() => setEditing(null)} onSave={save} />
      )}

      {loading && <div className="adm-note" style={{ marginTop: 12 }}>Loading live catalog...</div>}
    </>
  )
}

function RoleModal({ role, onCancel, onSave }) {
  const [label, setLabel] = useState(role.label || '')
  const [key, setKey] = useState(role.key || '')
  const [description, setDescription] = useState(role.description || '')

  return (
    <Modal
      title={role.id ? 'Edit role' : 'New role'}
      onClose={onCancel}
      footer={
        <>
          <button className="dk-btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            className="dk-btn primary"
            onClick={() => onSave({ label, key, description })}
          >
            Save
          </button>
        </>
      }
    >
      <div className="adm-field">
        <label className="adm-label">Label</label>
        <input className="adm-input" value={label} onChange={(e) => setLabel(e.target.value)} />
      </div>
      <div className="adm-field">
        <label className="adm-label">Key</label>
        <input
          className="adm-input"
          value={key}
          placeholder="snake_case"
          onChange={(e) => setKey(e.target.value)}
        />
      </div>
      <div className="adm-field">
        <label className="adm-label">Description</label>
        <textarea
          className="adm-input"
          rows="3"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
    </Modal>
  )
}
