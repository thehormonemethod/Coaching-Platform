import { useState } from 'react'
import { configured, supabase } from '../lib/supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'login' | 'setup'>('login')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const joined = new URLSearchParams(window.location.search).has('joined')

  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    const res = mode === 'login'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } })
    if (res.error) setErr(res.error.message === 'Invalid login credentials' ? 'That email and password don’t match. Check with Sammie if you’re stuck.' : res.error.message)
    else if (mode === 'setup' && !res.data.session) setErr('Check your email to confirm, then log in here.')
    setBusy(false)
  }

  return (
    <div className="center-page">
      <form className="card stack" style={{ width: 'min(420px, 100%)', padding: 32 }} onSubmit={go}>
        <div style={{ textAlign: 'center' }}>
          <p className="kicker">The Hormone Method</p>
          <h1 style={{ marginTop: 10 }}>{mode === 'login' ? <>Welcome <em className="accent">back</em></> : <>Set up your <em className="accent">coach</em> login</>}</h1>
        </div>
        {!configured && <div className="notice small">This app isn't connected to its database yet.</div>}
        {joined && mode === 'login' && <div className="soft" style={{ background: 'var(--beige)' }}><b>Payment done, welcome in! 🤎</b><br />Check your email for the link to open your app. It can take a minute to arrive.</div>}
        {mode === 'setup' && <label className="field">Your name<input required value={name} onChange={(e) => setName(e.target.value)} /></label>}
        <label className="field">Email<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">Password<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {err && <div className="error">{err}</div>}
        <button className="btn block" disabled={busy}>{busy ? 'One sec…' : mode === 'login' ? 'Log in' : 'Create coach login'}</button>
        <button type="button" className="small" style={{ background: 'none', border: 0, color: 'var(--muted)', cursor: 'pointer' }} onClick={() => setMode(mode === 'login' ? 'setup' : 'login')}>
          {mode === 'login' ? 'First time setting up? (coach only)' : 'Back to log in'}
        </button>
      </form>
    </div>
  )
}
