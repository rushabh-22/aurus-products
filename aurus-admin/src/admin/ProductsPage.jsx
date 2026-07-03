/* ProductsPage.jsx — React port of reference/00.aadmin/products.html.
   Product config spine: grid of product cards with per-product menu/role/
   package/active-client counts, plus a new/edit product modal. */
import { useState } from 'react'
import Icon from './Icon.jsx'
import Modal from './Modal.jsx'
import { Store, iconNames } from './adminStore.js'
import { useAdminUI } from './AdminUI.jsx'

const SUB =
  'The Aurus product spine. Menus, roles, mappings and packages are all scoped per product.'

export default function ProductsPage() {
  // `tick` forces a re-read of the Store after a save.
  const [, setTick] = useState(0)
  const refresh = () => setTick((t) => t + 1)

  const [editing, setEditing] = useState(null) // product object being edited, or null
  const { toast: showToast } = useAdminUI()

  const products = Store.products()

  function openEdit(pid) {
    const p = pid
      ? Store.product(pid)
      : { name: '', tagline: '', icon: 'box', color: '#2E6B5E' }
    setEditing({ ...p })
  }

  function saveProduct(form) {
    const obj = { ...editing, ...form }
    if (!obj.id) {
      obj.id =
        obj.name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12) ||
        'p' + Date.now()
    }
    Store.saveProduct(obj)
    setEditing(null)
    refresh()
    showToast('Product saved')
  }

  return (
    <>
      {/* page head */}
      <div className="dk-headline">
        <div className="dk-headline-left">
          <div className="dk-eyebrow">Product config</div>
          <h1 className="dk-title">Products</h1>
          <div className="dk-subtitle">{SUB}</div>
        </div>
        <div className="ph-actions">
          <button className="dk-btn primary" onClick={() => openEdit(null)}>
            <Icon name="plus" size={14} /> New product
          </button>
        </div>
      </div>

      {/* product grid */}
      <div className="adm-pkg-grid">
        {products.map((p) => {
          const cnt = {
            menus: Store.menus(p.id).length,
            roles: Store.roles(p.id).length,
            pkgs: Store.packages(p.id).length,
          }
          const clients = Store.clients().filter((c) =>
            c.entitlements.some((e) => e.productId === p.id && e.enabled),
          ).length
          return (
            <div className="adm-pkg" key={p.id}>
              <div
                className="adm-pkg-hd"
                style={{ display: 'flex', alignItems: 'center', gap: 10 }}
              >
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    display: 'grid',
                    placeItems: 'center',
                    background: p.color + '1a',
                    color: p.color,
                  }}
                >
                  <Icon name={p.icon} size={18} />
                </span>
                <div>
                  <div className="adm-pkg-name" style={{ fontSize: 17 }}>
                    {p.name}
                  </div>
                  <div className="adm-muted">{p.tagline}</div>
                </div>
              </div>
              <div className="adm-pkg-limits" style={{ padding: '14px 16px' }}>
                <div>
                  Menus<br />
                  <b>{cnt.menus}</b>
                </div>
                <div>
                  Roles<br />
                  <b>{cnt.roles}</b>
                </div>
                <div>
                  Packages<br />
                  <b>{cnt.pkgs}</b>
                </div>
                <div>
                  Active clients<br />
                  <b>{clients}</b>
                </div>
              </div>
              <div className="adm-pkg-feats">
                <button
                  className="dk-btn"
                  style={{ width: '100%' }}
                  onClick={() => openEdit(p.id)}
                >
                  Edit product
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {editing && (
        <ProductModal
          product={editing}
          onCancel={() => setEditing(null)}
          onSave={saveProduct}
        />
      )}
    </>
  )
}

function ProductModal({ product, onCancel, onSave }) {
  const [name, setName] = useState(product.name || '')
  const [tagline, setTagline] = useState(product.tagline || '')
  const [color, setColor] = useState(product.color || '#2E6B5E')
  const [icon, setIcon] = useState(product.icon || 'box')
  const names = iconNames()
  const isEdit = !!product.id

  return (
    <Modal
      title={isEdit ? 'Edit product' : 'New product'}
      onClose={onCancel}
      footer={
        <>
          <button className="dk-btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            className="dk-btn primary"
            onClick={() => onSave({ name, tagline, color, icon })}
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
        <label className="adm-label">Tagline</label>
        <input
          className="adm-input"
          value={tagline}
          onChange={(e) => setTagline(e.target.value)}
        />
      </div>
      <div className="adm-field row2">
        <div>
          <label className="adm-label">Color</label>
          <input
            className="adm-input"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            style={{ height: 38, padding: 4 }}
          />
        </div>
        <div>
          <label className="adm-label">Icon</label>
          <select
            className="adm-input"
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
          >
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
      </div>
    </Modal>
  )
}
