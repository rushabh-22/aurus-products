/* BillingPage.jsx — React port of reference/00.aadmin/billing.html.
   Cards on file, payment status and effective monthly price (post-override). */
import Icon from './Icon.jsx'
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'
import { Kpi, ProductChip } from './widgets.jsx'
import { Store, money } from './adminStore.js'
import { navigate } from './router.js'

export default function BillingPage() {
  const clients = Store.clients()

  const rows = clients.map((c) => {
    const e = c.entitlements.find((x) => x.enabled && x.packageId)
    let price = null
    if (e) {
      const ep = Store.effectivePrice(e.productId, e.packageId, e.override)
      const pkg = Store.package(e.packageId)
      if (pkg && pkg.tier === 'trial') price = { trial: true }
      else
        price = {
          final: ep.final,
          base: ep.base,
          discounted: e.override && e.override.type !== 'none',
        }
    }
    return { c, price }
  })

  const mrr = rows.reduce((sum, r) => sum + (r.price && !r.price.trial ? r.price.final : 0), 0)
  const onTrial = clients.filter((c) => c.trial.active).length
  const missingCard = clients.filter((c) => !c.billing.cardOnFile).length

  return (
    <>
      <PageHead
        eyebrow="Client lifecycle"
        title="Billing & payments"
        sub="Cards on file, payment status and effective monthly price after any per-client overrides."
      />

      <div className="dk-kpi-row">
        <Kpi label="Committed MRR" value={money(mrr)} sub="paid clients, post-discount" tone="green" />
        <Kpi label="On trial" value={onTrial} sub="not yet billing" />
        <Kpi label="Missing card" value={missingCard} sub="cannot provision" tone="amber" />
      </div>

      <Card title="Accounts">
        {rows.map(({ c, price }) => (
          <div
            className="adm-clientrow"
            key={c.id}
            style={{ gridTemplateColumns: '1.4fr auto auto auto auto auto' }}
          >
            <div className="adm-corg">
              <div className="nm">{c.orgName}</div>
              <div className="mt">{c.contact.email}</div>
            </div>
            <ProductChip productId={c.productRequested} />
            <span style={{ fontSize: 12.5 }}>
              {c.billing.cardOnFile ? (
                `${c.billing.brand} •••• ${c.billing.last4}`
              ) : (
                <span className="adm-muted">none</span>
              )}
            </span>
            <span
              className={
                'adm-life L-' +
                (c.billing.paymentStatus === 'current'
                  ? 'ok'
                  : c.billing.paymentStatus === 'trial'
                    ? 'trial'
                    : 'neutral')
              }
            >
              {c.billing.paymentStatus}
            </span>
            <span style={{ fontSize: 12.5, minWidth: 120, textAlign: 'right' }}>
              {!price ? (
                <span className="adm-muted">—</span>
              ) : price.trial ? (
                <span className="adm-muted">trial</span>
              ) : (
                <>
                  <b>{money(price.final)}</b>/mo
                  {price.discounted && (
                    <span className="adm-muted"> (was {money(price.base)})</span>
                  )}
                </>
              )}
            </span>
            <a className="adm-go2" onClick={() => navigate('client', c.id)}>
              Open <Icon name="arrow-right" size={13} />
            </a>
          </div>
        ))}
      </Card>
    </>
  )
}
