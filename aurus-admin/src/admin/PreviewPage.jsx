/* PreviewPage.jsx — React port of reference/00.aadmin/preview.html.
   Shows the navigation a given role would see once provisioned, built from the
   Role × menu grants (parents auto-included to host granted children). */
import { useState } from 'react'
import Icon from './Icon.jsx'
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'
import { Store, productObj } from './adminStore.js'

function NavNodes({ list, depth }) {
  return list.map((n) => (
    <div key={n.menu.id}>
      <div className="pv-item" style={{ paddingLeft: 14 + depth * 16 }}>
        <Icon name={n.menu.icon || 'circle'} size={15} />
        <span>{n.menu.name}</span>
      </div>
      {n.children && n.children.length > 0 && <NavNodes list={n.children} depth={depth + 1} />}
    </div>
  ))
}

export default function PreviewPage() {
  const p = productObj()
  const roles = Store.roles(p.id)
  const [roleId, setRoleId] = useState(roles[0] ? roles[0].id : null)

  const activeRoleId =
    roleId && roles.some((r) => r.id === roleId) ? roleId : roles[0] && roles[0].id
  const tree = activeRoleId ? Store.navForRole(activeRoleId) : []
  const role = Store.role(activeRoleId)
  const reachable = activeRoleId ? Store.menusForRole(activeRoleId) : []

  return (
    <>
      <PageHead
        eyebrow={p.name + ' · constructed navigation'}
        title="Nav preview"
        sub="Exactly what a user with this role sees once provisioned — built from the Role × menu grants. Parent items appear automatically to host granted children."
      />

      <div className="adm-pickbar">
        <div className="adm-field">
          <label className="adm-label">Role</label>
          <select
            className="adm-input"
            value={activeRoleId || ''}
            onChange={(e) => setRoleId(e.target.value)}
          >
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="adm-grid2">
        <div className="pv-frame">
          <div className="pv-rail" style={{ '--pc': p.color }}>
            <div className="pv-rail-hd">
              <span className="pv-logo">{p.name}</span>
            </div>
            {tree.length > 0 ? (
              <NavNodes list={tree} depth={0} />
            ) : (
              <div style={{ padding: 18, color: 'rgba(255,255,255,.5)', fontSize: 12 }}>
                No menus granted to this role yet.
              </div>
            )}
          </div>
          <div className="pv-stage">
            <div className="pv-stage-top" />
            <div className="pv-stage-body">
              <Icon name={role ? 'eye' : 'circle'} size={30} />
              <p>{role ? role.label + ' workspace' : ''}</p>
            </div>
          </div>
        </div>

        <Card title="What this role can reach">
          <div style={{ padding: '6px 0' }}>
            {reachable.length > 0 ? (
              reachable.map((m) => (
                <div className="adm-act" key={m.id}>
                  <span className="ai">
                    <Icon name={m.icon || 'circle'} size={13} />
                  </span>
                  <span className="ax">{m.name}</span>
                  <span className="at">
                    <code style={{ fontFamily: 'var(--mono)', fontSize: 10 }}>{m.url}</code>
                  </span>
                </div>
              ))
            ) : (
              <div style={{ padding: '14px 16px' }} className="adm-muted">
                No grants. Add some on the Role × menu matrix.
              </div>
            )}
          </div>
        </Card>
      </div>
    </>
  )
}
