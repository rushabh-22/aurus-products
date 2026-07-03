/* AuditPage.jsx — React port of reference/00.aadmin/audit.html.
   Filterable feed of every gateway action across all clients. */
import { useState } from 'react'
import Icon from './Icon.jsx'
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'
import { Store } from './adminStore.js'

const ACT_ICON = {
  register: 'building',
  verify: 'shield',
  ack: 'clipboard-check',
  card: 'credit-card',
  provision: 'package',
  convert: 'check',
  suspend: 'alert',
  disable: 'x',
  reinstate: 'check',
}
const KINDS = ['all', 'register', 'verify', 'ack', 'card', 'provision', 'convert', 'suspend', 'disable']

export default function AuditPage() {
  const [kind, setKind] = useState('all')

  const events = []
  Store.clients().forEach((c) => (c.activity || []).forEach((a) => events.push({ c, a })))
  const filtered = events.filter((e) => kind === 'all' || e.a.kind === kind)

  return (
    <>
      <PageHead
        eyebrow="Platform"
        title="Audit log"
        sub="Immutable record of every gateway action across all clients — registrations, verifications, acknowledgements, payments and provisioning."
      />

      <div className="adm-tabs" style={{ flexWrap: 'wrap' }}>
        {KINDS.map((k) => (
          <button
            className={'adm-tab' + (kind === k ? ' active' : '')}
            key={k}
            onClick={() => setKind(k)}
          >
            {k}
          </button>
        ))}
      </div>

      <Card title="Events">
        {filtered.length > 0 ? (
          filtered.map((e, i) => (
            <div className="adm-act" key={i}>
              <span className="ai">
                <Icon name={ACT_ICON[e.a.kind] || 'history'} size={13} />
              </span>
              <span className="ax">
                <b style={{ color: 'var(--navy)' }}>{e.c.orgName}</b> — {e.a.text}
              </span>
              <span className="at">{e.a.at}</span>
            </div>
          ))
        ) : (
          <div style={{ padding: 16 }} className="adm-muted">
            No events of this type.
          </div>
        )}
      </Card>
    </>
  )
}
