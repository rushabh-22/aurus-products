/* QueuePage.jsx — React port of reference/00.aadmin/queue.html.
   Lifecycle worklist with filter tabs (needs action / in trial / active / all). */
import { useState } from 'react'
import Icon from './Icon.jsx'
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'
import { GateChips, Lifecycle, ProductChip, Empty } from './widgets.jsx'
import { Store } from './adminStore.js'
import { navigate } from './router.js'

const ORDER = {
  registered: 0,
  under_review: 1,
  awaiting_card: 2,
  provisioned_trial: 3,
  suspended: 4,
  active: 5,
  expired: 6,
}
const TABS = [
  ['pipeline', 'Needs action'],
  ['trial', 'In trial'],
  ['active', 'Active'],
  ['all', 'All'],
]

export default function QueuePage() {
  const [filter, setFilter] = useState('pipeline')

  function match(c) {
    if (filter === 'all') return true
    if (filter === 'pipeline')
      return ['registered', 'under_review', 'awaiting_card'].indexOf(c.status) >= 0
    if (filter === 'trial') return c.status === 'provisioned_trial'
    return c.status === filter
  }

  const rows = Store.clients()
    .slice()
    .filter(match)
    .sort((a, b) => ORDER[a.status] - ORDER[b.status])

  return (
    <>
      <PageHead
        eyebrow="Client lifecycle"
        title="Provisioning queue"
        sub="New registrations waiting to clear the gateway. Open a client to run due diligence, take payment, and turn on products."
      />

      <div className="adm-tabs">
        {TABS.map(([id, label]) => (
          <button
            className={'adm-tab' + (filter === id ? ' active' : '')}
            key={id}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {rows.length > 0 ? (
        <Card
          title="Clients"
          meta={
            <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
              {rows.length} client{rows.length === 1 ? '' : 's'}
            </span>
          }
        >
          {rows.map((c) => (
            <div className="adm-clientrow" key={c.id}>
              <div className="adm-corg">
                <div className="nm">{c.orgName}</div>
                <div className="mt">
                  {c.contact.name} · {c.contact.email} · {c.createdAt}
                </div>
              </div>
              <ProductChip productId={c.productRequested} />
              <GateChips clientId={c.id} compact />
              <Lifecycle status={c.status} />
              <a className="adm-go2" onClick={() => navigate('client', c.id)}>
                Open <Icon name="arrow-right" size={13} />
              </a>
            </div>
          ))}
        </Card>
      ) : (
        <Empty icon="inbox" title="Nothing here" desc="No clients match this filter right now." />
      )}
    </>
  )
}
