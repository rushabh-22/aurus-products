/* HomePage.jsx — React port of reference/00.aadmin/index.html (Command center).
   KPI row + provisioning queue + trials-expiring + recent activity. */
import Icon from './Icon.jsx'
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'
import { Kpi, GateChips, Lifecycle, ProductChip } from './widgets.jsx'
import { Store } from './adminStore.js'
import { navigate } from './router.js'

const STATUS_ORDER = {
  registered: 0,
  under_review: 1,
  awaiting_card: 2,
  provisioned_trial: 3,
  suspended: 4,
  active: 5,
  expired: 6,
}
const ACT_ICON = {
  register: 'building',
  verify: 'shield',
  ack: 'clipboard-check',
  card: 'credit-card',
  provision: 'package',
  convert: 'check',
  suspend: 'alert',
  disable: 'x',
}

export default function HomePage() {
  const d = Store.dashboard()
  const clients = Store.clients()
  const queue = clients.slice().sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status])
  const trials = clients.filter((c) => c.trial.active && c.trial.hoursLeft <= 48)

  const acts = []
  clients.forEach((c) => (c.activity || []).slice(0, 2).forEach((a) => acts.push({ c, a })))

  return (
    <>
      <PageHead
        eyebrow="Platform operations"
        title="Command center"
        sub="Every client gate in one place — who just registered, who is waiting on review or payment, and which trials are about to lapse."
      />

      <div className="dk-kpi-row">
        <Kpi label="Pending review" value={d.pendingReview} sub="registered · in review" tone={d.pendingReview ? 'red' : ''} />
        <Kpi label="Awaiting card" value={d.awaitingCard} sub="verified, needs payment" tone={d.awaitingCard ? 'amber' : ''} />
        <Kpi label="In trial" value={d.inTrial} sub="7-day evaluations" />
        <Kpi label="Active clients" value={d.active} sub="paid & provisioned" tone="green" />
        <Kpi label="Expiring ≤48h" value={d.expiringSoon} sub="trials lapsing" tone={d.expiringSoon ? 'red' : ''} />
      </div>

      <Card
        title="Provisioning queue"
        style={{ marginBottom: 16 }}
        meta={
          <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
            Gates: due diligence · acks · card · products
          </span>
        }
      >
        {queue.map((c) => (
          <div className="adm-clientrow" key={c.id}>
            <div className="adm-corg">
              <div className="nm">{c.orgName}</div>
              <div className="mt">
                {c.contact.name} · registered {c.createdAt}
              </div>
            </div>
            <ProductChip productId={c.productRequested} />
            <GateChips clientId={c.id} compact />
            <Lifecycle status={c.status} />
            <a className="adm-go2" onClick={() => navigate('client', c.id)}>
              {c.status === 'active' || c.status === 'provisioned_trial' ? 'Manage' : 'Review'}{' '}
              <Icon name="arrow-right" size={13} />
            </a>
          </div>
        ))}
      </Card>

      {trials.length > 0 && (
        <Card title="Trials expiring soon" style={{ marginBottom: 16 }}>
          {trials.map((c) => (
            <div
              className="adm-clientrow"
              key={c.id}
              style={{ gridTemplateColumns: '1.6fr auto auto' }}
            >
              <div className="adm-corg">
                <div className="nm">{c.orgName}</div>
                <div className="mt">
                  <ProductChip productId={c.productRequested} />
                </div>
              </div>
              <span className="adm-life L-crit">{c.trial.hoursLeft}h left</span>
              <a className="adm-go2" onClick={() => navigate('client', c.id)}>
                Convert <Icon name="arrow-right" size={13} />
              </a>
            </div>
          ))}
        </Card>
      )}

      <Card title="Recent activity">
        {acts.slice(0, 7).map((x, i) => (
          <div className="adm-act" key={i}>
            <span className="ai">
              <Icon name={ACT_ICON[x.a.kind] || 'history'} size={13} />
            </span>
            <span className="ax">
              <b style={{ color: 'var(--navy)' }}>{x.c.orgName}</b> — {x.a.text}
            </span>
            <span className="at">{x.a.at}</span>
          </div>
        ))}
      </Card>
    </>
  )
}
