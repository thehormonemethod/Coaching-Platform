import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { callFn, supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import { isoDay } from '../lib/dates'
import { callTime, minutesOf, timeOnly, type Call, type CallInvite } from '../lib/booking'
import { Loading } from '../components/ui'

interface Times { meet: 'google' | 'phone'; types: { id: string; name: string; minutes: number; about: string; starts: number[] }[] }

/** Her next call, on Home. Nothing shows until she has booked one. */
export function CallHomeCard() {
  const { profile } = useAuth()
  const { data } = useLoad(async () => (await supabase.from('calls').select('*').eq('client_id', profile!.id).eq('status', 'booked').gt('ends_at', new Date().toISOString()).order('starts_at').limit(1)).data as Call[] | null)
  const c = data?.[0]
  if (!c?.invite_id) return null
  return (
    <div className="card tight row">
      <span style={{ flex: 1 }}><p className="kicker">Your call with Sammie</p><b>{callTime(c.starts_at)}</b><span className="small muted" style={{ display: 'block' }}>{c.type_name}, {minutesOf(c)} min</span></span>
      <Link className="btn sm" to={`/call/${c.invite_id}`}>View</Link>
    </div>
  )
}

/** Book a call from an invite, then see, move or cancel it. Only opens from an invite Sammie sent. */
export default function CallPage() {
  const { invite = '' } = useParams()
  const nav = useNavigate()
  const [moving, setMoving] = useState(false)
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const { data, error, reload } = useLoad(async () => {
    const [i, c] = await Promise.all([supabase.from('call_invites').select('*').eq('id', invite).maybeSingle(), supabase.from('calls').select('*').eq('invite_id', invite).eq('status', 'booked').maybeSingle()])
    if (i.error || c.error) throw new Error('This didn\'t load. Check your connection and try again.')
    return { invite: i.data as CallInvite | null, call: c.data as Call | null }
  }, [invite])
  const back = <Link to="/chat" className="small" style={{ fontWeight: 600, color: 'var(--berry)', textDecoration: 'none' }}>‹ Chat</Link>
  if (error) return <>{back}<div className="card error">{error}</div></>
  if (!data) return <Loading />
  const c = data.call
  if (!data.invite || (!c && data.invite.status === 'closed')) return <>{back}<div className="card">This invite has closed. Message Sammie if you still need a call.</div></>
  if (!c || moving) return <>{moving ? <button className="linkbtn small" style={{ alignSelf: 'flex-start', padding: 0 }} onClick={() => setMoving(false)}>‹ Keep my time</button> : back}<PickTime invite={invite} call={c} onDone={() => { setMoving(false); reload() }} /></>

  const over = Date.parse(c.ends_at) < Date.now(), started = Date.parse(c.starts_at) < Date.now()
  async function cancel() {
    if (!ask) return setAsk(true)
    setBusy(true); setErr('')
    try { await callFn('calls', { action: 'cancel', call_id: c!.id }); nav('/chat') } catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  return (
    <>
      {back}
      <h1 style={{ fontSize: 34 }}>{over ? <>Your <em className="accent">call</em></> : <>You're <em className="accent">booked in</em></>}</h1>
      <div className="hero" style={{ background: 'var(--plum)', gap: 4, padding: 20 }}>
        <span className="sub">{c.type_name} with Sammie, {minutesOf(c)} min</span>
        <span style={{ fontFamily: 'var(--serif)', fontSize: 25, lineHeight: 1.25 }}>{callTime(c.starts_at, { long: true })}</span>
        {!over && (c.meet === 'phone' ? <span style={{ marginTop: 8 }}>Sammie will ring you.</span> : c.meet_url ? <a className="btn" style={{ background: '#fff', color: 'var(--plum)', marginTop: 14 }} href={c.meet_url} target="_blank" rel="noreferrer">Join video call</a> : <span style={{ marginTop: 8 }}>The video link is in your email invite.</span>)}
      </div>
      {!over && <div className="card tight stack" style={{ gap: 10 }}>{c.meet === 'google' && <span>A calendar invite is on its way to your email.</span>}<span>We'll remind you the day before and just before it starts.</span></div>}
      {!started && <><button className="btn quiet block" onClick={() => { setAsk(false); setMoving(true) }}>Change the time</button>
        <button className="linkbtn" style={{ minHeight: 44 }} disabled={busy} onClick={cancel}>{busy ? 'Cancelling…' : ask ? 'Yes, cancel my call' : 'Cancel this call'}</button></>}
      {err && <div className="error" role="alert">{err}</div>}
    </>
  )
}

function PickTime({ invite, call, onDone }: { invite: string; call: Call | null; onDone: () => void }) {
  const [times, setTimes] = useState<Times | null>(null)
  const [type, setType] = useState('')
  const [day, setDay] = useState('')
  const [start, setStart] = useState(0)
  const [note, setNote] = useState(call?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const load = () => callFn<Times>('calls', { action: 'times', invite_id: invite }).then((t) => {
    setTimes(t)
    setType((now) => now || (t.types.find((x) => x.name === call?.type_name) ?? t.types[t.types.length - 1])?.id || '')
  }).catch((e) => setErr((e as Error).message))
  useEffect(() => { load() }, [invite]) // eslint-disable-line react-hooks/exhaustive-deps
  const t = times?.types.find((x) => x.id === type)
  const days = useMemo(() => { const m = new Map<string, number[]>(); for (const s of t?.starts ?? []) { const k = isoDay(new Date(s)); m.set(k, [...(m.get(k) ?? []), s]) } return m }, [t])
  if (!times) return err ? <div className="card error" role="alert">{err}</div> : <Loading />
  const on = days.has(day) ? day : [...days.keys()][0] ?? ''
  const picked = t?.starts.includes(start) && isoDay(new Date(start)) === on ? start : 0
  async function book() {
    setBusy(true); setErr('')
    try { await callFn('calls', { action: 'book', invite_id: invite, type, start: picked, note }); onDone() } catch (e) { setErr((e as Error).message); setStart(0); setBusy(false); load() }
  }
  return (
    <>
      <h1 style={{ fontSize: 34 }}>{call ? 'Move your' : 'Book a'} <em className="accent">call</em></h1>
      <div className="stack" style={{ gap: 8 }}>{times.types.map((x) => (
        <button key={x.id} className={'pick' + (x.id === type ? ' on' : '')} aria-pressed={x.id === type} onClick={() => { setType(x.id); setStart(0) }}>
          <span style={{ flex: 1 }}><b>{x.name}</b>{x.about && <span className="small muted" style={{ display: 'block' }}>{x.about}</span>}</span><b className="small" style={{ color: 'var(--berry)', whiteSpace: 'nowrap' }}>{x.minutes} min</b>
        </button>
      ))}</div>
      <div className="card tight">
        <h2>Pick a day</h2>
        {days.size === 0 ? <p className="muted" style={{ margin: '12px 0 0' }}>There are no free times right now. Message Sammie and she'll sort one out with you.</p> : <>
          <div className="call-days">{[...days.keys()].map((k) => { const d = new Date(k + 'T12:00:00'); const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-AU', o); return <button key={k} aria-pressed={k === on} aria-label={f({ weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => { setDay(k); setStart(0) }}><span>{f({ weekday: 'short' })}</span><b>{d.getDate()}</b><span>{f({ month: 'short' })}</span></button> })}</div>
          <div className="call-times">{(days.get(on) ?? []).map((s) => <button key={s} aria-pressed={s === picked} onClick={() => setStart(s)}>{timeOnly(s)}</button>)}</div>
          <p className="muted" style={{ margin: '12px 0 0', fontSize: 13 }}>Times are in your local time.</p>
        </>}
      </div>
      {picked > 0 && <>
        <label className="field">What would you like to talk about?<textarea rows={3} maxLength={1000} placeholder="Optional, helps Sammie prepare" value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <button className="btn block" disabled={busy} onClick={book}>{busy ? 'Booking…' : `${call ? 'Move to' : 'Book'} ${callTime(new Date(picked).toISOString())}`}</button>
      </>}
      {err && <div className="error" role="alert">{err}</div>}
    </>
  )
}
