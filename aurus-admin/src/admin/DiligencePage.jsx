/* DiligencePage.jsx — React port of reference/00.aadmin/diligence.html.
   Verification worklist: one card per loan officer/client approval item. */
import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'
import { Empty } from './widgets.jsx'
import { Store } from './adminStore.js'
import { useAdminUI } from './AdminUI.jsx'
import { listLoanOfficers, patchLoanOfficerVerification } from './adminApi.js'

export default function DiligencePage() {
  const [, setTick] = useState(0)
  const refresh = () => setTick((t) => t + 1)
  const { toast } = useAdminUI()
  const [loading, setLoading] = useState(false)
  const [remoteConnected, setRemoteConnected] = useState(false)
  const [officers, setOfficers] = useState(() => [])

  useEffect(() => {
    let mounted = true

    async function load() {
      setLoading(true)
      try {
        const payload = await listLoanOfficers()
        const loaded = (payload.loan_officers || []).map((officer) => ({
          id: officer.id,
          userId: officer.user,
          name: officer.user_name || 'Unknown',
          email: officer.user_email || '',
          orgName: officer.company_name || officer.company || 'Unassigned',
          status: officer.verification_status || 'pending',
          note: officer.verification_note || '',
          verifications: [
            {
              id: `v-${officer.id}`,
              label: 'Loan officer verification',
              status:
                (officer.verification_status || 'pending') === 'approved'
                  ? 'verified'
                  : officer.verification_status || 'pending',
              note: officer.verification_note || '',
              at: officer.verified_at || '',
            },
          ],
        }))
        if (!mounted) return
        setRemoteConnected(true)
        setOfficers(loaded)
      } catch {
        if (!mounted) return
        setRemoteConnected(false)
        const clients = Store.clients().filter((c) =>
          c.verifications.some((v) => v.status !== 'verified'),
        )
        const fallback = clients.map((c) => ({
          id: c.id,
          userId: c.id,
          name: c.orgName,
          email: c.contact?.email || '',
          orgName: c.orgName,
          status: 'pending',
          note: '',
          verifications: c.verifications || [],
        }))
        setOfficers(fallback)
      } finally {
        if (mounted) setLoading(false)
      }
    }

    load()
    return () => {
      mounted = false
    }
  }, [])

  async function setV(officer, st) {
    const nextStatus = st === 'verified' ? 'approved' : 'rejected'
    if (remoteConnected) {
      try {
        await patchLoanOfficerVerification(officer.userId, {
          verification_status: nextStatus,
          verification_note: st === 'verified' ? 'Verified by Aurus-admin' : 'Rejected by Aurus-admin',
        })
        setOfficers((prev) =>
          prev.map((o) =>
            o.userId !== officer.userId
              ? o
              : {
                  ...o,
                  status: nextStatus,
                  verifications: o.verifications.map((v) => ({
                    ...v,
                    status: st,
                    at: 'just now',
                    note: v.note || (st === 'verified' ? 'Verified by Aurus-admin' : 'Rejected by Aurus-admin'),
                  })),
                },
          ),
        )
        toast(st === 'verified' ? 'Verified' : 'Rejected')
      } catch (err) {
        toast(err.message || 'Unable to update verification', true)
      }
      return
    }

    if (officer.verifications && officer.verifications.length) {
      Store.setVerification(
        officer.id,
        officer.verifications[0].id,
        st === 'verified' ? 'verified' : 'rejected',
        st === 'verified' ? 'Verified by Aurus-admin' : 'Rejected — resubmission needed',
      )
      const c = Store.clients().find((x) => x.id === officer.id)
      if (c && c.verifications && c.verifications.length) {
        const next = c.verifications.map((v) =>
          v.status === st ? v : { ...v, status: st, at: 'just now', note: st === 'verified' ? 'Verified by Aurus-admin' : 'Rejected — resubmission needed' },
        )
        setOfficers((prev) =>
          prev.map((x) => {
            if (x.id !== officer.id) return x
            return { ...x, verifications: next, status: st === 'verified' ? 'approved' : 'rejected' }
          }),
        )
      }
    } else {
      setOfficers((prev) =>
        prev.map((x) => (x.id === officer.id ? { ...x, status: nextStatus, verifications: x.verifications } : x)),
      )
    }
    refresh()
    toast(st === 'verified' ? 'Verified' : 'Rejected', st !== 'verified')
  }

  const actionable = remoteConnected
    ? officers.filter((o) => o.status !== 'approved')
    : officers

  return (
    <>
      <PageHead
        eyebrow="Client lifecycle"
        title="Due diligence"
        sub="Identity and business verification worklist. Loan officers can be approved or rejected from this panel."
      />

      {loading && <div className="adm-note" style={{ marginTop: 12 }}>Loading due diligence...</div>}

      {actionable.length === 0 ? (
        <Empty icon="shieldcheck" title="All clear" desc="Every queued user has cleared due diligence." />
      ) : (
        actionable.map((c) => (
          <Card
            key={c.id}
            title={c.orgName}
            style={{ marginBottom: 16 }}
            meta={<span className="adm-muted">{c.email || 'No email'}</span>}
          >
            {c.verifications.map((v) => {
              const stIcon =
                c.status === 'approved'
                  ? 'check'
                  : c.status === 'rejected'
                    ? 'x'
                    : 'upload'
              return (
                <div className="adm-vrow" key={v.id}>
                  <span className={'adm-vstate ' + (v.status === 'verified' ? 'verified' : v.status)}>
                    <Icon name={stIcon} size={14} />
                  </span>
                  <div className="adm-vmid">
                    <div className="nm">{c.name}</div>
                    <div className="nt">{v.label || 'Loan officer verification'} · {v.note || 'Awaiting verification'}</div>
                  </div>
                  <div className="adm-vact">
                    {c.status === 'approved' ? (
                      <span className="adm-muted">cleared {v.at || ''}</span>
                    ) : (
                      <>
                        <button className="dk-btn" onClick={() => setV(c, 'rejected')}>
                          Reject
                        </button>
                        <button
                          className="dk-btn primary"
                          onClick={() => setV(c, 'verified')}
                        >
                          Verify
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </Card>
        ))
      )}
    </>
  )
}
