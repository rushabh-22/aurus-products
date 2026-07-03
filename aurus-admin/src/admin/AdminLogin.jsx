import { useState } from 'react'
import Icon from './Icon.jsx'
import { loginAdmin } from './adminApi.js'

export default function AdminLogin({ onLogin }) {
  const [form, setForm] = useState({ identifier: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await loginAdmin(form.identifier, form.password)
      onLogin()
    } catch (err) {
      setError(err.message || 'Unable to sign in')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="adm-login-shell">
      <form className="adm-login-card" onSubmit={submit}>
        <div className="adm-login-mark">
          <Icon name="shield" size={24} />
        </div>
        <h1>Aurus Admin</h1>
        <p>Sign in with a platform admin account.</p>

        <div className="adm-field">
          <label className="adm-label">Email</label>
          <input
            className="adm-input"
            autoComplete="username"
            value={form.identifier}
            onChange={(event) => setForm({ ...form, identifier: event.target.value })}
          />
        </div>
        <div className="adm-field">
          <label className="adm-label">Password</label>
          <input
            className="adm-input"
            type="password"
            autoComplete="current-password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
          />
        </div>

        {error && <div className="adm-note warn">{error}</div>}

        <button className="dk-btn primary" type="submit" disabled={busy}>
          {busy ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}
