/* widgets.jsx — small shared presentational pieces ported from admin-shell.js
   (Shell.kpi / gateChips / lifecycle / pchip / empty). */
import Icon from './Icon.jsx'
import { Store } from './adminStore.js'

export function Kpi({ label, value, sub, tone }) {
  return (
    <div className="dk-kpi">
      <div className="dk-kpi-lbl">{label}</div>
      <div className={'dk-kpi-val' + (tone ? ' ' + tone : '')}>{value}</div>
      {sub && <div className="dk-kpi-sub">{sub}</div>}
    </div>
  )
}

const GATE_DEFS = [
  ['verified', 'shield', 'Due diligence'],
  ['ack', 'clipboard-check', 'Acknowledgements'],
  ['card', 'credit-card', 'Card on file'],
  ['products', 'apps', 'Products enabled'],
]

export function GateChips({ clientId, compact }) {
  const g = Store.gates(clientId)
  return (
    <div className="adm-gaterow">
      {GATE_DEFS.map((d) => {
        const ok = g[d[0]]
        return (
          <span
            className={'adm-gate ' + (ok ? 'ok' : 'no')}
            key={d[0]}
            title={d[2] + (ok ? ' — cleared' : ' — pending')}
          >
            <Icon name={ok ? 'check' : d[1]} size={13} />
            {!compact && <span>{d[2]}</span>}
          </span>
        )
      })}
    </div>
  )
}

const LIFECYCLE = {
  registered: ['Registered', 'neutral'],
  under_review: ['Under review', 'warn'],
  awaiting_card: ['Awaiting card', 'info'],
  provisioned_trial: ['Trial', 'trial'],
  active: ['Active', 'ok'],
  suspended: ['Suspended', 'warn'],
  expired: ['Expired', 'crit'],
}

export function Lifecycle({ status }) {
  const x = LIFECYCLE[status] || [status, 'neutral']
  return <span className={'adm-life L-' + x[1]}>{x[0]}</span>
}

export function ProductChip({ productId }) {
  const p = Store.product(productId)
  if (!p) return null
  return (
    <span className="adm-pchip">
      <span className="adm-pdot" style={{ background: p.color }} />
      {p.name}
    </span>
  )
}

export function Empty({ icon, title, desc, action }) {
  return (
    <div className="adm-card">
      <div className="adm-empty">
        <div className="ei">
          <Icon name={icon} size={24} />
        </div>
        <h3>{title}</h3>
        <p>{desc}</p>
        {action}
      </div>
    </div>
  )
}
