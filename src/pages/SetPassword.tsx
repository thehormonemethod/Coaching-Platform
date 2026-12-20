import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

/** First time a new client opens the app from their welcome email: they choose a password. */
export default function SetPassword() {
  const { profile } = useAuth()
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    const { error } = await supabase.auth.updateUser({ password: pw, data: { needs_password: false } })
    if (error) setErr(error.message)
    setBusy(false)
  }
  const first = (profile?.full_name || '').split(' ')[0]
  return (
    <div className="center-page">
      <form className="card stack" style={{ width: 'min(420px, 100%)', padding: 32 }} onSubmit={save}>
        <div style={{ textAlign: 'center' }}>
          <p className="kicker">Welcome</p>
          <h1 style={{ marginTop: 10 }}>Hey {first || 'lovely'}, let's get you <em className="accent">set up</em></h1>
        </div>
        <p style={{ margin: 0 }}>Choose a password so you can log in any time.</p>
        <label className="field">New password<input type="password" autoComplete="new-password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        {err && <div className="error">{err}</div>}
        <button className="btn block" disabled={busy}>{busy ? 'One sec…' : 'Save and open my app'}</button>
      </form>
    </div>
  )
}
