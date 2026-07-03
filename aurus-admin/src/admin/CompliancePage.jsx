/* CompliancePage.jsx — React port of reference/00.aadmin/compliance.html.
   Acknowledgement ledger: a matrix of each client × required document, showing
   the accepted version + timestamp. */
import Icon from './Icon.jsx'
import PageHead from './PageHead.jsx'
import { Kpi } from './widgets.jsx'
import { Store } from './adminStore.js'

const TYPES = [
  ['tos', 'Terms of Service'],
  ['privacy', 'Privacy Policy'],
  ['payment', 'Payment Agreement'],
  ['dpa', 'DPA'],
]
const REQUIRED = ['tos', 'privacy', 'payment']

export default function CompliancePage() {
  const clients = Store.clients()
  const fullyCovered = clients.filter((c) =>
    REQUIRED.every((t) => {
      const a = c.acknowledgements.find((x) => x.type === t)
      return a && a.accepted
    }),
  ).length

  return (
    <>
      <PageHead
        eyebrow="Platform"
        title="Compliance"
        sub="Acknowledgement ledger across all clients. Each acceptance is archived with its document version, the accepting signer and a timestamp."
      />

      <div className="dk-kpi-row">
        <Kpi
          label="Fully covered"
          value={`${fullyCovered} / ${clients.length}`}
          sub="all required acks accepted"
          tone="green"
        />
        <Kpi
          label="Outstanding"
          value={clients.length - fullyCovered}
          sub="missing a required ack"
          tone={clients.length - fullyCovered ? 'amber' : ''}
        />
      </div>

      <div className="adm-card" style={{ overflow: 'auto' }}>
        <table className="mx-table">
          <thead>
            <tr>
              <th className="mx-corner">Client</th>
              {TYPES.map((t) => (
                <th className="mx-rolehd" key={t[0]} style={{ textAlign: 'center' }}>
                  {t[1]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id}>
                <td className="mx-menuhd">{c.orgName}</td>
                {TYPES.map((t) => {
                  const a = c.acknowledgements.find((x) => x.type === t[0])
                  return a && a.accepted ? (
                    <td key={t[0]} style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 11.5, color: 'var(--navy)', fontWeight: 600 }}>
                        {a.version}
                      </div>
                      <div className="adm-muted" style={{ fontSize: 10 }}>
                        {a.at || ''}
                      </div>
                    </td>
                  ) : (
                    <td key={t[0]} style={{ textAlign: 'center', color: 'var(--text-3)' }}>
                      <Icon name="x" size={14} />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
