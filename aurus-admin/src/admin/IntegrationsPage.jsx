/* IntegrationsPage.jsx — React port of reference/00.aadmin/integrations.html.
   Static list of connectors available across the Aurus suite. */
import Icon from './Icon.jsx'
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'

const CONNS = [
  { name: 'SAP S/4HANA', kind: 'ERP', status: 'connected', note: 'Vendor master & invoice posting' },
  { name: 'Oracle NetSuite', kind: 'ERP', status: 'connected', note: 'GL and AP sync' },
  { name: 'EDI 810 / 850', kind: 'EDI', status: 'connected', note: 'Invoice & PO interchange' },
  { name: 'Encompass', kind: 'LOS', status: 'available', note: 'Concord loan origination sync' },
  { name: 'Veeva Vault', kind: 'QMS', status: 'available', note: 'Provenza document & QMS bridge' },
  { name: 'Okta', kind: 'SSO', status: 'connected', note: 'SAML SSO & SCIM provisioning' },
  { name: 'Snowflake', kind: 'DWH', status: 'connected', note: 'Cortus data source' },
  { name: 'DocuSign', kind: 'eSign', status: 'available', note: 'Agreement execution' },
]

export default function IntegrationsPage() {
  return (
    <>
      <PageHead
        eyebrow="Platform"
        title="Integrations"
        sub="Connectors available across the Aurus suite. Connection state is managed per client during onboarding."
      />

      <Card title="Connectors">
        {CONNS.map((c) => (
          <div className="adm-vrow" key={c.name}>
            <span className={'adm-vstate ' + (c.status === 'connected' ? 'verified' : 'pending')}>
              <Icon name="plug" size={14} />
            </span>
            <div className="adm-vmid">
              <div className="nm">
                {c.name} <span className="adm-muted">{c.kind}</span>
              </div>
              <div className="nt">{c.note}</div>
            </div>
            <span className={'adm-life L-' + (c.status === 'connected' ? 'ok' : 'neutral')}>
              {c.status}
            </span>
          </div>
        ))}
      </Card>
    </>
  )
}
