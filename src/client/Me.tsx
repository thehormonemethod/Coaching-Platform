import { useEffect, useState } from 'react'
import { supabase, upload } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { metricSummary, useLoad } from '../lib/data'
import { ProgressChart } from '../components/ProgressChart'
import { enablePush, isInstalled, pushEnabled } from '../lib/push'
import InstallGuide from './InstallGuide'
import { viewAs } from '../lib/viewAs'
import { Avatar } from '../components/ui'

export default function Me() {
  const { profile, refresh } = useAuth()
  const p = profile!
  const { data: metrics } = useLoad(() => metricSummary(p.id))
  const [push, setPush] = useState(false)
  const [msg, setMsg] = useState('')
  const [guide, setGuide] = useState(false)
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
        {metrics && <ProgressChart compact metrics={metrics} empty="Your numbers show up here after your first check-in." />}
      </div>

      <div className="card tight stack">
        <h2>Reminders</h2>
        {viewAs ? <p className="small muted" style={{ margin: 0 }}>Whether reminders are on only shows on her own phone.</p> : push ? <div className="notice">Notifications are on 🤍</div> : <>
          <p className="small" style={{ margin: 0 }}>Get a nudge when your check-in is due and when Sammie messages you.</p>
          {!isInstalled() && <><div className="notice small">Pop the app on your Home Screen first, then open it from there and turn these on.</div><button className="btn ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setGuide(true)}>Show me how</button></>}
          {guide && <InstallGuide force onClose={() => setGuide(false)} />}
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
