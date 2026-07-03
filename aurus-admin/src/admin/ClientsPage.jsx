/* ClientsPage.jsx — React port of reference/00.aadmin/clients.html.
   Searchable, status-filterable directory of all registered clients. */
import { useEffect, useMemo, useState } from 'react'
import Icon from './Icon.jsx'
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'
import { Empty } from './widgets.jsx'
import { navigate } from './router.js'
import { listCompanies } from './adminApi.js'
import { getProduct } from './adminStore.js'
import { formatAdminDateTime } from './dateUtils.js'

const LIVE_STATUSES = ['all', 'pending_review', 'verification_pending', 'approved', 'rejected', 'suspended']
const DEMO_STATUSES = [
  'all',
  'under_review',
  'awaiting_card',
  'provisioned_trial',
  'active',
  'suspended',
  'expired',
]
const LABELS = {
  all: 'All',
  pending_review: 'Pending review',
  verification_pending: 'Verification pending',
  approved: 'Approved',
  rejected: 'Rejected',
  under_review: 'Under review',
  awaiting_card: 'Awaiting card',
  provisioned_trial: 'Trial',
  active: 'Active',
  suspended: 'Suspended',
  expired: 'Expired',
}

const normalizeProductSlug = (value) => {
  const slug = String(value || '').trim().toLowerCase()
  return slug === 'concord' ? 'loan' : slug
}

function isVerificationPendingCompany(company) {
  if (!company) return false
  if (company.status === 'pending_review' || company.status === 'rejected' || company.status === 'suspended') {
    return false
  }
  if (company.billing_status === 'pending_verification') {
    return true
  }
  if (
    company.onboarding_type === 'individual' &&
    company.individual_verification_status &&
    company.individual_verification_status !== 'approved'
  ) {
    return true
  }
  if (company.status === 'approved') {
    return (
      (company.due_diligence_status && company.due_diligence_status !== 'approved') ||
      !company.agreement_accepted ||
      !company.training_acknowledged ||
      !company.purpose_acknowledged
    )
  }
  return false
}

function getUiStatus(company) {
  if (company?.status === 'pending_review') return 'pending_review'
  if (company?.status === 'rejected' || company?.status === 'suspended') return company.status
  if (isVerificationPendingCompany(company)) return 'verification_pending'
  return company?.status || 'pending_review'
}

function normalizeCompaniesPayload(payload) {
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload?.results)) return payload.results
  if (Array.isArray(payload?.data)) return payload.data
  return []
}

function parseDate(value) {
  const ms = Date.parse(value || '')
  return Number.isFinite(ms) ? ms : 0
}

function sortNewestFirst(items) {
  return [...items].sort((a, b) => parseDate(b.created_at) - parseDate(a.created_at))
}

