/* UsagePage.jsx — React port of reference/00.aadmin/usage.html.
   Consumption against package limits for provisioned clients. Usage figures are
   deterministically derived from the client id (demo data, no randomness). */
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'
import { Lifecycle, Empty } from './widgets.jsx'
import { Store } from './adminStore.js'

function hash(s) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h
}

function Bar({ label, used, limit }) {
  const pct = Math.min(100, Math.round((used / limit) * 100))
  const cls = pct >= 90 ? 'over' : pct >= 70 ? 'warn' : ''
  return (
    <div className="adm-usagerow">
      <div className="adm-usage-top">
        <span className="l">{label}</span>
        <span className="r">
          {used.toLocaleString()} / {limit.toLocaleString()} ({pct}%)
        </span>
      </div>
      <div className="adm-bar">
        <span className={cls} style={{ width: pct + '%' }} />
      </div>
    </div>
  )
}

export default function UsagePage() {
  const active = Store.clients().filter((c) =>
    c.entitlements.some((e) => e.enabled && e.packageId),
  )

  return (
    <>
      <PageHead
        eyebrow="Platform"
        title="Usage & credits"
        sub="Consumption against package limits for provisioned clients. Approaching-limit accounts are flagged for upsell or top-up."
      />

      {active.length === 0 ? (
        <Empty icon="gauge" title="No usage yet" desc="Provision a client to start tracking consumption." />
      ) : (
        active.map((c) => {
          const e = c.entitlements.find((x) => x.enabled && x.packageId)
          const k = Store.package(e.packageId)
          const seed = hash(c.id)
          const usedSeats = 1 + (seed % k.seats)
          const usedDocs = Math.round((0.35 + (seed % 60) / 100) * k.docCredits)
          const usedApi = Math.round((0.25 + (seed % 70) / 100) * k.apiCalls)
          return (
            <Card
              key={c.id}
              style={{ marginBottom: 16 }}
              title={`${c.orgName} · ${Store.product(e.productId).name} (${k.name})`}
              meta={
                c.trial.active ? (
                  <span className="adm-life L-trial">trial · {c.trial.hoursLeft}h</span>
                ) : (
                  <Lifecycle status={c.status} />
                )
              }
            >
              <Bar label="Seats" used={usedSeats} limit={k.seats} />
              <Bar label="Document credits" used={usedDocs} limit={k.docCredits} />
              <Bar label="API calls" used={usedApi} limit={k.apiCalls} />
            </Card>
          )
        })
      )}
    </>
  )
}
