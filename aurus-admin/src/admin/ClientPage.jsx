/* ClientPage.jsx — React port of reference/00.aadmin/client.html.
   The client gateway: due-diligence, acknowledgements, product provisioning,
   billing, organization and activity, with all gateway actions + modals. */
import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import Card from './Card.jsx'
import Modal from './Modal.jsx'
import PageHead from './PageHead.jsx'
import { Lifecycle, ProductChip, Empty } from './widgets.jsx'
import { Store, money, getProduct } from './adminStore.js'
import { useAdminUI } from './AdminUI.jsx'
import { currentParam, navigate } from './router.js'
import { getCompany, platformCompanyApproval } from './adminApi.js'
import { formatAdminDateTime } from './dateUtils.js'

const CONCORD_APP_URL =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_CONCORD_APP_URL) ||
  'http://localhost:3000'
const NEXUS_APP_URL =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_NEXUS_APP_URL) ||
  CONCORD_APP_URL
const PROVENZA_APP_URL =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_PROVENZA_APP_URL) ||
  CONCORD_APP_URL
const PRODUCT_APP_URLS = {
  loan: CONCORD_APP_URL,
  concord: CONCORD_APP_URL,
  nexus: NEXUS_APP_URL,
  provenza: PROVENZA_APP_URL,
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
  if (company.billing_status === 'pending_verification') return true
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

function getLiveUiStatus(company) {
  if (company?.status === 'pending_review') return 'pending_review'
  if (company?.status === 'rejected' || company?.status === 'suspended') return company.status
  if (isVerificationPendingCompany(company)) return 'verification_pending'
  return company?.status || 'pending_review'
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
  reinstate: 'check',
}

export default function ClientPage() {
  const id = currentParam()
  const [, setTick] = useState(0)
  const refresh = () => setTick((t) => t + 1)
  const [modal, setModal] = useState(null) // { type, pid }
  const [liveCompany, setLiveCompany] = useState(null)
  const [liveLoading, setLiveLoading] = useState(false)
  const { toast, confirm } = useAdminUI()

  useEffect(() => {
    let mounted = true
    async function load() {
      if (!id) return
      setLiveLoading(true)
      try {
        const payload = await getCompany(id)
        if (!mounted) return
        setLiveCompany(payload)
      } catch {
        if (!mounted) return
        setLiveCompany(null)
      } finally {
        if (mounted) setLiveLoading(false)
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [id])

  if (liveCompany) {
    return (
      <LiveClientDetail
        company={liveCompany}
        onCompanyChange={setLiveCompany}
        toast={toast}
        confirm={confirm}
      />
    )
  }

  const c = id && Store.client(id)
  if (liveLoading && !c) {
    return <Empty icon="reset" title="Loading client" desc="Fetching the company registration from the backend." />
  }

  if (!c) {
    return (
      <Empty
        icon="alert"
        title="Client not found"
        desc="That client id does not exist."
        action={
          <button className="dk-btn" onClick={() => navigate('clients')}>
            Back to clients
          </button>
        }
      />
    )
  }
  const g = Store.gates(id)

  // auto-advance status from registration as gates clear (ported from maybeReview)
  function maybeReview() {
    const cc = Store.client(id)
    const gg = Store.gates(id)
    if (cc.status === 'registered' || cc.status === 'under_review') {
      if (gg.verified && gg.ack && !gg.card) {
        cc.status = 'awaiting_card'
        Store.saveClient(cc)
      } else if (cc.status === 'registered') {
        cc.status = 'under_review'
        Store.saveClient(cc)
      }
    }
  }

  function verify(vId, status) {
    Store.setVerification(
      id,
      vId,
      status,
      status === 'verified'
        ? 'Verified by Aurus-admin'
        : status === 'rejected'
          ? 'Rejected — needs resubmission'
          : 'Reset to pending',
    )
    if (status === 'verified') maybeReview()
    refresh()
    if (status === 'verified') toast('Verified')
    else if (status === 'rejected') toast('Rejected', true)
  }

  function toggleAck(aId) {
    const a = c.acknowledgements.find((x) => x.id === aId)
    Store.setAck(id, aId, !a.accepted)
    maybeReview()
    refresh()
  }

  function toggleProduct(pid) {
    const e = c.entitlements.find((x) => x.productId === pid)
    if (e && e.enabled) {
      Store.setEntitlement(id, pid, { enabled: false })
    } else {
      const trial = Store.packages(pid).find((k) => k.tier === 'trial')
      Store.setEntitlement(id, pid, { enabled: true, packageId: (e && e.packageId) || trial.id })
    }
    refresh()
  }

  function setPackage(pid, packageId) {
    Store.setEntitlement(id, pid, { packageId, override: { type: 'none', value: 0 } })
    refresh()
  }

  function startTrial(pid) {
    Store.startTrial(id, pid)
    refresh()
    toast('Trial provisioned')
  }

  function removeCard() {
    Store.setCard(id, null)
    refresh()
    toast('Card removed', true)
  }

  function suspend() {
    confirm(
      {
        title: 'Suspend access',
        message: `Suspend all product access for ${c.orgName}? They will lose access until reinstated.`,
        confirmLabel: 'Suspend',
        danger: true,
      },
      () => {
        Store.suspend(id)
        refresh()
        toast('Suspended', true)
      },
    )
  }
  function reinstate() {
    Store.reinstate(id)
    refresh()
    toast('Reinstated')
  }
  function disable() {
    confirm(
      {
        title: 'Disable access',
        message: `Disable and turn off all products for ${c.orgName}? This expires the account.`,
        confirmLabel: 'Disable',
        danger: true,
      },
      () => {
        Store.disable(id)
        refresh()
        toast('Access disabled', true)
      },
    )
  }

  const gateLabels = [
    !g.verified ? 'due diligence' : '',
    !g.ack ? 'acknowledgements' : '',
    !g.card ? 'card on file' : '',
    !g.products ? 'product provisioning' : '',
    g.trialExpired ? 'trial lapsed' : '',
  ].filter(Boolean)

  return (
    <>
      <a className="adm-go2" style={{ marginBottom: 14 }} onClick={() => navigate('clients')}>
        <Icon name="arrow-left" size={13} /> Back to clients
      </a>

      <PageHead
        eyebrow="Client gateway"
        title={c.orgName}
        sub={c.legalName + ' · ' + c.country + (c.taxId ? ' · Tax ID ' + c.taxId : '')}
        actions={
          <>
            <ProductChip productId={c.productRequested} />
            <Lifecycle status={c.status} />
            {c.status === 'suspended' ? (
              <button className="dk-btn" onClick={reinstate}>
                Reinstate
              </button>
            ) : c.status === 'active' || c.status === 'provisioned_trial' ? (
              <button className="dk-btn" onClick={suspend}>
                Suspend
              </button>
            ) : null}
            {(c.status === 'active' ||
              c.status === 'provisioned_trial' ||
              c.status === 'suspended') && (
              <button className="dk-btn" onClick={disable}>
                Disable access
              </button>
            )}
          </>
        }
      />

      {/* access banner */}
      {g.open ? (
        <div className="adm-banner open">
          <span className="bi">
            <Icon name="check" size={22} />
          </span>
          <div>
            <div className="bt">Access is open</div>
            <div className="bs">
              All four gates cleared
              {c.trial.active ? ` — trial active, ${c.trial.hoursLeft}h remaining` : ''}.
            </div>
          </div>
        </div>
      ) : (
        <div className="adm-banner locked">
          <span className="bi">
            <Icon name="shield" size={22} />
          </span>
          <div>
            <div className="bt">Access is locked</div>
            <div className="bs">Clear the gates below — {gateLabels.join(', ')} outstanding.</div>
          </div>
        </div>
      )}

      <div className="adm-2col">
        <div className="adm-stack">
          {/* due diligence */}
          <Card
            title="Due diligence"
            meta={<span className="adm-muted">{g.verified ? 'cleared' : 'pending'}</span>}
          >
            {c.verifications.map((v) => {
              const stIcon =
                v.status === 'verified' ? 'check' : v.status === 'rejected' ? 'x' : 'upload'
              return (
                <div className="adm-vrow" key={v.id}>
                  <span className={'adm-vstate ' + v.status}>
                    <Icon name={stIcon} size={14} />
                  </span>
                  <div className="adm-vmid">
                    <div className="nm">{v.label}</div>
                    <div className="nt">
                      {v.note ? v.note : 'Awaiting verification'}
                      {v.at ? ' · ' + v.at : ''}
                    </div>
                  </div>
                  <div className="adm-vact">
                    {v.status === 'verified' ? (
                      <button className="dk-btn" onClick={() => verify(v.id, 'pending')}>
                        Reset
                      </button>
                    ) : (
                      <>
                        <button className="dk-btn" onClick={() => verify(v.id, 'rejected')}>
                          Reject
                        </button>
                        <button className="dk-btn primary" onClick={() => verify(v.id, 'verified')}>
                          Verify
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </Card>

          {/* acknowledgements */}
          <Card
            title="Acknowledgements & agreements"
            meta={<span className="adm-muted">archived per version</span>}
          >
            {c.acknowledgements.map((a) => (
              <div className="adm-ackrow" key={a.id}>
                <span
                  className={'adm-ack-ck' + (a.accepted ? ' on' : '')}
                  onClick={() => toggleAck(a.id)}
                >
                  <Icon name="check" size={13} />
                </span>
                <div className="adm-vmid">
                  <div className="nm">
                    {a.label} <span className="adm-muted">{a.version}</span>
                  </div>
                  <div className="nt">
                    {a.accepted
                      ? `Accepted by ${a.acceptedBy}${a.at ? ' · ' + a.at : ''}`
                      : 'Not yet acknowledged'}
                  </div>
                </div>
                <span className="adm-muted">
                  {['tos', 'privacy', 'payment'].indexOf(a.type) >= 0 ? 'required' : 'optional'}
                </span>
              </div>
            ))}
          </Card>

          {/* provisioning */}
          <Card title="Product provisioning">
            <div className="adm-stack" style={{ gap: 10, padding: '14px 16px' }}>
              {Store.products().map((p) => {
                const e =
                  c.entitlements.find((x) => x.productId === p.id) || {
                    enabled: false,
                    packageId: null,
                    override: { type: 'none', value: 0 },
                  }
                const on = e.enabled
                const pkg = on ? Store.package(e.packageId) : null
                const ep = on ? Store.effectivePrice(p.id, e.packageId, e.override) : null
                return (
                  <div className="adm-card" style={{ margin: 0 }} key={p.id}>
                    <div className="adm-vrow" style={{ border: 'none' }}>
                      <span
                        className="adm-pdot"
                        style={{ width: 12, height: 12, background: p.color }}
                      />
                      <div className="adm-vmid">
                        <div className="nm">{p.name}</div>
                        <div className="nt">{p.tagline}</div>
                      </div>
                      <span
                        className={'adm-switch' + (on ? ' on' : '')}
                        onClick={() => toggleProduct(p.id)}
                      />
                    </div>
                    {on && (
                      <div
                        style={{
                          padding: '12px 16px',
                          borderTop: '0.5px solid var(--border)',
                          display: 'grid',
                          gap: 12,
                        }}
                      >
                        <div className="adm-field row2" style={{ margin: 0 }}>
                          <div>
                            <label className="adm-label">Package</label>
                            <select
                              className="adm-input"
                              value={e.packageId || ''}
                              onChange={(ev) => setPackage(p.id, ev.target.value)}
                            >
                              {Store.packages(p.id).map((k) => (
                                <option key={k.id} value={k.id}>
                                  {k.name}
                                  {k.priceMonthly ? ' — ' + money(k.priceMonthly) + '/mo' : ' — free'}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="adm-label">Effective price</label>
                            <div style={{ padding: '9px 0' }}>
                              {pkg && pkg.tier === 'trial' ? (
                                <span className="adm-muted">7-day trial · {money(0)}</span>
                              ) : e.override && e.override.type !== 'none' ? (
                                <>
                                  <span
                                    style={{ textDecoration: 'line-through', color: 'var(--text-3)' }}
                                  >
                                    {money(ep.base)}
                                  </span>{' '}
                                  <b style={{ color: 'var(--navy)' }}>{money(ep.final)}/mo</b>{' '}
                                  <span className="adm-muted">
                                    ({e.override.reason || 'override'})
                                  </span>
                                </>
                              ) : (
                                <b style={{ color: 'var(--navy)' }}>{money(ep.final)}/mo</b>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="adm-rowflex">
                          <button
                            className="dk-btn"
                            onClick={() => setModal({ type: 'pricing', pid: p.id })}
                          >
                            Adjust pricing
                          </button>
                          {pkg && pkg.tier === 'trial' ? (
                            <button className="dk-btn primary" onClick={() => startTrial(p.id)}>
                              {c.trial.active ? 'Trial running' : 'Start 7-day trial'}
                            </button>
                          ) : (
                            <button
                              className="dk-btn primary"
                              onClick={() => setModal({ type: 'convert', pid: p.id })}
                            >
                              {c.status === 'active' ? 'Update plan' : 'Convert to paid'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </Card>
        </div>

        <div className="adm-stack">
          <Card title="Organization">
            <div style={{ padding: '14px 16px' }}>
              <dl className="adm-kvlist">
                <dt>Contact</dt>
                <dd>{c.contact.name}</dd>
                <dt>Email</dt>
                <dd>{c.contact.email}</dd>
                <dt>Phone</dt>
                <dd>{c.contact.phone}</dd>
                <dt>Requested</dt>
                <dd>{Store.product(c.productRequested).name}</dd>
                <dt>Registered</dt>
                <dd>{c.createdAt}</dd>
              </dl>
            </div>
          </Card>

          <Card title="Billing">
            <div style={{ padding: '14px 16px' }}>
              {c.billing.cardOnFile ? (
                <>
                  <dl className="adm-kvlist">
                    <dt>Card</dt>
                    <dd>
                      {c.billing.brand} •••• {c.billing.last4}
                    </dd>
                    <dt>Status</dt>
                    <dd>{c.billing.paymentStatus}</dd>
                  </dl>
                  <div style={{ marginTop: 12 }}>
                    <button className="dk-btn" onClick={removeCard}>
                      Remove card
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="adm-note warn">
                    No payment method on file. A valid card is required before any product opens.
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <button className="dk-btn primary" onClick={() => setModal({ type: 'card' })}>
                      Add card on file
                    </button>
                  </div>
                </>
              )}
            </div>
          </Card>

          <Card title="Activity">
            {(c.activity || []).map((a, i) => (
              <div className="adm-act" key={i}>
                <span className="ai">
                  <Icon name={ACT_ICON[a.kind] || 'history'} size={13} />
                </span>
                <span className="ax">{a.text}</span>
                <span className="at">{a.at}</span>
              </div>
            ))}
          </Card>
        </div>
      </div>

      {modal?.type === 'card' && (
        <CardModal
          onClose={() => setModal(null)}
          onSave={(brand, last4) => {
            Store.setCard(id, brand, last4)
            const cc = Store.client(id)
            const pay = cc.acknowledgements.find((a) => a.type === 'payment')
            if (pay && !pay.accepted) Store.setAck(id, pay.id, true, cc.contact.name)
            setModal(null)
            refresh()
            toast('Card added')
          }}
        />
      )}
      {modal?.type === 'pricing' && (
        <PricingModal
          product={Store.product(modal.pid)}
          override={
            (c.entitlements.find((x) => x.productId === modal.pid) || {}).override || {
              type: 'none',
              value: 0,
              reason: '',
              approvedBy: '',
            }
          }
          onClose={() => setModal(null)}
          onSave={(override) => {
            Store.setEntitlement(id, modal.pid, { override: { ...override, at: 'just now' } })
            setModal(null)
            refresh()
            toast('Pricing updated')
          }}
        />
      )}
      {modal?.type === 'convert' && (
        <ConvertModal
          product={Store.product(modal.pid)}
          entitlement={c.entitlements.find((x) => x.productId === modal.pid) || {}}
          onClose={() => setModal(null)}
          onSave={(packageId, override) => {
            Store.convertToPaid(id, modal.pid, packageId, override)
            setModal(null)
            refresh()
            toast('Converted to paid')
          }}
        />
      )}
    </>
  )
}

function LiveClientDetail({ company, onCompanyChange, toast, confirm }) {
  const [busy, setBusy] = useState(false)
  const activeProductSlug = normalizeProductSlug(getProduct())
  const activeProduct = Store.product(activeProductSlug) || { name: activeProductSlug }
  const enabledProductSlugs = new Set(
    (company.enabled_products || []).map((product) => normalizeProductSlug(product?.slug)),
  )
  const productsOpen = enabledProductSlugs.has(activeProductSlug)
  const uiStatus = getLiveUiStatus(company)
  const verificationOpen =
    company.onboarding_type === 'individual' && company.individual_verification_status
      ? company.individual_verification_status === 'approved'
      : company.due_diligence_status === 'approved'
  const verificationNote =
    company.onboarding_type === 'individual' && company.individual_verification_status
      ? company.individual_verification_status
      : company.due_diligence_status
  const accessOpen = uiStatus === 'approved' && company.workspace?.status === 'active' && productsOpen
  const canApprove = uiStatus !== 'approved'
  const primaryProductSlug = activeProductSlug
  const openProductUrl = PRODUCT_APP_URLS[primaryProductSlug] || CONCORD_APP_URL
  const accessLabel = `Open ${activeProduct.name || primaryProductSlug}`

  async function setApprovalStatus(nextStatus) {
    setBusy(true)
    try {
      const payload = await platformCompanyApproval(company.workspace.id, {
        status: nextStatus,
        product_slug: activeProductSlug,
        product_slugs: [activeProductSlug],
        due_diligence_status:
          nextStatus === 'approved' ? 'approved' : nextStatus === 'rejected' ? 'rejected' : undefined,
      })
      onCompanyChange(payload)
      const msg =
        nextStatus === 'approved'
          ? 'Client approved — workspace is now active'
          : nextStatus === 'rejected'
          ? 'Client rejected'
          : 'Client suspended'
      toast(msg, nextStatus !== 'approved')
    } catch (err) {
      toast(err.message || 'Unable to update client status', true)
    } finally {
      setBusy(false)
    }
  }

  function reject() {
    confirm(
      {
        title: 'Reject client',
        message: `Reject ${company.display_name}? The workspace will stay inaccessible.`,
        confirmLabel: 'Reject',
        danger: true,
      },
      () => void setApprovalStatus('rejected'),
    )
  }

  function suspend() {
    confirm(
      {
        title: 'Suspend client',
        message: `Suspend ${company.display_name}? They will lose product access until reinstated.`,
        confirmLabel: 'Suspend',
        danger: true,
      },
      () => void setApprovalStatus('suspended'),
    )
  }

  return (
    <>
      <a className="adm-go2" style={{ marginBottom: 14 }} onClick={() => navigate('clients')}>
        <Icon name="arrow-left" size={13} /> Back to clients
      </a>

      <PageHead
        eyebrow="Client gateway"
        title={company.display_name || company.workspace?.name}
        sub={(company.legal_name || company.display_name) + ' · ' + (company.owner_email || 'No owner email')}
        actions={
          <>
            <LiveLifecycle status={uiStatus} />
            {canApprove && (
              <button className="dk-btn primary" disabled={busy} onClick={() => void setApprovalStatus('approved')}>
                Approve
              </button>
            )}
            {company.status === 'pending_review' && (
              <button className="dk-btn" disabled={busy} onClick={reject}>
                Reject
              </button>
            )}
            {company.status === 'approved' && (
              <button className="dk-btn" disabled={busy} onClick={suspend}>
                Suspend
              </button>
            )}
            {accessOpen && (
              <a className="dk-btn" href={openProductUrl} target="_blank" rel="noreferrer">
                {accessLabel}
              </a>
            )}
          </>
        }
      />

      <div className={'adm-banner ' + (accessOpen ? 'open' : 'locked')}>
        <span className="bi">
          <Icon name={accessOpen ? 'check' : 'shield'} size={22} />
        </span>
        <div>
          <div className="bt">{accessOpen ? 'Access is open' : 'Access is locked'}</div>
          <div className="bs">
            {accessOpen
              ? `Client approved and ${activeProduct.name || primaryProductSlug} access is enabled for the owner.`
              : uiStatus === 'verification_pending'
                ? 'Verification is still pending for this account. Approve to clear due diligence and unlock access.'
                : `Approve this client to activate the account and enable ${activeProduct.name || primaryProductSlug} owner access.`}
          </div>
        </div>
      </div>

      <div className="adm-2col">
        <div className="adm-stack">
          <Card title="Approval gates">
            <LiveGateRow
              label="Due diligence"
              note={verificationNote}
              ok={verificationOpen}
            />
            <LiveGateRow
              label="Agreements"
              note="Agreement, training, and purpose acknowledgements"
              ok={company.agreement_accepted && company.training_acknowledged && company.purpose_acknowledged}
            />
            <LiveGateRow label="Product access" note={productsOpen ? `${activeProduct.name || primaryProductSlug} enabled` : `${activeProduct.name || primaryProductSlug} not enabled`} ok={productsOpen} />
          </Card>
        </div>

        <div className="adm-stack">
          <Card title="Organization">
            <div style={{ padding: '14px 16px' }}>
              <dl className="adm-kvlist">
                <dt>Owner</dt>
                <dd>{company.owner_name || 'Owner'}</dd>
                <dt>Email</dt>
                <dd>{company.owner_email || 'No email'}</dd>
                <dt>Client account</dt>
                <dd>{company.display_name || company.workspace?.name}</dd>
                <dt>Status</dt>
                <dd>{uiStatus}</dd>
                <dt>Products</dt>
                <dd>{(company.enabled_products || []).map((product) => product.name).join(', ') || (company.requested_product_name ? `Requested ${company.requested_product_name}` : 'None enabled')}</dd>
                <dt>Created at</dt>
                <dd>{formatAdminDateTime(company.created_at)}</dd>
                <dt>Updated at</dt>
                <dd>{formatAdminDateTime(company.updated_at)}</dd>
                <dt>Approved at</dt>
                <dd>{formatAdminDateTime(company.approved_at)}</dd>
                <dt>Approved by</dt>
                <dd>{company.approved_by_email || (company.approved_by ? `User ${company.approved_by}` : 'Not set')}</dd>
              </dl>
            </div>
          </Card>
          <Card title="Access note">
            <div style={{ padding: '14px 16px' }}>
              <div className={accessOpen ? 'adm-note' : 'adm-note warn'}>
                {accessOpen
                  ? 'The client can log into the product workspace with the owner account created during registration.'
                  : 'The client will keep seeing the validation screen until this company is approved.'}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}

function LiveGateRow({ label, note, ok }) {
  return (
    <div className="adm-vrow">
      <span className={'adm-vstate ' + (ok ? 'verified' : 'pending')}>
        <Icon name={ok ? 'check' : 'shield'} size={14} />
      </span>
      <div className="adm-vmid">
        <div className="nm">{label}</div>
        <div className="nt">{note}</div>
      </div>
    </div>
  )
}

function LiveLifecycle({ status }) {
  const tone =
    status === 'approved'
      ? 'ok'
      : status === 'rejected'
        ? 'crit'
        : status === 'suspended' || status === 'verification_pending'
          ? 'warn'
          : 'info'
  const label = {
    pending_review: 'Pending review',
    verification_pending: 'Verification pending',
    approved: 'Approved',
    rejected: 'Rejected',
    suspended: 'Suspended',
  }[status] || status
  return <span className={'adm-life L-' + tone}>{label}</span>
}

function CardModal({ onClose, onSave }) {
  const [brand, setBrand] = useState('Visa')
  const [last4, setLast4] = useState('')
  return (
    <Modal
      title="Add card on file"
      onClose={onClose}
      footer={
        <>
          <button className="dk-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="dk-btn primary"
            onClick={() => onSave(brand, (last4 || '0000').slice(0, 4))}
          >
            Save card
          </button>
        </>
      }
    >
      <div className="adm-field">
        <label className="adm-label">Card brand</label>
        <select className="adm-input" value={brand} onChange={(e) => setBrand(e.target.value)}>
          <option>Visa</option>
          <option>Mastercard</option>
          <option>Amex</option>
        </select>
      </div>
      <div className="adm-field">
        <label className="adm-label">Last 4 digits</label>
        <input
          className="adm-input"
          maxLength={4}
          placeholder="4242"
          value={last4}
          onChange={(e) => setLast4(e.target.value)}
        />
      </div>
      <div className="adm-note">
        Adding a card records the client&apos;s agreement to pay per the Payment Agreement.
      </div>
    </Modal>
  )
}

const OV_LABELS = {
  none: 'No override (list price)',
  percent: 'Percent discount',
  fixed: 'Fixed amount off',
  custom: 'Custom monthly price',
}

function PricingModal({ product, override, onClose, onSave }) {
  const [type, setType] = useState(override.type || 'none')
  const [value, setValue] = useState(override.value || 0)
  const [reason, setReason] = useState(override.reason || '')
  const [approvedBy, setApprovedBy] = useState(override.approvedBy || '')
  return (
    <Modal
      title={'Adjust pricing — ' + product.name}
      onClose={onClose}
      footer={
        <>
          <button className="dk-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="dk-btn primary"
            onClick={() => onSave({ type, value: Number(value || 0), reason, approvedBy })}
          >
            Save pricing
          </button>
        </>
      }
    >
      <div className="adm-field">
        <label className="adm-label">Override type</label>
        <select className="adm-input" value={type} onChange={(e) => setType(e.target.value)}>
          {['none', 'percent', 'fixed', 'custom'].map((t) => (
            <option key={t} value={t}>
              {OV_LABELS[t]}
            </option>
          ))}
        </select>
      </div>
      <div className="adm-field">
        <label className="adm-label">Value</label>
        <input
          className="adm-input"
          type="number"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
      <div className="adm-field">
        <label className="adm-label">Reason</label>
        <input
          className="adm-input"
          value={reason}
          placeholder="e.g. Launch partner discount"
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      <div className="adm-field">
        <label className="adm-label">Approved by</label>
        <input
          className="adm-input"
          value={approvedBy}
          placeholder="Approver name"
          onChange={(e) => setApprovedBy(e.target.value)}
        />
      </div>
    </Modal>
  )
}

function ConvertModal({ product, entitlement, onClose, onSave }) {
  const paid = Store.packages(product.id).filter((k) => k.tier !== 'trial')
  const [packageId, setPackageId] = useState(
    entitlement.packageId && paid.some((k) => k.id === entitlement.packageId)
      ? entitlement.packageId
      : paid[0] && paid[0].id,
  )
  return (
    <Modal
      title={'Convert to paid — ' + product.name}
      onClose={onClose}
      footer={
        <>
          <button className="dk-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="dk-btn primary"
            onClick={() => onSave(packageId, entitlement.override)}
          >
            Convert
          </button>
        </>
      }
    >
      <div className="adm-field">
        <label className="adm-label">Package</label>
        <select
          className="adm-input"
          value={packageId || ''}
          onChange={(e) => setPackageId(e.target.value)}
        >
          {paid.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name} — {money(k.priceMonthly)}/mo
            </option>
          ))}
        </select>
      </div>
      <div className="adm-note">
        The current pricing override (if any) is preserved. Adjust it from the provisioning card.
      </div>
    </Modal>
  )
}
