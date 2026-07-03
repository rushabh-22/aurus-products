/* PreferencesPage.jsx — React port of reference/00.aadmin/preferences.html.
   Device-local console preferences: rail collapse, landing screen, per-section
   default open/closed, plus reset actions. Persists via adminStore prefs. */
import { useState } from 'react'
import Card from './Card.jsx'
import PageHead from './PageHead.jsx'
import { Store, getPrefs, setPref } from './adminStore.js'
import { useAdminUI } from './AdminUI.jsx'

const SECTIONS = ['Overview', 'Client lifecycle', 'Product config', 'Platform', 'Settings']
const LANDINGS = [
  ['index.html', 'Command center'],
  ['queue.html', 'Provisioning queue'],
  ['clients.html', 'Clients'],
  ['billing.html', 'Billing & payments'],
]

function Switch({ on, onClick }) {
  return <span className={'adm-switch' + (on ? ' on' : '')} onClick={onClick} />
}

export default function PreferencesPage() {
  const [, setTick] = useState(0)
  const refresh = () => setTick((t) => t + 1)
  const { toast, confirm } = useAdminUI()

  const p = getPrefs()
  const secs = p.sections || {}

  function toggleRail() {
    setPref('railCollapsed', !getPrefs().railCollapsed)
    refresh()
  }
  function toggleSection(s) {
    const pr = getPrefs()
    pr.sections = pr.sections || {}
    pr.sections[s] = pr.sections[s] === false ? true : false
    setPref('sections', pr.sections)
    refresh()
  }
  function resetPrefs() {
    setPref('railCollapsed', false)
    setPref('sections', {})
    setPref('landing', 'index.html')
    refresh()
    toast('Preferences reset')
  }
  function resetData() {
    confirm(
      {
        title: 'Reset demo data',
        message: 'Restore all seeded clients, products and pricing? Your changes will be discarded.',
        confirmLabel: 'Reset data',
        danger: true,
      },
      () => {
        Store.reset()
        window.location.hash = '#/home'
        window.location.reload()
      },
    )
  }

  return (
    <>
      <PageHead
        eyebrow="Settings"
        title="Preferences"
        sub="Your console preferences are remembered on this device and applied every time you return."
      />

      <div className="adm-grid2">
        <div className="adm-stack">
          <Card title="Navigation">
            <div style={{ padding: '6px 16px' }}>
              <div className="adm-ackrow" style={{ paddingLeft: 0, paddingRight: 0 }}>
                <div className="adm-vmid">
                  <div className="nm">Collapse navigation on entry</div>
                  <div className="nt">Start with the rail collapsed to the icon strip.</div>
                </div>
                <Switch on={p.railCollapsed} onClick={toggleRail} />
              </div>
              <div
                className="adm-ackrow"
                style={{ paddingLeft: 0, paddingRight: 0, border: 'none' }}
              >
                <div className="adm-vmid">
                  <div className="nm">Default landing screen</div>
                  <div className="nt">Where the Aurus logo and home take you.</div>
                </div>
                <select
                  className="adm-input"
                  style={{ width: 200 }}
                  value={p.landing || 'index.html'}
                  onChange={(e) => {
                    setPref('landing', e.target.value)
                    refresh()
                    toast('Landing updated')
                  }}
                >
                  {LANDINGS.map((l) => (
                    <option key={l[0]} value={l[0]}>
                      {l[1]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </Card>

          <Card title="Section defaults">
            <div style={{ padding: '6px 16px' }}>
              {SECTIONS.map((s, i) => {
                const open = secs[s] !== false
                return (
                  <div
                    className="adm-ackrow"
                    key={s}
                    style={{
                      paddingLeft: 0,
                      paddingRight: 0,
                      ...(i === SECTIONS.length - 1 ? { border: 'none' } : {}),
                    }}
                  >
                    <div className="adm-vmid">
                      <div className="nm">{s}</div>
                      <div className="nt">{open ? 'Expanded by default' : 'Collapsed by default'}</div>
                    </div>
                    <Switch on={open} onClick={() => toggleSection(s)} />
                  </div>
                )
              })}
            </div>
          </Card>
        </div>

        <div className="adm-stack">
          <Card title="Reset">
            <div style={{ padding: '14px 16px', display: 'grid', gap: 12 }}>
              <div className="adm-note">
                Reset preferences returns the chrome to defaults (rail expanded, all sections open).
                Reset demo data restores the seeded clients, products and pricing.
              </div>
              <button className="dk-btn" onClick={resetPrefs}>
                Reset preferences
              </button>
              <button className="dk-btn" style={{ color: 'var(--red)' }} onClick={resetData}>
                Reset demo data
              </button>
            </div>
          </Card>

          <Card title="About">
            <div style={{ padding: '14px 16px' }}>
              <dl className="adm-kvlist">
                <dt>Console</dt>
                <dd>Aurus Product Admin</dd>
                <dt>Build</dt>
                <dd>v0.2 · gateway</dd>
                <dt>Storage</dt>
                <dd>this browser</dd>
              </dl>
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}
