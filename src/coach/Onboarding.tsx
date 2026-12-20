import { useEffect, useState } from 'react'
import { agreementHtml, ONE_TO_ONE_AGREEMENT } from '../lib/agreement'
import { callFn, supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { nice } from '../lib/dates'
import { CLIENT_TAGS } from '../lib/defaults'
import type { CheckinForm, Invite, Package } from '../lib/types'
import { Empty, Loading, Modal } from '../components/ui'

const STATUS: Record<Invite['status'], [string, string]> = {
  sent: ['Waiting to pay', 'var(--beige)'],
  paid: ['Paid, setting up', 'var(--petal)'],
  set_up: ['All set up', 'var(--petal)'],
  cancelled: ['Cancelled', 'var(--blush)'],
  failed: ['Needs a look', 'var(--rose)'],
}

const ONE_TO_ONE: Partial<Package> = {
  name: '1:1 Coaching', description: 'Online coaching with Sammie', price_label: '$87.50 a week',
  tags: ['Online'], checkin_every: 2, first_checkin_days: 14,
  email_included: [
    'In depth 1:1 check-ins every 2 weeks, so we have the right data to align your protocol',
    'A fully individualised protocol, built just for you',
    'Nutrition: your macros, meal guidance and recipe books',
    'Training tailored to you',
    'Supplement suggestions and lifestyle recommendations',
    'Messaging with me in the app, including voice messages',
    'New resources as they are created',
    'Access to any challenges I run',
  ],
  email_terms: ['$87.50 a week, taken automatically', '12 week minimum', '30 days notice to cancel after that'],
  agreement: ONE_TO_ONE_AGREEMENT,
  welcome_message: "Hey lovely, welcome in! 🤎\n\nYour app is all set up. Start with your intake forms so I can get to know you, then have a look at the App Tutorials in your Library.\n\nYour first check-in is in 2 weeks, then every 2 weeks after that. Any questions, message me here.",
}

export default function Onboarding() {
  const { data, reload } = useLoad(async () => {
    const [p, i, f, g] = await Promise.all([
      supabase.from('packages').select('*').eq('archived', false).order('created_at'),
      supabase.from('invites').select('*').order('sent_at', { ascending: false }).limit(50),
      supabase.from('checkin_forms').select('*').order('created_at'),
      supabase.from('groups').select('id, name').eq('archived', false).order('created_at'),
    ])
    if (p.error) throw new Error(p.error.message)
    return { packages: (p.data ?? []) as Package[], invites: (i.data ?? []) as Invite[], forms: (f.data ?? []) as CheckinForm[], groups: (g.data ?? []) as { id: string; name: string }[] }
  })
  const [selId, setSelId] = useState('')
  const [inviting, setInviting] = useState(false)
  const [msg, setMsg] = useState('')
  const [viewing, setViewing] = useState<string | null>(null)
  if (!data) return <Loading />
  const sel = data.packages.find((p) => p.id === selId) ?? data.packages[0]

  async function create(preset?: Partial<Package>) {
    const { data: p, error } = await supabase.from('packages').insert(preset ?? { name: 'New package' }).select().single()
    if (error) { setMsg(error.message); return }
    setSelId(p.id); reload()
  }
  async function resend(i: Invite) {
    setMsg('')
    try { await callFn('send-invite', { resend_id: i.id }); setMsg(`Sent ${i.full_name} a fresh invite`); reload() } catch (e) { setMsg((e as Error).message) }
  }
  async function finish(i: Invite) {
    setMsg(`Checking Stripe for ${i.full_name}'s payment…`)
    try { await callFn('finish-invite', { id: i.id }); setMsg(`${i.full_name} is all set up 🎉`); reload() } catch (e) { setMsg((e as Error).message); reload() }
  }
  async function cancel(i: Invite) {
    await supabase.from('invites').update({ status: 'cancelled' }).eq('id', i.id); reload()
  }
  const pkgName = (id: string | null) => data.packages.find((p) => p.id === id)?.name ?? ''

  return (
    <div className="wrap">
      <div className="between">
        <div><p className="kicker">Onboarding</p><h1 style={{ marginTop: 6 }}>Client <em className="accent">packages</em></h1></div>
        <div className="row"><button className="btn ghost" onClick={() => create()}>+ New package</button><button className="btn" disabled={!data.packages.length} onClick={() => setInviting(true)}>Invite someone</button></div>
      </div>
      {msg && <div className="soft">{msg}</div>}

      <div className="card">
        <div className="between"><h2>Invites</h2><span className="small muted">Payment links last 14 days. Resend any time.</span></div>
        {data.invites.length === 0 ? <Empty>Nobody invited yet. Press Invite someone to send your first one.</Empty> : (
          <div className="list" style={{ marginTop: 8 }}>
            {data.invites.map((i) => (
              <div key={i.id} className="row" style={{ padding: '12px 0', flexWrap: 'wrap' }}>
                <span style={{ flex: '2 1 200px', minWidth: 0 }}><b>{i.full_name}</b><br /><span className="small muted">{i.email}</span></span>
                <span style={{ flex: '1 1 120px' }} className="small">{pkgName(i.package_id)}</span>
                <span style={{ flex: '1 1 120px' }} className="small muted">{i.paid_at ? `Paid ${nice(i.paid_at, { day: 'numeric', month: 'short' })}` : `Sent ${nice(i.sent_at, { day: 'numeric', month: 'short' })}`}</span>
                <span className="pill" style={{ background: STATUS[i.status][1], color: 'var(--ink)' }} title={i.error ?? undefined}>{STATUS[i.status][0]}</span>
                {(i.status === 'sent' || i.status === 'paid' || i.status === 'failed') && <span className="row" style={{ gap: 6 }}>
                  <button className="btn ghost sm" title="Already paid? Checks Stripe and sets them up" onClick={() => finish(i)}>Finish setup</button>
                  {i.status === 'sent' && <button className="btn ghost sm" onClick={() => resend(i)}>Resend</button>}
                  {i.status === 'sent' && <button className="btn ghost sm" onClick={() => cancel(i)}>Cancel</button>}
                </span>}
                {i.signed_at && <div className="small muted" style={{ flexBasis: '100%' }}>
                  Signed by {i.signed_name} on {nice(i.signed_at, { day: 'numeric', month: 'short', year: 'numeric' })}{i.share_consent ? ' · happy to share results' : ''}
                  {' · '}<button style={{ all: 'unset', cursor: 'pointer', color: 'var(--berry)', fontWeight: 600 }} onClick={() => setViewing(viewing === i.id ? null : i.id)}>{viewing === i.id ? 'Hide agreement' : 'View agreement'}</button>
                  {viewing === i.id && i.agreement_text && <div className="soft" style={{ marginTop: 8, color: 'var(--ink)' }} dangerouslySetInnerHTML={{ __html: agreementHtml(i.agreement_text) }} />}
                </div>}
                {i.error && <div className="error small" style={{ flexBasis: '100%' }}>{i.error}</div>}
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gap: 24, gridTemplateColumns: 'minmax(220px, 280px) minmax(0, 1fr)', alignItems: 'start' }} className="lib-grid">
        <div className="card tight">
          <p className="kicker" style={{ padding: '4px 4px 8px' }}>Packages</p>
          {data.packages.length === 0
            ? <div className="stack" style={{ padding: 8 }}><Empty>No packages yet</Empty><button className="btn quiet" onClick={() => create(ONE_TO_ONE)}>Start with 1:1 Coaching</button></div>
            : data.packages.map((p) => (
              <button key={p.id} className="item" style={p.id === sel?.id ? { background: 'var(--blush)', borderRadius: 14 } : undefined} onClick={() => setSelId(p.id)}>
                <span style={{ flex: 1, minWidth: 0 }}><b>{p.name}</b><br /><span className="small muted">{p.price_label || 'No price yet'}{p.stripe_price_id ? '' : ' · not linked to Stripe'}</span></span>
              </button>
            ))}
        </div>
        {sel && <PackageEditor key={sel.id} pkg={sel} forms={data.forms} groups={data.groups} onSaved={reload} />}
      </div>
      {inviting && <InviteModal packages={data.packages} onClose={() => setInviting(false)} onSent={(m) => { setInviting(false); setMsg(m); reload() }} />}
    </div>
  )
}

const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean)

function PackageEditor({ pkg, forms, groups, onSaved }: { pkg: Package; forms: CheckinForm[]; groups: { id: string; name: string }[]; onSaved: () => void }) {
  const [p, setP] = useState(pkg)
  const [included, setIncluded] = useState(pkg.email_included.join('\n'))
  const [terms, setTerms] = useState(pkg.email_terms.join('\n'))
  const [habits, setHabits] = useState(pkg.habits.join('\n'))
  const [msg, setMsg] = useState('')
  useEffect(() => setMsg(''), [p, included, terms, habits])
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const checkinForms = forms.filter((f) => f.kind !== 'intake')
  const intakeForms = forms.filter((f) => f.kind === 'intake')

  async function save() {
    const priceId = (p.stripe_price_id ?? '').trim()
    if (priceId && !priceId.startsWith('price_')) { setMsg('The Stripe Price ID starts with price_'); return }
    const { error } = await supabase.from('packages').update({
      name: p.name, description: p.description, price_label: p.price_label, stripe_price_id: priceId || null,
      tags: p.tags, group_ids: p.group_ids, checkin_every: p.checkin_every, first_checkin_days: p.first_checkin_days,
      checkin_form_id: p.checkin_form_id, intake_form_ids: p.intake_form_ids, habits: lines(habits),
      welcome_message: p.welcome_message, email_included: lines(included), email_terms: lines(terms),
      agreement: (p.agreement ?? '').trim() || null,
    }).eq('id', p.id)
    setMsg(error ? error.message : 'Saved'); onSaved()
  }
  async function archive() {
    await supabase.from('packages').update({ archived: true }).eq('id', p.id); onSaved()
  }

  return (
    <div className="stack">
      <div className="card stack">
        <label className="field">Package name<input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
        <label className="field">Short description<input value={p.description ?? ''} onChange={(e) => setP({ ...p, description: e.target.value })} /></label>
        <div className="grid" style={{ gap: 12 }}>
          <label className="field">Price, as clients see it<input value={p.price_label ?? ''} placeholder="$87.50 a week" onChange={(e) => setP({ ...p, price_label: e.target.value })} /></label>
          <label className="field">Stripe Price ID<input value={p.stripe_price_id ?? ''} placeholder="price_..." onChange={(e) => setP({ ...p, stripe_price_id: e.target.value })} /></label>
        </div>
        <p className="small muted" style={{ margin: 0 }}>Stripe charges what's set on that price. Make sure the price above says the same thing.</p>
      </div>

      <div className="card stack">
        <h2>When they pay, they automatically get</h2>
        <div className="field">Client tag
          <div className="chips">{CLIENT_TAGS.map((t) => <button key={t} type="button" className={`chip ${p.tags.includes(t) ? 'on' : ''}`} aria-pressed={p.tags.includes(t)} onClick={() => setP({ ...p, tags: toggle(p.tags, t) })}>{t}</button>)}</div>
        </div>
        <div className="field">Groups they join
          {groups.length === 0 ? <span className="small muted">No groups yet</span> : <div className="chips">{groups.map((g) => <button key={g.id} type="button" className={`chip ${p.group_ids.includes(g.id) ? 'on' : ''}`} aria-pressed={p.group_ids.includes(g.id)} onClick={() => setP({ ...p, group_ids: toggle(p.group_ids, g.id) })}>{g.name}</button>)}</div>}
        </div>
        <div className="field">Intake forms
          {intakeForms.length === 0 ? <span className="small muted">None yet. In Forms, tick "Intake form" on any form to use it here.</span> : <div className="chips">{intakeForms.map((f) => <button key={f.id} type="button" className={`chip ${p.intake_form_ids.includes(f.id) ? 'on' : ''}`} aria-pressed={p.intake_form_ids.includes(f.id)} onClick={() => setP({ ...p, intake_form_ids: toggle(p.intake_form_ids, f.id) })}>{f.title}</button>)}</div>}
        </div>
        <div className="grid" style={{ gap: 12 }}>
          <label className="field">Check-in form
            <select value={p.checkin_form_id ?? ''} onChange={(e) => setP({ ...p, checkin_form_id: e.target.value || null })}>
              <option value="">Your default form</option>
              {checkinForms.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
            </select>
          </label>
          <label className="field">How often
            <select value={p.checkin_every} onChange={(e) => setP({ ...p, checkin_every: Number(e.target.value) })}>
              <option value={1}>Every week</option><option value={2}>Every 2 weeks</option><option value={4}>Every 4 weeks</option>
            </select>
          </label>
          <label className="field">First check-in, days after joining<input type="number" min={1} max={60} value={p.first_checkin_days} onChange={(e) => setP({ ...p, first_checkin_days: Math.max(1, Math.min(60, Number(e.target.value) || 14)) })} /></label>
        </div>
        <label className="field">Habits, one per line<textarea rows={3} value={habits} onChange={(e) => setHabits(e.target.value)} placeholder="Take supplements" /></label>
        <label className="field">Welcome message, sent from you in their chat<textarea rows={5} value={p.welcome_message ?? ''} onChange={(e) => setP({ ...p, welcome_message: e.target.value })} /></label>
      </div>

      <div className="card stack">
        <h2>Invite email</h2>
        <label className="field">What's included, one per line<textarea rows={8} value={included} onChange={(e) => setIncluded(e.target.value)} /></label>
        <label className="field">Payment terms, one per line<textarea rows={3} value={terms} onChange={(e) => setTerms(e.target.value)} /></label>
      </div>

      <div className="card stack">
        <div className="between"><h2>Client agreement</h2><span className="small muted">Signed before they can pay</span></div>
        <p className="small muted" style={{ margin: 0 }}>Clients read this, tick "I've read and agree" and type their name before paying. They're emailed a signed copy, and so are you. Use ## for headings and - for bullet points. Leave it empty to skip this step.</p>
        <textarea rows={12} value={p.agreement ?? ''} onChange={(e) => setP({ ...p, agreement: e.target.value })} placeholder="Paste your agreement here" />
        {!p.agreement && <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setP({ ...p, agreement: ONE_TO_ONE_AGREEMENT })}>Use my 1:1 agreement</button>}
        {p.agreement && <details><summary className="small" style={{ cursor: 'pointer', fontWeight: 600 }}>Preview how clients see it</summary><div className="soft" style={{ marginTop: 8 }} dangerouslySetInnerHTML={{ __html: agreementHtml(p.agreement) }} /></details>}
        <p className="small muted" style={{ margin: 0 }}>People who already signed keep the wording they agreed to.</p>
      </div>

      <div className="row"><button className="btn" onClick={save}>Save package</button><button className="btn ghost" onClick={archive}>Archive</button><span style={{ color: 'var(--plum)', fontWeight: 600 }}>{msg}</span></div>
    </div>
  )
}

function InviteModal({ packages, onClose, onSent }: { packages: Package[]; onClose: () => void; onSent: (m: string) => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pkgId, setPkgId] = useState(packages[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const pkg = packages.find((p) => p.id === pkgId)
  const first = name.trim().split(' ')[0] || 'lovely'
  const price = (pkg?.price_label || '').match(/\$[\d.,]+/)?.[0]

  async function send(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try { await callFn('send-invite', { full_name: name, email, package_id: pkgId }); onSent(`Invite sent to ${name.trim()} 🤎`) } catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  return (
    <Modal title="Invite someone to join" onClose={onClose}>
      <form className="stack" onSubmit={send}>
        <p className="small muted" style={{ margin: 0 }}>They get your welcome email with the payment link. Once they pay, everything in the package is set up and their login arrives.</p>
        <label className="field">Name<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <div className="field">Package<div className="chips">{packages.map((p) => <button key={p.id} type="button" className={`chip ${p.id === pkgId ? 'on' : ''}`} aria-pressed={p.id === pkgId} onClick={() => setPkgId(p.id)}>{p.name}</button>)}</div></div>
        {pkg && (
          <div className="soft stack" style={{ gap: 8 }}>
            <span className="small muted">Email preview</span>
            <b>Hey {first}, I'm so happy you're joining me! 🤎</b>
            {pkg.email_included.length > 0 && <div>Here's what you've signed up for with <b>{pkg.name}</b>:<ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>{pkg.email_included.map((i) => <li key={i}>{i}</li>)}</ul></div>}
            {pkg.email_terms.length > 0 && <div style={{ background: '#fff', borderRadius: 12, padding: '10px 14px' }}><b>Payment</b>{pkg.email_terms.map((t) => <div key={t}>{t}</div>)}</div>}
            <div>{pkg.agreement ? 'Tap below to read and sign your coaching agreement, then make your first payment. Your app will be ready straight away.' : 'Tap below to make your first payment and your app will be ready straight away.'}</div>
            <span className="btn sm" style={{ alignSelf: 'flex-start', pointerEvents: 'none' }}>{pkg.agreement ? 'Read, sign and join' : price ? `Join and pay ${price}` : 'Join and pay'}</span>
            <div>Can't wait to get started,<br />Sammie</div>
          </div>
        )}
        {pkg && !pkg.stripe_price_id && <div className="error small">Add the Stripe Price ID to {pkg.name} before sending.</div>}
        {err && <div className="error">{err}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy || !pkg?.stripe_price_id}>{busy ? 'Sending…' : 'Send invite'}</button></div>
      </form>
    </Modal>
  )
}
