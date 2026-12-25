import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { callFn, supabase } from '../lib/supabase'
import { Icon } from '../components/ui'
import type { CheckinForm, Package } from '../lib/types'

const STEPS = ['Details', 'Package', 'Welcome email', 'Overview']
const EVERY: Record<number, string> = { 1: 'Every week', 2: 'Every 2 weeks', 3: 'Every 3 weeks', 4: 'Every 4 weeks' }

/** Side panel for adding a client: name and email, a package, then either a payment link or straight in. */
export default function NewClient({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => void }) {
  const [step, setStep] = useState(0)
  const [packages, setPackages] = useState<Package[] | null>(null)
  const [forms, setForms] = useState<CheckinForm[]>([])
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([])
  const [f, setF] = useState({ first: '', last: '', email: '', pkgId: '', skip: false, quiet: false })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    Promise.all([
      supabase.from('packages').select('*').eq('archived', false).order('created_at'),
      supabase.from('checkin_forms').select('*').order('created_at'),
      supabase.from('groups').select('id, name').eq('archived', false),
    ]).then(([p, fm, g]) => {
      const list = (p.data ?? []) as Package[]
      setPackages(list); setForms((fm.data ?? []) as CheckinForm[]); setGroups(g.data ?? [])
      setF((x) => ({ ...x, pkgId: x.pkgId || list[0]?.id || '' }))
    })
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])

  const pkg = packages?.find((p) => p.id === f.pkgId)
  const name = `${f.first.trim()} ${f.last.trim()}`.trim()
  const first = f.first.trim() || 'lovely'
  const price = (pkg?.price_label || '').match(/\$[\d.,]+/)?.[0]
  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())
  const detailsOk = !!f.first.trim() && emailOk
  const canPay = !!pkg?.stripe_price_id
  const formName = (id: string | null) => forms.find((x) => x.id === id)?.title
  const checkinForm = pkg?.checkin_form_id ? formName(pkg.checkin_form_id) : forms.find((x) => x.is_default)?.title
  const intake = (pkg?.intake_form_ids ?? []).map(formName).filter(Boolean) as string[]
  const pkgGroups = (pkg?.group_ids ?? []).map((id) => groups.find((g) => g.id === id)?.name).filter(Boolean) as string[]

  function next() {
    setErr('')
    if (step === 0 && !detailsOk) { setErr('Add their first name and a valid email.'); return }
    if (step === 1 && !pkg) { setErr('Choose a package.'); return }
    if (step === 1 && !f.skip && !canPay) { setErr(`Add the Stripe Price ID to ${pkg!.name} first, or choose Skip payment.`); return }
    setStep(step + 1)
  }
  async function confirm() {
    setBusy(true); setErr('')
    try {
      await callFn('send-invite', { full_name: name, email: f.email.trim(), package_id: f.pkgId, skip_payment: f.skip, quiet: f.skip && f.quiet })
      onDone(f.skip ? (f.quiet ? `${name} is set up. Nothing has been sent yet. Send her welcome email from her Settings when you're ready 🤎` : `${name} is set up and their login is on its way 🤎`) : `Invite sent to ${name} 🤎`)
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }

  const row = (icon: string, label: string, value: string, sub: string | null, to: number) => (
    <div className="ov-row">
      <span className="ov-icon"><Icon name={icon} size={18} /></span>
      <span style={{ flex: 1, minWidth: 0 }}><span className="small muted">{label}</span><b style={{ display: 'block' }}>{value}</b>{sub && <span className="small muted">{sub}</span>}</span>
      <button className="linkbtn" onClick={() => setStep(to)}>Edit</button>
    </div>
  )

  return (
    <div className="panel-back" onClick={onClose}>
      <aside className="panel" role="dialog" aria-modal="true" aria-label="Add a client" onClick={(e) => e.stopPropagation()}>
        <div className="between"><h1 style={{ fontSize: 30 }}>Add a client</h1><button className="iconbtn" aria-label="Close" onClick={onClose}><Icon name="x" /></button></div>
        <div className="stepper">
          {STEPS.map((s, i) => (
            <button key={s} className={i === step ? 'on' : ''} disabled={i > step && !detailsOk} onClick={() => i < step && setStep(i)}><span>{i + 1}</span>{s}</button>
          ))}
        </div>

        <div className="panel-body">
          {step === 0 && <>
            <div><h2>Client</h2><p className="small muted" style={{ margin: '4px 0 0' }}>Just their name and email. They add their birthday, health history and goals on their onboarding form.</p></div>
            <div className="form-box">
              <div className="form-row"><span>Name</span><div className="row" style={{ flex: 1 }}><input autoFocus placeholder="First name" value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} /><input placeholder="Last name" value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} /></div></div>
              <div className="form-row"><span>Email</span><input type="email" placeholder="name@email.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
            </div>
          </>}

          {step === 1 && <>
            <div><h2>Package</h2><p className="small muted" style={{ margin: '4px 0 0' }}>Sets up their check-ins, forms, groups, habits and tags. <Link to="/onboarding" onClick={onClose}>Edit packages</Link></p></div>
            {packages && packages.length === 0 && <div className="soft">You don't have a package yet. <Link to="/onboarding" onClick={onClose}>Create one in Onboarding</Link>.</div>}
            <div className="stack" style={{ gap: 10 }}>
              {packages?.map((p) => (
                <button key={p.id} className={`pick ${p.id === f.pkgId ? 'on' : ''}`} onClick={() => setF({ ...f, pkgId: p.id })}>
                  <span className="dot-radio" />
                  <span style={{ flex: 1 }}><b>{p.name}</b><span className="small muted" style={{ display: 'block' }}>{[p.price_label, EVERY[p.checkin_every] ? `Check-ins ${EVERY[p.checkin_every].toLowerCase()}` : null].filter(Boolean).join(' · ')}</span></span>
                </button>
              ))}
            </div>
            <div><h2>How are they joining?</h2></div>
            <div className="stack" style={{ gap: 10 }}>
              <button className={`pick ${!f.skip ? 'on' : ''}`} onClick={() => setF({ ...f, skip: false })}>
                <span className="dot-radio" />
                <span style={{ flex: 1 }}><b>Send a payment link</b><span className="small muted" style={{ display: 'block' }}>{pkg?.agreement ? 'They sign your agreement and pay. Their app login arrives straight after.' : 'They pay, then their app login arrives straight after.'}</span></span>
              </button>
              <button className={`pick ${f.skip ? 'on' : ''}`} onClick={() => setF({ ...f, skip: true })}>
                <span className="dot-radio" />
                <span style={{ flex: 1 }}><b>Skip payment</b><span className="small muted" style={{ display: 'block' }}>For clients already paying you another way, like moving over from HubFit. Their login is emailed now.</span></span>
              </button>
            </div>
          </>}

          {step === 2 && pkg && <>
            <div><h2>Welcome email</h2><p className="small muted" style={{ margin: '4px 0 0' }}>{f.skip ? 'Sent as soon as you confirm, with a button to open the app and set a password.' : 'Sent when you confirm. Edit the wording in the package.'}</p></div>
            {f.skip && (
              <label className="row" style={{ gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="checkbox" checked={f.quiet} onChange={(e) => setF({ ...f, quiet: e.target.checked })} style={{ marginTop: 4 }} />
                <span><b>Don't send it yet</b><span className="small muted" style={{ display: 'block' }}>Set her up quietly so you can move her history across first. Send it later from her Settings.</span></span>
              </label>
            )}
            {f.skip ? (
              <div className="soft stack" style={{ gap: 8, opacity: f.quiet ? 0.5 : 1 }}>
                <span className="small muted">Subject: Your coaching app is ready 🤎</span>
                <b>You're in, {first}! 🤎</b>
                <div>Your coaching app is all set up.</div>
                <span className="btn sm" style={{ alignSelf: 'flex-start', pointerEvents: 'none' }}>Open my app</span>
                <div>You'll choose your password the first time you open it, then add the app to your home screen. Start with your intake forms so I can get to know you.</div>
                <div>Sammie</div>
              </div>
            ) : (
              <div className="soft stack" style={{ gap: 8 }}>
                <span className="small muted">Subject: Welcome to {pkg.name} 🤎</span>
                <b>Hey {first}, I'm so happy you're joining me! 🤎</b>
                {pkg.email_included.length > 0 && <div>Here's what you've signed up for with <b>{pkg.name}</b>:<ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>{pkg.email_included.map((i) => <li key={i}>{i}</li>)}</ul></div>}
                {pkg.email_terms.length > 0 && <div style={{ background: '#fff', borderRadius: 12, padding: '10px 14px' }}><b>Payment</b>{pkg.email_terms.map((t) => <div key={t}>{t}</div>)}</div>}
                <div>{pkg.agreement ? 'Tap below to read and sign your coaching agreement, then make your first payment. Your app will be ready straight away.' : 'Tap below to make your first payment and your app will be ready straight away.'}</div>
                <span className="btn sm" style={{ alignSelf: 'flex-start', pointerEvents: 'none' }}>{pkg.agreement ? 'Read, sign and join' : price ? `Join and pay ${price}` : 'Join and pay'}</span>
                <div>Can't wait to get started,<br />Sammie</div>
              </div>
            )}
          </>}

          {step === 3 && pkg && <>
            <div><h2>Check before you confirm</h2><p className="small muted" style={{ margin: '4px 0 0' }}>Nothing is sent until you do.</p></div>
            <div className="ov">
              {row('user', 'New client', name, f.email.trim(), 0)}
              {row('leaf', 'Package', pkg.name, [pkg.price_label, pkg.tags.length ? `Tags: ${pkg.tags.join(', ')}` : null].filter(Boolean).join(' · ') || null, 1)}
              {row('check', 'Forms and check-ins', `${checkinForm ?? 'Check-in'}, ${(EVERY[pkg.checkin_every] ?? 'every 2 weeks').toLowerCase()}`, intake.length ? `Starts with ${intake.join(', ')}` : `First check-in about ${pkg.first_checkin_days} days in`, 1)}
              {pkgGroups.length > 0 && row('users', 'Groups', pkgGroups.join(', '), null, 1)}
              {row('send', f.skip ? (f.quiet ? 'Welcome email (not sent yet) for' : 'Welcome email and login to') : 'Welcome email and payment link to', f.email.trim(), f.skip ? (f.quiet ? 'Skipping payment · send it from her Settings later' : 'Skipping payment') : pkg.agreement ? 'They sign your agreement, then pay' : 'They pay, then get their login', 2)}
            </div>
          </>}
          {err && <div className="error">{err}</div>}
        </div>

        <div className="panel-foot">
          {step > 0 && <button className="btn ghost" onClick={() => setStep(step - 1)}><Icon name="back" size={16} />Back</button>}
          {step < 3
            ? <button className="btn" onClick={next}>Next</button>
            : <button className="btn" disabled={busy} onClick={confirm}>{busy ? 'Saving…' : f.skip ? (f.quiet ? 'Add quietly' : 'Add client') : 'Send invite'}</button>}
        </div>
      </aside>
    </div>
  )
}
