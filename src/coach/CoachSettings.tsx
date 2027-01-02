import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { enablePush, pushEnabled } from '../lib/push'
import { ClaudeCard } from './ConnectClaude'

export default function CoachSettings() {
  const { profile, refresh } = useAuth()
  const [name, setName] = useState(profile?.full_name ?? '')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const [push, setPush] = useState(false)
  useEffect(() => { pushEnabled().then(setPush) }, [])
  async function saveName(e: React.FormEvent) { e.preventDefault(); await supabase.from('profiles').update({ full_name: name }).eq('id', profile!.id); await refresh(); setMsg('Saved') }
  async function savePw(e: React.FormEvent) { e.preventDefault(); const { error } = await supabase.auth.updateUser({ password: pw }); setMsg(error ? error.message : 'Password changed'); setPw('') }
  return (
    <div className="wrap" style={{ maxWidth: 700 }}>
      <h1>Settings</h1>
      <form className="card stack" onSubmit={saveName}><h2>Your name</h2><input aria-label="Your name" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn" style={{ alignSelf: 'flex-start' }}>Save</button></form>
      <div className="card stack"><h2>Notifications</h2><p style={{ margin: 0 }} className="small">Get a ping on this device when a client messages you or sends a check-in.</p>
        {push ? <div className="notice">On for this device 🤍</div> : <button className="btn ghost" style={{ alignSelf: 'flex-start' }} onClick={async () => { const r = await enablePush(); setPush(r === 'ok'); if (r !== 'ok') setMsg(r) }}>Turn on notifications</button>}
      </div>
      <ClaudeCard />
      <form className="card stack" onSubmit={savePw}><h2>Change password</h2><input aria-label="New password" type="password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} /><button className="btn" style={{ alignSelf: 'flex-start' }} disabled={pw.length < 8}>Change password</button></form>
      {msg && <div className="notice">{msg}</div>}
      <button className="btn ghost" style={{ alignSelf: 'flex-start' }} onClick={() => supabase.auth.signOut()}>Log out</button>
    </div>
  )
}