export default function ClientsPage() {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [companies, setCompanies] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let mounted = true
    const fetchCompanies = async () => {
      setLoading(true)
      try {
        const shouldUseServerFilter = !['all', 'verification_pending'].includes(status)
        const payload = await listCompanies(
          shouldUseServerFilter ? { status } : undefined,
        )
        if (!mounted) return
        const next = sortNewestFirst(
          normalizeCompaniesPayload(payload).map((company) => ({ ...company, uiStatus: getUiStatus(company) })),
        )
        setCompanies(next)
        setLoadError('')
      } catch (error) {
        if (!mounted) return
        setCompanies([])
        setLoadError(error?.message || 'Unable to load live clients')
      } finally {
        if (mounted) setLoading(false)
      }
    }

    fetchCompanies()

    const timer = setInterval(() => {
      fetchCompanies()
    }, 8000)

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchCompanies()
      }
    }

    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      mounted = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [status])

  const statusOptions = LIVE_STATUSES
  const all = useMemo(() => sortNewestFirst(companies), [companies])
  const rows = useMemo(() => {
    const query = q.trim().toLowerCase()
    return all.filter((c) => {
      const statusMatch = status === 'all' || c.uiStatus === status
      const text = [c.display_name, c.legal_name, c.owner_name, c.owner_email, c.workspace?.name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return statusMatch && (!query || text.indexOf(query) >= 0)
    })
  }, [all, q, status])

  return (
    <>
      <PageHead
        eyebrow="Client lifecycle"
        title="Clients"
        sub="Every client account registered for active products."
      />

      <div className="adm-pickbar">
        <div className="adm-field">
          <label className="adm-label">Search</label>
          <input
            className="adm-input"
            placeholder="Organization, contact, email…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="adm-field">
          <label className="adm-label">Status</label>
          <select className="adm-input" value={status} onChange={(e) => setStatus(e.target.value)}>
            {statusOptions.map((s) => (
              <option key={s} value={s}>
                {LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {rows.length > 0 ? (
        <Card title="Directory" meta={<span className="adm-muted">{rows.length} of {all.length}</span>}>
          {rows.map((c) => (
                <div className="adm-clientrow" key={c.id}>
                  <div className="adm-corg">
                    <div className="nm">{c.display_name || c.workspace?.name}</div>
                    <div className="mt">
                      {c.owner_name || 'Owner'} · {c.owner_email || 'No owner email'}
                    </div>
                  </div>
                  <LiveProductChip company={c} />
                  <LiveGateChips company={c} />
                  <LiveLifecycle status={c.uiStatus || c.status} />
                  <LiveClientDates company={c} />
                  <a className="adm-go2" onClick={() => navigate('client', c.workspace?.id)}>
                    Open <Icon name="arrow-right" size={13} />
                  </a>
                </div>
              ))}
        </Card>
      ) : (
        <Empty
          icon={loading ? 'reset' : 'building'}
          title={loading ? 'Loading clients' : loadError ? 'Live clients unavailable' : 'No live clients'}
          desc={loading ? 'Fetching company registrations from the backend.' : loadError || 'No company profiles exist for this product.'}
        />
      )}
    </>
  )
}

function LiveLifecycle({ status }) {
  const tone =
    status === 'approved'
      ? 'ok'
      : status === 'rejected'
        ? 'crit'
        : status === 'suspended'
          ? 'warn'
          : status === 'verification_pending'
            ? 'warn'
            : 'info'
  return <span className={'adm-life L-' + tone}>{LABELS[status] || status}</span>
}

function LiveClientDates({ company }) {
  return (
    <div className="adm-datecell" title={`Created ${formatAdminDateTime(company.created_at)}`}>
      <span>Created {formatAdminDateTime(company.created_at)}</span>
      <span>Updated {formatAdminDateTime(company.updated_at)}</span>
      {company.approved_at && <span>Approved {formatAdminDateTime(company.approved_at)}</span>}
    </div>
  )
}

function LiveProductChip({ company }) {
  const productNames = (company.enabled_products || []).map((p) => p.name || p.slug)
  const requestedProduct = company.requested_product_name || company.requested_product_slug
  return (
    <span className="adm-pchip">
      <span className="adm-pdot" style={{ background: '#1d9e75' }} />
      {productNames.length ? productNames.join(', ') : requestedProduct ? `Requested ${requestedProduct}` : 'Pending product'}
    </span>
  )
}

function LiveGateChips({ company }) {
  const activeProductSlug = normalizeProductSlug(getProduct())
  const productsOpen = (company.enabled_products || []).some((p) => normalizeProductSlug(p.slug) === activeProductSlug)
  const verificationOpen =
    company.onboarding_type === 'individual' && company.individual_verification_status
      ? company.individual_verification_status === 'approved'
      : company.due_diligence_status === 'approved'
  const gates = [
    ['Due diligence', verificationOpen],
    ['Agreements', company.agreement_accepted && company.training_acknowledged && company.purpose_acknowledged],
    ['Product access', productsOpen],
  ]
  return (
    <div className="adm-gaterow">
      {gates.map(([label, ok]) => (
        <span className={'adm-gate ' + (ok ? 'ok' : 'no')} key={label} title={label}>
          <Icon name={ok ? 'check' : 'shield'} size={13} />
        </span>
      ))}
    </div>
  )
}
