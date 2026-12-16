import { useEffect, useState } from 'react'
import { supabase, upload } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtChange, metricSummary, useLoad } from '../lib/data'
import { METRICS } from '../lib/defaults'
import { enablePush, isInstalled, isIos, pushEnabled } from '../lib/push'
import { Avatar } from '../components/ui'

export default function Me() {
  const { profile, refresh } = useAuth()
  const p = profile!
  const { data: metrics } = useLoad(() => metricSummary(p.id))
  const [push, setPush] = useState(false)
  const [msg, setMsg] = useState('')
  const [pw, setPw] = useState('')
  useEffect(() => { pushEnabled().then(setPush) }, [])

  async function photo(f: File) {
    const path = await upload('avatars', p.id, f)
    await supabase.from('profiles').update({ avatar_path: path }).eq('id', p.id); refresh()
  }
  async function savePw(e: React.FormEvent) { e.preventDefault(); const { error } = await supabase.auth.updateUser({ password: pw }); setMsg(error ? error.message : 'Password changed 🤍'); setPw('') }

  return (
    <>
      <div className="row">
        <label style={{ cursor: 'pointer' }} aria-label="Change your photo"><Avatar name={p.full_name} path={p.avatar_path} size="lg" /><input type="file" accept="image/*" className="hide" onChange={(e) => e.target.files?.[0] && photo(e.target.files[0])} /></label>
        <div><h1 style={{ fontSize: 28 }}>{p.full_name}</h1><div className="small muted">{p.plan_name}</div></div>
      </div>

      <div className="card tight">
        <h2 style={{ marginBottom: 6 }}>Your progress</h2>
        {metrics && METRICS.filter((m) => metrics[m.key]).map((m) => {
          const s = metrics[m.key]
          return (
            <div key={m.key} className="row" style={{ padding: '10px 0', borderTop: '1px solid var(--rose)' }}>
              <span style={{ flex: 1 }}>{m.label}</span><b>{Number(s.last.value)} {m.unit}</b>
              <span style={{ width: 80, textAlign: 'right', color: 'var(--plum)', fontWeight: 600 }}>{s.all.length > 1 ? fmtChange(Number(s.first.value), Number(s.last.value), m.unit) : ''}</span>
            </div>
          )
        })}
        {metrics && Object.keys(metrics).length === 0 && <div className="small muted">Your numbers show up here after your first check-in.</div>}
      </div>

      <div className="card tight stack">
        <h2>Reminders</h2>
        {push ? <div className="notice">Notifications are on 🤍</div> : <>
          <p className="small" style={{ margin: 0 }}>Get a nudge when your check-in is due and when Sammie messages you.</p>
          {isIos() && !isInstalled() && <div className="notice small">On iPhone: tap the Share button, then <b>Add to Home Screen</b>. Open the app from your Home Screen, then come back here.</div>}
          <button className="btn ghost" onClick={async () => { const r = await enablePush(); if (r === 'ok') setPush(true); else setMsg(r) }}>Turn on reminders</button>
        </>}
      </div>

      <form className="card tight stack" onSubmit={savePw}>
        <h2>Change password</h2>
        <input aria-label="New password" type="password" minLength={8} placeholder="At least 8 characters" value={pw} onChange={(e) => setPw(e.target.value)} />
        <button className="btn ghost" disabled={pw.length < 8}>Save password</button>
      </form>
      {msg && <div className="notice">{msg}</div>}
      <button className="btn quiet" onClick={() => supabase.auth.signOut()}>Log out</button>
    </>
  )
}
