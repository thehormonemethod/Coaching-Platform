import { useState } from 'react'
import { callFn } from '../lib/supabase'
import { Modal } from '../components/ui'
import { ScheduleFields } from '../components/ScheduleFields'
import { CLIENT_TAGS } from '../lib/defaults'

function tempPassword() {
  const words = ['calm', 'glow', 'bloom', 'cocoa', 'rose', 'honey', 'sunny', 'petal', 'maple', 'velvet']
  const w = () => words[Math.floor(Math.random() * words.length)]
  return `${w()}-${w()}-${Math.floor(100 + Math.random() * 900)}`
}

export default function AddClient({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [f, setF] = useState({ full_name: '', email: '', plan_name: '', checkin_day: 0, checkin_every: 1, checkin_anchor: null as string | null, tags: [] as string[], password: tempPassword() })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)
  const [copied, setCopied] = useState(false)

  const invite = `Hey ${f.full_name.split(' ')[0]}! Your coaching app is ready 🤎\n\n1. Open ${location.origin} on your phone\n2. Log in with ${f.email}\n3. Password: ${f.password}\n\n4. Tap Share, then “Add to Home Screen” so it sits on your phone like an app, and open it from there\n5. Go to the Me tab and tap “Turn on reminders” so you hear from me when I reply to your check-ins\n\nYou can change your password in the Me tab too.`

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try { await callFn('create-client', f); setDone(true); onAdded() } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }

  if (done) return (
    <Modal title="Client added" onClose={onClose}>
      <p style={{ margin: 0 }}>Send {f.full_name.split(' ')[0]} this message however you like (text, email, DM):</p>
      <textarea readOnly value={invite} rows={9} />
      <div className="row">
        <button className="btn" onClick={() => { navigator.clipboard.writeText(invite); setCopied(true) }}>{copied ? 'Copied' : 'Copy message'}</button>
        <button className="btn ghost" onClick={onClose}>Done</button>
      </div>
    </Modal>
  )

  return (
    <Modal title="Add a client" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field">Full name<input required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></label>
        <label className="field">Email<input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label className="field">Plan or program name<input placeholder="e.g. Hormone Reset" value={f.plan_name} onChange={(e) => setF({ ...f, plan_name: e.target.value })} /></label>
        <div className="field" style={{ fontWeight: 600, fontSize: 15 }}>Tags
          <div className="chips" style={{ marginTop: 6 }}>{CLIENT_TAGS.map((t) => { const on = f.tags.includes(t); return <button type="button" key={t} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setF({ ...f, tags: on ? f.tags.filter((x) => x !== t) : [...f.tags, t] })}>{t}</button> })}</div>
        </div>
        <ScheduleFields value={f} onChange={(sch) => setF({ ...f, ...sch })} />
        <label className="field">Starting password<input required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        {err && <div className="error">{err}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Adding…' : 'Add client'}</button>
      </form>
    </Modal>
  )
}
