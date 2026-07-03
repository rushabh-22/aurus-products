/* PackagesPage.jsx - Django PricingPlan editor for common-services. */
import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import Modal from './Modal.jsx'
import PageHead from './PageHead.jsx'
import { Store, productObj, money } from './adminStore.js'
import { useAdminUI } from './AdminUI.jsx'
import {
  createPlatformPlan,
  deletePlatformPlan,
  listPlatformPlanVersions,
  listPlatformPlans,
  updatePlatformPlan,
} from './adminApi.js'

const PLAN_TYPES = ['basic', 'standard', 'premium', 'enterprise', 'custom']
const BILLING_CYCLES = ['monthly', 'quarterly', 'yearly', 'lifetime']

const PLAN_TYPE_LABELS = {
  basic: 'Basic',
  standard: 'Standard',
  premium: 'Premium',
  enterprise: 'Enterprise',
  custom: 'Custom',
}

const CYCLE_LABELS = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
  lifetime: 'Lifetime',
}

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function asNumber(value) {
  const next = Number(value)
  return Number.isFinite(next) ? next : 0
}

function formatJson(value) {
  try {
    return JSON.stringify(value || {}, null, 2)
  } catch {
    return '{}'
  }
}

function parseJsonObject(value, label) {
  const raw = String(value || '').trim()
  if (!raw) return {}
  const parsed = JSON.parse(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON object`)
  }
  return parsed
}

function featureLines(features) {
  if (!features) return ''
  if (typeof features === 'string') return features
  if (!Array.isArray(features)) return JSON.stringify(features, null, 2)
  return features
    .map((feature) => {
      if (typeof feature === 'string') return feature
      return feature.label || feature.value || feature.key || JSON.stringify(feature)
    })
    .filter(Boolean)
    .join('\n')
}

function parseFeatures(value) {
  const raw = String(value || '').trim()
  if (!raw) return []
  if (raw.startsWith('[') || raw.startsWith('{')) return JSON.parse(raw)
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

function featureSummary(features) {
  const lines = featureLines(features)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  return lines
}

function formatDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString()
}

function versionActor(version) {
  const actor = version?.created_by || {}
  return actor.name || actor.email || 'System'
}

function productConfigFor(plan, productSlug) {
  return (plan.products || []).find((product) => product.product_slug === productSlug) || null
}

function legacyPackageToPlan(pkg, productSlug) {
  return {
    id: pkg.id,
    productId: productSlug,
    slug: slugify(pkg.name),
    name: pkg.name,
    description: '',
    plan_type: pkg.tier === 'trial' ? 'basic' : pkg.tier === 'ent' ? 'enterprise' : 'standard',
    billing_cycle: 'monthly',
    base_price: asNumber(pkg.priceMonthly),
    setup_fee: 0,
    document_credits_per_month: asNumber(pkg.docCredits),
    max_users: asNumber(pkg.seats),
    max_storage_gb: asNumber(pkg.storageGB),
    api_calls_per_month: asNumber(pkg.apiCalls),
    plan_features: pkg.features || [],
    is_active: true,
    is_featured: pkg.tier === 'pro',
    product_enabled: true,
    product_user_limit: asNumber(pkg.seats),
    product_config: {
      tier: pkg.tier,
      trialDays: asNumber(pkg.trialDays),
      priceAnnual: asNumber(pkg.priceAnnual),
    },
    products: [],
  }
}

function backendPlanToView(plan, productSlug) {
  const productConfig = productConfigFor(plan, productSlug)
  return {
    id: plan.id,
    _backendId: plan.id,
    productId: productSlug,
    slug: plan.slug || '',
    name: plan.name || '',
    description: plan.description || '',
    plan_type: plan.plan_type || 'basic',
    billing_cycle: plan.billing_cycle || 'monthly',
    base_price: asNumber(plan.base_price),
    setup_fee: asNumber(plan.setup_fee),
    document_credits_per_month: asNumber(plan.document_credits_per_month),
    max_users: asNumber(plan.max_users),
    max_storage_gb: asNumber(plan.max_storage_gb),
    api_calls_per_month: asNumber(plan.api_calls_per_month),
    plan_features: plan.plan_features || [],
    is_active: Boolean(plan.is_active),
    is_featured: Boolean(plan.is_featured),
    product_enabled: productConfig ? productConfig.is_enabled !== false : true,
    product_user_limit: asNumber(productConfig?.user_limit ?? plan.max_users),
    product_config: productConfig?.config || {},
    products: plan.products || [],
    version: asNumber(plan.version || 1) || 1,
    created_at: plan.created_at,
    updated_at: plan.updated_at,
  }
}

function emptyPlan(productSlug) {
  return {
    productId: productSlug,
    slug: '',
    name: '',
    description: '',
    plan_type: 'basic',
    billing_cycle: 'monthly',
    base_price: 0,
    setup_fee: 0,
    document_credits_per_month: 100,
    max_users: 5,
    max_storage_gb: 10,
    api_calls_per_month: 5000,
    plan_features: [],
    is_active: true,
    is_featured: false,
    product_enabled: true,
    product_user_limit: 5,
    product_config: {},
    products: [],
    version: 1,
  }
}

function planPayload(productSlug, current, form) {
  const features = parseFeatures(form.plan_features_text)
  const productConfig = parseJsonObject(form.product_config_text, 'Product config')
  const slug = String(form.slug || '').trim() || slugify(form.name)
  return {
    slug,
    name: String(form.name || '').trim(),
    description: form.description || '',
    plan_type: form.plan_type,
    billing_cycle: form.billing_cycle,
    base_price: asNumber(form.base_price),
    setup_fee: asNumber(form.setup_fee),
    document_credits_per_month: asNumber(form.document_credits_per_month),
    max_users: asNumber(form.max_users),
    max_storage_gb: asNumber(form.max_storage_gb),
    api_calls_per_month: asNumber(form.api_calls_per_month),
    plan_features: features,
    is_active: Boolean(form.is_active),
    is_featured: Boolean(form.is_featured),
    product_configs: [
      {
        product_slug: productSlug,
        is_enabled: Boolean(form.product_enabled),
        user_limit: asNumber(form.product_user_limit || form.max_users),
        config: productConfig,
      },
    ],
  }
}

function fallbackPlanToStorePlan(productId, current, form) {
  return {
    id: current.id,
    productId,
    name: form.name,
    tier:
      form.plan_type === 'basic'
        ? 'trial'
        : form.plan_type === 'enterprise' || form.plan_type === 'custom'
          ? 'ent'
          : 'pro',
    trialDays: asNumber(form.product_config?.trialDays),
    priceMonthly: asNumber(form.base_price),
    priceAnnual: 0,
    seats: asNumber(form.max_users),
    docCredits: asNumber(form.document_credits_per_month),
    storageGB: asNumber(form.max_storage_gb),
    apiCalls: asNumber(form.api_calls_per_month),
    features: Array.isArray(form.plan_features) ? form.plan_features : [],
  }
}

export default function PackagesPage() {
  const [, setTick] = useState(0)
  const refresh = () => setTick((tick) => tick + 1)
  const [editing, setEditing] = useState(null)
  const [remoteConnected, setRemoteConnected] = useState(false)
  const [remotePlans, setRemotePlans] = useState([])
  const [loading, setLoading] = useState(false)
  const [historyPlan, setHistoryPlan] = useState(null)
  const [historyItems, setHistoryItems] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const { toast } = useAdminUI()

  const product = productObj()
  const productSlug = product.slug || product.id
  const plans = remoteConnected
    ? remotePlans
    : Store.packages(product.id).map((pkg) => legacyPackageToPlan(pkg, productSlug))

  async function reloadRemote() {
    const next = await listPlatformPlans(productSlug)
    const normalized = (Array.isArray(next) ? next : []).map((plan) => backendPlanToView(plan, productSlug))
    setRemotePlans(normalized)
    setRemoteConnected(true)
    return normalized
  }

  useEffect(() => {
    let mounted = true
    async function load() {
      setLoading(true)
      try {
        const next = await listPlatformPlans(productSlug)
        if (!mounted) return
        setRemotePlans((Array.isArray(next) ? next : []).map((plan) => backendPlanToView(plan, productSlug)))
        setRemoteConnected(true)
      } catch {
        if (!mounted) return
        setRemoteConnected(false)
        setRemotePlans([])
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [productSlug])

  function openEdit(planId) {
    const current = planId ? plans.find((plan) => plan.id === planId) : emptyPlan(productSlug)
    setEditing({ ...(current || emptyPlan(productSlug)) })
  }

  async function openHistory(plan) {
    setHistoryPlan(plan)
    setHistoryItems([])
    if (!remoteConnected || !plan?._backendId) return
    setHistoryLoading(true)
    try {
      const next = await listPlatformPlanVersions(productSlug, plan._backendId)
      setHistoryItems(Array.isArray(next) ? next : [])
    } catch (err) {
      toast(err.message || 'Unable to load pricing plan versions', true)
    } finally {
      setHistoryLoading(false)
    }
  }

  async function save(form) {
    try {
      if (!form.name.trim()) {
        toast('Plan name is required', true)
        return
      }
      if (remoteConnected) {
        const payload = planPayload(productSlug, editing, form)
        let savedPlan = null
        if (editing._backendId) {
          savedPlan = await updatePlatformPlan(productSlug, editing._backendId, payload)
        } else {
          savedPlan = await createPlatformPlan(productSlug, payload)
        }
        if (savedPlan) {
          const normalizedPlan = backendPlanToView(savedPlan, productSlug)
          setRemotePlans((currentPlans) => {
            const exists = currentPlans.some((plan) => plan._backendId === normalizedPlan._backendId)
            if (!exists) return [normalizedPlan, ...currentPlans]
            return currentPlans.map((plan) => (
              plan._backendId === normalizedPlan._backendId ? normalizedPlan : plan
            ))
          })
        }
        await reloadRemote()
      } else {
        const features = parseFeatures(form.plan_features_text)
        const productConfig = parseJsonObject(form.product_config_text, 'Product config')
        Store.savePackage(
          fallbackPlanToStorePlan(product.id, editing, {
            ...form,
            plan_features: Array.isArray(features) ? features : [],
            product_config: productConfig,
          })
        )
        refresh()
      }
      setEditing(null)
      toast('Pricing plan saved')
    } catch (err) {
      toast(err.message || 'Unable to save pricing plan', true)
    }
  }

  async function del(planId) {
    try {
      if (remoteConnected) {
        await deletePlatformPlan(productSlug, planId)
        await reloadRemote()
      } else {
        Store.deletePackage(planId)
        refresh()
      }
      setEditing(null)
      toast('Pricing plan deleted', true)
    } catch (err) {
      toast(err.message || 'Unable to delete pricing plan', true)
    }
  }

  return (
    <>
      <PageHead
        eyebrow={product.name + ' · Django billing'}
        title="Pricing plans"
        sub={`Create and update Django PricingPlan rows for ${product.name}. These plans are used by the Concord frontend and admin approval flow.`}
        actions={
          <button className="dk-btn primary" onClick={() => openEdit(null)}>
            <Icon name="plus" size={14} /> New pricing plan
          </button>
        }
      />

      <div className="adm-pkg-grid">
        {loading ? <div className="adm-muted">Loading pricing plans...</div> : null}
        {plans.map((plan) => (
          <div className={'adm-pkg tier-' + plan.plan_type} key={plan.id || plan.slug}>
            <div className="adm-pkg-hd">
              <div className="adm-pkg-tier">{PLAN_TYPE_LABELS[plan.plan_type] || plan.plan_type}</div>
              <div className="adm-pkg-name">{plan.name}</div>
              <div className="adm-muted" style={{ marginTop: 4 }}>
                {plan.slug}
              </div>
              <div className="adm-chips" style={{ marginTop: 8 }}>
                <span className="adm-chip">v{plan.version || 1}</span>
                <span className={'adm-chip' + (plan.is_active ? ' gold' : '')}>
                  {plan.is_active ? 'live' : 'inactive'}
                </span>
              </div>
            </div>

            <div className="adm-pkg-price">
              <div className="adm-pkg-amt">
                {plan.base_price ? money(plan.base_price) : 'Free'}
                {plan.billing_cycle !== 'lifetime' ? <small>/{plan.billing_cycle}</small> : null}
              </div>
              <div className="adm-muted" style={{ marginTop: 3 }}>
                Setup fee: {money(plan.setup_fee || 0)}
              </div>
            </div>

            <div className="adm-pkg-limits">
              <div>
                Users<br />
                <b>{Number(plan.max_users).toLocaleString()}</b>
              </div>
              <div>
                Credits / mo<br />
                <b>{Number(plan.document_credits_per_month).toLocaleString()}</b>
              </div>
              <div>
                Storage<br />
                <b>{Number(plan.max_storage_gb).toLocaleString()} GB</b>
              </div>
              <div>
                API calls<br />
                <b>{Number(plan.api_calls_per_month).toLocaleString()}</b>
              </div>
            </div>

            <div className="adm-pkg-feats">
              <div className="adm-muted" style={{ marginBottom: 8 }}>
                Product: {plan.product_enabled ? 'enabled' : 'disabled'} · user limit{' '}
                {Number(plan.product_user_limit || 0).toLocaleString()}
              </div>
              <div className="adm-muted" style={{ marginBottom: 8 }}>
                {plan.is_active ? 'Active' : 'Inactive'} {plan.is_featured ? '· Featured' : ''}
              </div>
              {featureSummary(plan.plan_features)
                .slice(0, 6)
                .map((feature, index) => (
                  <div className="adm-pkg-feat" key={index}>
                    <Icon name="check" size={13} />
                    {feature}
                  </div>
                ))}
              <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
                <button
                  className="dk-btn"
                  style={{ width: '100%' }}
                  disabled={!remoteConnected || !plan._backendId}
                  onClick={() => openHistory(plan)}
                >
                  Version history
                </button>
                <button className="dk-btn" style={{ width: '100%' }} onClick={() => openEdit(plan.id)}>
                  Edit pricing plan
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <PricingPlanModal
          plan={editing}
          productName={product.name}
          productSlug={productSlug}
          onCancel={() => setEditing(null)}
          onSave={save}
          onDelete={del}
        />
      )}

      {historyPlan && (
        <PricingPlanHistoryModal
          plan={historyPlan}
          versions={historyItems}
          loading={historyLoading}
          onClose={() => setHistoryPlan(null)}
        />
      )}
    </>
  )
}

function PricingPlanHistoryModal({ plan, versions, loading, onClose }) {
  return (
    <Modal
      title={`${plan.name || plan.slug} versions`}
      wide
      onClose={onClose}
      footer={
        <button className="dk-btn" onClick={onClose}>
          Close
        </button>
      }
    >
      <div className="adm-muted" style={{ marginBottom: 14 }}>
        Current backend version v{plan.version || 1}. Concord reads this plan from common-services live pricing APIs.
      </div>

      {loading ? <div className="adm-muted">Loading version history...</div> : null}
      {!loading && !versions.length ? (
        <div className="adm-empty" style={{ padding: '28px 12px' }}>
          <h3>No version history</h3>
          <p>This plan has not been changed through common-services yet.</p>
        </div>
      ) : null}

      <div style={{ display: 'grid', gap: 10 }}>
        {versions.map((version) => {
          const snapshot = version.snapshot || {}
          const enabledProducts = (snapshot.products || [])
            .filter((product) => product.is_enabled !== false)
            .map((product) => product.product_slug)
          return (
            <div
              key={version.id}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: 12,
                background: '#fff',
              }}
            >
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="adm-chip gold">v{version.version}</span>
                <span className="adm-chip">{version.change_type}</span>
                <span className="adm-muted">{formatDateTime(version.created_at)}</span>
                <span className="adm-muted">by {versionActor(version)}</span>
              </div>
              <div className="adm-field row2" style={{ marginTop: 12, marginBottom: 0 }}>
                <div>
                  <div className="adm-label">Price</div>
                  <div>{snapshot.base_price ? money(Number(snapshot.base_price)) : 'Free'}</div>
                </div>
                <div>
                  <div className="adm-label">Users</div>
                  <div>{Number(snapshot.max_users || 0).toLocaleString()}</div>
                </div>
                <div>
                  <div className="adm-label">Credits</div>
                  <div>{Number(snapshot.document_credits_per_month || 0).toLocaleString()} / mo</div>
                </div>
                <div>
                  <div className="adm-label">Products</div>
                  <div>{enabledProducts.length ? enabledProducts.join(', ') : 'None enabled'}</div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </Modal>
  )
}

function PricingPlanModal({ plan, productName, productSlug, onCancel, onSave, onDelete }) {
  const [form, setForm] = useState({
    slug: plan.slug || '',
    name: plan.name || '',
    description: plan.description || '',
    plan_type: plan.plan_type || 'basic',
    billing_cycle: plan.billing_cycle || 'monthly',
    base_price: plan.base_price || 0,
    setup_fee: plan.setup_fee || 0,
    document_credits_per_month: plan.document_credits_per_month || 0,
    max_users: plan.max_users || 0,
    max_storage_gb: plan.max_storage_gb || 0,
    api_calls_per_month: plan.api_calls_per_month || 0,
    plan_features_text: featureLines(plan.plan_features),
    is_active: plan.is_active !== false,
    is_featured: Boolean(plan.is_featured),
    product_enabled: plan.product_enabled !== false,
    product_user_limit: plan.product_user_limit || plan.max_users || 0,
    product_config_text: formatJson(plan.product_config),
  })

  const set = (key) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value
    setForm((state) => ({ ...state, [key]: value }))
  }

  const field = (key, label, type = 'text') => (
    <div className="adm-field" style={{ margin: 0 }}>
      <label className="adm-label">{label}</label>
      <input className="adm-input" type={type} value={form[key]} onChange={set(key)} />
    </div>
  )

  const checkbox = (key, label, hint) => (
    <label
      className="adm-field"
      style={{ display: 'flex', gap: 10, alignItems: 'flex-start', margin: 0 }}
    >
      <input type="checkbox" checked={Boolean(form[key])} onChange={set(key)} style={{ marginTop: 4 }} />
      <span>
        <b>{label}</b>
        {hint ? <span className="adm-muted" style={{ display: 'block' }}>{hint}</span> : null}
      </span>
    </label>
  )

  function submit() {
    onSave(form)
  }

  return (
    <Modal
      title={plan._backendId ? 'Edit Django pricing plan' : 'New Django pricing plan'}
      wide
      onClose={onCancel}
      footer={
        <>
          {plan.id && (
            <button
              className="dk-btn"
              style={{ marginRight: 'auto', color: 'var(--red)' }}
              onClick={() => onDelete(plan.id)}
            >
              Delete
            </button>
          )}
          <button className="dk-btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="dk-btn primary" onClick={submit}>
            Save plan
          </button>
        </>
      }
    >
      <div className="adm-field row2">
        {field('name', 'Plan name')}
        {field('slug', 'Slug')}
      </div>

      <div className="adm-field">
        <label className="adm-label">Description</label>
        <textarea className="adm-input" rows="3" value={form.description} onChange={set('description')} />
      </div>

      <div className="adm-field row2">
        <div className="adm-field" style={{ margin: 0 }}>
          <label className="adm-label">Plan type</label>
          <select className="adm-input" value={form.plan_type} onChange={set('plan_type')}>
            {PLAN_TYPES.map((type) => (
              <option key={type} value={type}>
                {PLAN_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </div>
        <div className="adm-field" style={{ margin: 0 }}>
          <label className="adm-label">Billing cycle</label>
          <select className="adm-input" value={form.billing_cycle} onChange={set('billing_cycle')}>
            {BILLING_CYCLES.map((cycle) => (
              <option key={cycle} value={cycle}>
                {CYCLE_LABELS[cycle]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="adm-field row2">
        {field('base_price', 'Base price', 'number')}
        {field('setup_fee', 'Setup fee', 'number')}
      </div>

      <div className="adm-field row2">
        {field('document_credits_per_month', 'Document credits per month', 'number')}
        {field('max_users', 'Max users', 'number')}
      </div>

      <div className="adm-field row2">
        {field('max_storage_gb', 'Max storage GB', 'number')}
        {field('api_calls_per_month', 'API calls per month', 'number')}
      </div>

      <div className="adm-field row2">
        {checkbox('is_active', 'Active', 'Visible to the Concord frontend and available for checkout.')}
        {checkbox('is_featured', 'Featured', 'Returned by featured-plan APIs and highlighted in the UI.')}
      </div>

      <div className="adm-field row2">
        {checkbox('product_enabled', `Enable for ${productName}`, `Creates or updates PricingPlanProduct for ${productSlug}.`)}
        {field('product_user_limit', 'Product user limit override', 'number')}
      </div>

      <div className="adm-field">
        <label className="adm-label">Plan features</label>
        <textarea
          className="adm-input"
          rows="5"
          value={form.plan_features_text}
          onChange={set('plan_features_text')}
          placeholder={'One feature per line, or paste JSON array/object like Django plan_features.'}
        />
      </div>

      <div className="adm-field">
        <label className="adm-label">Product config JSON</label>
        <textarea
          className="adm-input"
          rows="5"
          value={form.product_config_text}
          onChange={set('product_config_text')}
          placeholder='{"demo_enabled": true}'
        />
      </div>
    </Modal>
  )
}
