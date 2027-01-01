import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { callFn, supabase } from '../lib/supabase'
import { getClients, useLoad } from '../lib/data'
import { useAuth } from '../lib/auth'
import { isoDay } from '../lib/dates'
import { callTime, clock, minutesOf, timeOnly, wall, withDefaults, type BookingSettings as Settings, type Call, type CallInvite } from '../lib/booking'
import type { Profile } from '../lib/types'
import { Icon, Loading } from '../components/ui'
import BookingSettings from './BookingSettings'

interface GEvent { id: string; cal: string; title: string; start: string; end: string; allDay: boolean }
interface GCal { id: string; name: string; colour: string; primary: boolean; on: boolean }
interface Google { ready: boolean; connected: boolean; reconnect?: boolean; calendars: GCal[]; events: GEvent[] }
type Mode = 'Day' | 'Week' | 'Month'

const DN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const at = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const monday = (d: Date) => at(d, -((d.getDay() + 6) % 7))
const grid = (month: Date) => { const s = monday(new Date(month.getFullYear(), month.getMonth(), 1)); return Array.from({ length: 42 }, (_, i) => at(s, i)) }
const monthKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`
const mins = (d: Date) => d.getHours() * 60 + d.getMinutes()

const BACK: Record<string, string> = {
  connected: 'Google Calendar is connected 🤎', cancelled: 'Google Calendar wasn\'t connected.', expired: 'That took a little too long. Press Connect Google again.',
  boxes: 'Google needs every box ticked so bookings can avoid your plans. Press Connect Google again and tick them all.', error: 'Google Calendar didn\'t connect. Please try again.',
}

/** Something drawn on the time grid: an event clipped to one day, with its place when several overlap. */
interface Block { key: string; from: number; to: number; title: string; colour: string; call?: Call; lane: number; lanes: number; start: Date }

function layOut(blocks: Omit<Block, 'lane' | 'lanes'>[]): Block[] {
  const out: Block[] = []
  let group: Block[] = [], until = -1
  const close = () => { const n = Math.max(0, ...group.map((b) => b.lane)) + 1; group.forEach((b) => { b.lanes = n }); group = [] }
  for (const b of [...blocks].sort((a, c) => a.from - c.from || c.to - a.to)) {
    if (b.from >= until) { close(); until = -1 }
    let lane = 0
    while (group.some((g) => g.lane === lane && g.to > b.from)) lane++
    const x = { ...b, lane, lanes: 1 }
    group.push(x); out.push(x); until = Math.max(until, b.to)
  }
  close()
  return out
}

export default function CalendarPage() {
  const { profile } = useAuth()
  const me = profile!.id
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<'Calendar' | 'Booking settings'>('Calendar')
  const [mode, setMode] = useState<Mode>(() => (window.innerWidth < 760 ? 'Day' : 'Week'))
  const [day, setDay] = useState(() => at(new Date(), 0))
  const [month, setMonth] = useState(() => at(new Date(), 0))
  const [google, setGoogle] = useState<Record<string, Google>>({})
  const [gErr, setGErr] = useState('')
  const [showCalls, setShowCalls] = useState(true)
  const [sel, setSel] = useState('')
  const [inviting, setInviting] = useState(params.has('invite'))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t) }, [])

  const back = params.get('google')
  useEffect(() => { if (back) { setNote(BACK[back] ?? BACK.error); setParams({}, { replace: true }) } }, [back, setParams])

  const { data, error, reload } = useLoad(async () => {
    const [clients, s, calls, invites] = await Promise.all([
      getClients(true),
      supabase.from('booking_settings').select('*').eq('coach_id', me).maybeSingle(),
      supabase.from('calls').select('*').eq('status', 'booked').order('starts_at').gte('starts_at', new Date(Date.now() - 400 * 86400000).toISOString()),
      supabase.from('call_invites').select('*').eq('status', 'open').order('created_at', { ascending: false }),
    ])
    const bad = s.error ?? calls.error ?? invites.error
    if (bad) throw new Error(bad.code === 'PGRST205' || bad.code === '42P01' ? 'setup' : bad.message)
    return { clients, settings: withDefaults(s.data as Partial<Settings> | null), calls: (calls.data ?? []) as Call[], invites: (invites.data ?? []) as CallInvite[] }
  }, [me])

  const loadGoogle = useCallback(async (m: Date) => {
    const days = grid(m)
    try {
      const g = await callFn<Google>('calls', { action: 'calendar', from: days[0].getTime(), to: at(days[41], 1).getTime() })
      setGoogle((all) => ({ ...all, [monthKey(m)]: g })); setGErr('')
    } catch (e) { setGErr((e as Error).message) }
  }, [])
  const dayMonth = monthKey(day), miniMonth = monthKey(month)
  useEffect(() => { loadGoogle(day).then(reload) }, [dayMonth, loadGoogle, reload]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (miniMonth !== dayMonth) loadGoogle(month) }, [miniMonth]) // eslint-disable-line react-hooks/exhaustive-deps

  const names = useMemo(() => Object.fromEntries((data?.clients ?? []).map((c) => [c.id, c])) as Record<string, Profile>, [data])

  if (error === 'setup') return <div className="wrap"><h1>Calendar</h1><div className="card">The calendar needs its database update first. Paste <b>019_calls.sql</b> into the Supabase SQL editor, press Run, then refresh this page.</div></div>
  if (error) return <div className="wrap"><h1>Calendar</h1><div className="card error">{error}</div></div>
  if (!data) return <Loading />

  const g = google[dayMonth] ?? Object.values(google)[0]
  const colour = Object.fromEntries((g?.calendars ?? []).map((c) => [c.id, c.colour]))
  const calls = data.calls
  const upcoming = calls.filter((c) => Date.parse(c.ends_at) > now.getTime())
  const view = mode === 'Day' ? [day] : mode === 'Week' ? Array.from({ length: 7 }, (_, i) => at(monday(day), i)) : grid(day).slice(0, grid(day)[35].getMonth() === day.getMonth() ? 42 : 35)
  const today = isoDay(now)
  const nameOf = (c: Call) => names[c.client_id]?.full_name ?? 'Client'

  const span = (e: GEvent) => (e.allDay ? [new Date(e.start + 'T00:00:00'), new Date(e.end + 'T00:00:00')] : [new Date(e.start), new Date(e.end)]) as [Date, Date]
  const on = (events: GEvent[], d: Date) => events.filter((e) => { const [s, f] = span(e); return s < at(d, 1) && (f > d || (s >= d && +s === +f)) })
  const callsOn = (d: Date) => (showCalls ? calls.filter((c) => isoDay(new Date(c.starts_at)) === isoDay(d)) : [])
  const isAll = (e: GEvent) => e.allDay || +span(e)[1] - +span(e)[0] >= 86400000
  const events = google[dayMonth]?.events ?? []
  const inView = events.filter((e) => view.some((d) => on([e], d).length))
  const total = inView.length + view.reduce((n, d) => n + callsOn(d).length, 0)

  const blocksOn = (d: Date) => layOut([
    ...on(events, d).filter((e) => !isAll(e)).map((e) => { const [s, f] = span(e); return { key: e.cal + e.id, from: s < d ? 0 : mins(s), to: f >= at(d, 1) ? 1440 : Math.max(mins(f), (s < d ? 0 : mins(s)) + 20), title: e.title, colour: colour[e.cal] ?? '#8A828C', start: s } }),
    ...callsOn(d).map((c) => { const s = new Date(c.starts_at); return { key: c.id, from: mins(s), to: mins(s) + minutesOf(c), title: nameOf(c), colour: '#7E6478', call: c, start: s } }),
  ])

  function go(d: Date, m = mode) { setDay(d); setMonth(d); setMode(m); setSel('') }
  function step(n: number) { go(mode === 'Month' ? new Date(day.getFullYear(), day.getMonth() + n, 1) : at(day, mode === 'Week' ? 7 * n : n)) }
  async function run(f: () => Promise<unknown>, done = '') {
    setBusy(true); setNote('')
    try { await f(); if (done) setNote(done) } catch (e) { setNote((e as Error).message) } finally { setBusy(false) }
  }
  const connect = () => run(async () => { const { url } = await callFn<{ url: string }>('calls', { action: 'connect' }); window.location.assign(url) })
  const disconnect = () => run(async () => { await callFn('calls', { action: 'disconnect' }); setGoogle({}); await loadGoogle(day) }, 'Google Calendar is disconnected.')
  const tick = (c: GCal) => run(async () => {
    setGoogle((all) => Object.fromEntries(Object.entries(all).map(([k, v]) => [k, { ...v, calendars: v.calendars.map((x) => (x.id === c.id ? { ...x, on: !c.on } : x)) }])))
    await callFn('calls', { action: 'show', calendar: c.id, on: !c.on }); await Promise.all([loadGoogle(day), ...(miniMonth !== dayMonth ? [loadGoogle(month)] : [])])
  })
  const cancelCall = (c: Call) => run(async () => { await callFn('calls', { action: 'cancel', call_id: c.id }); setSel(''); reload() }, `Cancelled. ${nameOf(c).split(' ')[0]} has been told.`)
  const withdraw = (i: CallInvite) => run(async () => { await callFn('calls', { action: 'withdraw', invite_id: i.id }); reload() }, 'Invite withdrawn.')

  const range = mode === 'Month' ? day.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })
    : mode === 'Day' ? day.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })
    : (() => { const [a, b] = [view[0], view[6]]; const mo = (d: Date) => d.toLocaleDateString('en-AU', { month: 'long' }); return a.getMonth() === b.getMonth() ? `${a.getDate()} to ${b.getDate()} ${mo(b)}` : `${a.getDate()} ${mo(a)} to ${b.getDate()} ${mo(b)}` })()
  const mini = grid(month), miniEvents = google[miniMonth]?.events ?? []
  const connected = g?.connected

  return (
    <div className="cal">
      <header className="cal-top">
        <h1>Calendar</h1>
        <div className="seg">{(['Calendar', 'Booking settings'] as const).map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
        <button className="btn sm" style={{ marginLeft: 'auto' }} aria-expanded={inviting} onClick={() => setInviting(!inviting)}>Invite a client to book</button>
      </header>
      {note && <div className="cal-note" role="status"><span>{note}</span><button className="cal-sq" aria-label="Close" onClick={() => setNote('')}><Icon name="x" size={16} /></button></div>}
      {inviting && <Invite clients={data.clients.filter((c) => c.status === 'active')} preset={params.get('invite') ?? ''} onSent={(n) => { setInviting(false); setNote(`Invite sent to ${n} 🤎`); reload() }} />}

      {tab === 'Booking settings' ? <BookingSettings coachId={me} initial={data.settings} connected={!!connected} onSaved={reload} /> : (
        <div className="cal-body">
          <aside className="cal-side">
            <div>
              <div className="between"><b>{month.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })}</b><span style={{ display: 'flex' }}>
                <button className="cal-sq" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><Icon name="back" size={16} /></button>
                <button className="cal-sq" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><Icon name="next" size={16} /></button>
              </span></div>
              <div className="mini mini-head">{DN.map((d) => <span key={d}>{d[0]}</span>)}</div>
              {[0, 1, 2, 3, 4, 5].map((w) => mini.slice(w * 7, w * 7 + 7)).filter((w, i) => i < 5 || w[0].getMonth() === month.getMonth()).map((w) => (
                <div key={+w[0]} className={'mini' + (mode === 'Week' && isoDay(w[0]) === isoDay(monday(day)) ? ' on' : '')}>
                  {w.map((d) => {
                    const k = isoDay(d), some = callsOn(d).length > 0 || on(miniEvents, d).length > 0
                    return <button key={k} className={[d.getMonth() !== month.getMonth() && 'out', k === today && 'today', mode === 'Day' && k === isoDay(day) && 'sel'].filter(Boolean).join(' ')} aria-label={d.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => go(d, mode === 'Month' ? 'Day' : mode)}>{d.getDate()}<i className={some ? 'busy' : ''} /></button>
                  })}
                </div>
              ))}
            </div>
            <div>
              <div className="cal-label">Calendars</div>
              <Tick on={showCalls} colour="#7E6478" name="Booked calls" sub="From your invites" n={view.reduce((n, d) => n + calls.filter((c) => isoDay(new Date(c.starts_at)) === isoDay(d)).length, 0)} onClick={() => setShowCalls(!showCalls)} />
              {(g?.calendars ?? []).map((c) => <Tick key={c.id} on={c.on} colour={c.colour} name={c.name} sub="Google Calendar" n={inView.filter((e) => e.cal === c.id).length} disabled={busy} onClick={() => tick(c)} />)}
              {connected && <p className="cal-hint">Ticked calendars show here, and clients can't book over them.</p>}
              {g && !connected && (g.ready
                ? <p className="cal-hint">{g.reconnect ? 'Google has signed out. Press Connect Google again so clients can\'t book over your plans.' : 'Press Connect Google once, so clients can\'t book over your plans.'}</p>
                : <p className="cal-hint">Google isn't set up here yet. Once its two keys are in Netlify and the site has been redeployed, a Connect Google button shows at the top.</p>)}
              {gErr && <p className="cal-hint error">{gErr} <button className="linkbtn small" onClick={() => loadGoogle(day)}>Try again</button></p>}
            </div>
            <div>
              <div className="cal-label">Booked calls</div>
              {upcoming.map((c) => <button key={c.id} className="cal-row" onClick={() => { go(at(new Date(c.starts_at), 0), mode === 'Month' ? 'Week' : mode); setShowCalls(true); setSel(c.id) }}><b>{nameOf(c)}</b><span>{callTime(c.starts_at)}</span></button>)}
              {upcoming.length === 0 && <p className="cal-hint">No calls booked.</p>}
            </div>
            {data.invites.length > 0 && <div>
              <div className="cal-label">Waiting to book</div>
              {data.invites.map((i) => <div key={i.id} className="cal-row"><b>{names[i.client_id]?.full_name ?? 'Client'}</b><button className="linkbtn small" style={{ padding: 0 }} disabled={busy} onClick={() => withdraw(i)}>Withdraw invite</button></div>)}
            </div>}
          </aside>

          <section className="cal-main">
            <div className="cal-bar">
              <span style={{ display: 'flex' }}><button className="cal-sq" aria-label="Previous" onClick={() => step(-1)}><Icon name="back" size={18} /></button><button className="cal-sq" aria-label="Next" onClick={() => step(1)}><Icon name="next" size={18} /></button></span>
              <button className="cal-btn" onClick={() => go(at(new Date(), 0))}>Today</button>
              <span style={{ lineHeight: 1.25 }}><span className="muted" style={{ display: 'block', fontSize: 12 }}>{google[dayMonth] || gErr ? `${total} ${total === 1 ? 'event' : 'events'}` : 'Loading…'}</span><b style={{ fontSize: 18 }}>{range}</b></span>
              <div className="cal-right">
                <div className="seg">{(['Day', 'Week', 'Month'] as const).map((m) => <button key={m} aria-pressed={mode === m} onClick={() => { setMode(m); setSel('') }}>{m}</button>)}</div>
                {connected && <GoogleMenu busy={busy} onDisconnect={disconnect} />}
                {g && !connected && g.ready && <button className="btn sm" disabled={busy} onClick={connect}>Connect Google</button>}
              </div>
            </div>
            {mode === 'Month' ? (
              <div className="cal-scroll"><div className="cal-month-wrap">
                <div className="cal-month-head">{DN.map((d) => <span key={d}>{d}</span>)}</div>
                <div className="cal-month">{view.map((d) => {
                  const items = [...on(events, d).map((e) => ({ k: e.cal + e.id, t: e.title, c: colour[e.cal] ?? '#8A828C', call: false, s: isAll(e) ? 0 : +span(e)[0] })), ...callsOn(d).map((c) => ({ k: c.id, t: `${timeOnly(Date.parse(c.starts_at))} ${nameOf(c)}`, c: '#7E6478', call: true, s: Date.parse(c.starts_at) }))].sort((a, b) => a.s - b.s)
                  return <button key={+d} className={d.getMonth() !== day.getMonth() ? 'out' : ''} aria-label={d.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => go(d, 'Day')}>
                    <span className={'cal-n' + (isoDay(d) === today ? ' today' : '')}>{d.getDate()}</span>
                    {items.slice(0, 4).map((i) => <span key={i.k} className="cal-pill" style={i.call ? { background: i.c, color: '#fff' } : tint(i.c)}>{i.t}</span>)}
                    {items.length > 4 && <span className="muted" style={{ fontSize: 12 }}>{items.length - 4} more</span>}
                  </button>
                })}</div>
              </div></div>
            ) : (
              <TimeGrid days={view} now={now} settings={data.settings} blocksOn={blocksOn} allOn={(d) => on(events, d).filter(isAll).map((e) => ({ key: e.cal + e.id, title: e.title, colour: colour[e.cal] ?? '#8A828C' }))} sel={sel} onSel={setSel}
                card={(c) => <CallCard call={c} client={names[c.client_id]} busy={busy} onClose={() => setSel('')} onCancel={() => cancelCall(c)} />} />
            )}
          </section>
        </div>
      )}
    </div>
  )
}

/** A pale version of a Google calendar's own colour, so dark text stays readable on it. */
const tint = (c: string) => ({ background: `color-mix(in srgb, ${c} 20%, #fff)`, color: 'var(--plum)' })

function Tick({ on, colour, name, sub, n, disabled, onClick }: { on: boolean; colour: string; name: string; sub: string; n: number; disabled?: boolean; onClick: () => void }) {
  return (
    <button role="checkbox" aria-checked={on} aria-label={name} className="cal-tick" disabled={disabled} onClick={onClick}>
      <span className="cal-box" style={{ borderColor: colour, background: on ? colour : '#fff' }}>{on && <Icon name="tick" size={14} />}</span>
      <span style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}><b>{name}</b><span>{sub}</span></span><span>{on ? n : ''}</span>
    </button>
  )
}

function GoogleMenu({ busy, onDisconnect }: { busy: boolean; onDisconnect: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ position: 'relative' }}>
      <button className="cal-btn" aria-expanded={open} onClick={() => setOpen(!open)}><i className="cal-dot" />Google</button>
      {open && <div className="cal-pop" style={{ right: 0, top: 'calc(100% + 6px)', width: 250 }}><span style={{ fontSize: 14 }}>Google Calendar is connected. Booked calls go into it for you.</span><button className="btn ghost sm" disabled={busy} onClick={() => { setOpen(false); onDisconnect() }}>Disconnect</button></div>}
    </div>
  )
}

function TimeGrid({ days, now, settings, blocksOn, allOn, sel, onSel, card }: { days: Date[]; now: Date; settings: Settings; blocksOn: (d: Date) => Block[]; allOn: (d: Date) => { key: string; title: string; colour: string }[]; sel: string; onSel: (id: string) => void; card: (c: Call) => React.ReactNode }) {
  const cols = days.map((d) => ({ d, blocks: blocksOn(d), all: allOn(d) }))
  const every = cols.flatMap((c) => c.blocks)
  // 6am to 9pm, stretched when something falls outside it
  const first = Math.min(6, ...every.map((b) => Math.floor(b.from / 60))), last = Math.max(21, ...every.map((b) => Math.ceil(b.to / 60)))
  const top = (m: number) => `${((m - first * 60) / ((last - first) * 60)) * 100}%`
  const size = (m: number) => `${(m / ((last - first) * 60)) * 100}%`
  const columns = `58px repeat(${days.length}, minmax(0, 1fr))`
  const nowM = mins(now), hasNow = days.some((d) => isoDay(d) === isoDay(now)) && nowM >= first * 60 && nowM <= last * 60
  /** The hours she takes calls, in the time on this device */
  const open = (d: Date) => {
    const w = wall(at(d, 0).getTime() + 12 * 3600000, settings.timezone), h = settings.hours[String(new Date(w.day + 'T00:00:00Z').getUTCDay())]
    if (!h?.on) return null
    const shift = 720 - w.minutes
    const a = Math.max(h.from + shift, first * 60), b = Math.min(h.to + shift, last * 60)
    return b > a ? { top: top(a), height: size(b - a) } : null
  }
  return (
    <div className="cal-scroll"><div className="cal-grid" style={{ minWidth: days.length > 1 ? 720 : 0 }}>
      <div className="cal-days" style={{ gridTemplateColumns: columns }}><span />{cols.map(({ d }) => <span key={+d}>{DN[(d.getDay() + 6) % 7]}<b className={isoDay(d) === isoDay(now) ? 'today' : ''}>{d.getDate()}</b></span>)}</div>
      <div className="cal-all" style={{ gridTemplateColumns: columns }}><span>All day</span>{cols.map(({ d, all }) => <div key={+d}>{all.map((e) => <span key={e.key} className="cal-pill" title={e.title} style={tint(e.colour)}>{e.title}</span>)}</div>)}</div>
      <div className="cal-hours" style={{ gridTemplateColumns: columns, minHeight: (last - first) * 48 }}>
        <div style={{ position: 'relative' }}>
          {Array.from({ length: last - first - 1 }, (_, i) => first + i + 1).map((h) => <span key={h} className="cal-hour" style={{ top: top(h * 60) }}>{clock(h * 60).replace(':00', '')}</span>)}
          {hasNow && <span className="cal-now-t" style={{ top: top(nowM) }}>{clock(nowM).replace(/[ap]m/, '')}</span>}
        </div>
        {cols.map(({ d, blocks }, i) => {
          const o = open(d)
          return (
            <div key={+d} className="cal-col" style={{ backgroundSize: `100% ${100 / (last - first)}%` }}>
              {o && <div className="cal-open" title="Open for bookings" style={o} />}
              {hasNow && isoDay(d) === isoDay(now) && <div className="cal-now" style={{ top: top(nowM) }} />}
              {blocks.map((b) => {
                const style = { top: top(b.from), height: size(b.to - b.from), left: `calc(${(b.lane / b.lanes) * 100}% + 2px)`, width: `calc(${100 / b.lanes}% - 5px)` }
                const when = timeOnly(b.start)
                return b.call
                  ? <button key={b.key} className={'cal-ev call' + (sel === b.key ? ' sel' : '')} style={style} aria-expanded={sel === b.key} aria-label={`Call with ${b.title}, ${callTime(b.call.starts_at)}`} onClick={() => onSel(sel === b.key ? '' : b.key)}><b>{b.title}</b>{when}</button>
                  : <div key={b.key} className="cal-ev" title={`${b.title}, ${when}`} style={{ ...style, ...tint(b.colour) }}><b>{b.title}</b>{b.to - b.from >= 40 && when}</div>
              })}
              {blocks.filter((b) => b.call && b.key === sel).map((b) => (
                <div key={'p' + b.key} className="cal-pop" style={{ width: 280, ...(b.from > last * 60 - 300 ? { bottom: `calc(100% - ${top(b.to)})` } : { top: days.length === 1 ? top(b.to + 8) : top(b.from) }), ...(days.length === 1 ? { left: 12 } : i < 4 ? { left: 'calc(100% + 6px)' } : { right: 'calc(100% + 6px)' }) }}>{card(b.call!)}</div>
              ))}
            </div>
          )
        })}
      </div>
    </div></div>
  )
}

function CallCard({ call, client, busy, onClose, onCancel }: { call: Call; client?: Profile; busy: boolean; onClose: () => void; onCancel: () => void }) {
  const [ask, setAsk] = useState(false)
  const past = Date.parse(call.ends_at) < Date.now()
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span style={{ lineHeight: 1.4 }}><b style={{ display: 'block', fontSize: 17 }}>{client?.full_name ?? 'Client'}</b><span style={{ display: 'block', fontSize: 14 }}>{callTime(call.starts_at)}</span><span className="muted" style={{ fontSize: 13 }}>{call.type_name}, {minutesOf(call)} min</span></span><button className="cal-sq" aria-label="Close" onClick={onClose}><Icon name="x" size={16} /></button></div>
      {call.note && <div style={{ fontSize: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><span className="muted" style={{ display: 'block', fontSize: 13 }}>What she wants to cover</span>{call.note}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {!past && (call.meet === 'phone' ? client?.phone ? <a className="btn sm" href={`tel:${client.phone}`}>Call her</a> : <span className="muted" style={{ fontSize: 13 }}>No phone number in her profile yet.</span>
          : call.meet_url ? <a className="btn sm" href={call.meet_url} target="_blank" rel="noreferrer">Join call</a> : <span className="muted" style={{ fontSize: 13 }}>The video link is in your Google Calendar.</span>)}
        <Link className="btn ghost sm" to={`/clients/${call.client_id}`}>Her dashboard</Link>
      </div>
      {!past && <button className="linkbtn small" style={{ alignSelf: 'flex-start', padding: 0 }} disabled={busy} onClick={() => (ask ? onCancel() : setAsk(true))}>{ask ? 'Yes, cancel it and let her know' : 'Cancel this call'}</button>}
    </>
  )
}

function Invite({ clients, preset, onSent }: { clients: Profile[]; preset: string; onSent: (name: string) => void }) {
  const [id, setId] = useState(preset)
  const [text, setText] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const c = clients.find((x) => x.id === id), first = c?.full_name.split(' ')[0] ?? ''
  const words = text ?? `Hey ${first}! Want to jump on a call? Pick a time that suits you 🤎`
  async function send() {
    setBusy(true); setErr('')
    try { await callFn('calls', { action: 'invite', client_id: id, text: words }); onSent(first) } catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  return (
    <section className="cal-invite">
      <h2>Invite a client to book</h2>
      <div className="chips">{clients.map((x) => <button key={x.id} className={'chip' + (x.id === id ? ' on' : '')} aria-pressed={x.id === id} onClick={() => { setId(x.id); setText(null) }}>{x.full_name}</button>)}</div>
      {clients.length === 0 && <span className="muted">You don't have any active clients yet.</span>}
      {c && <>
        <label className="field" style={{ maxWidth: 560 }}>Your message<textarea rows={2} style={{ minHeight: 70 }} maxLength={1000} value={words} onChange={(e) => setText(e.target.value)} /></label>
        <div className="row" style={{ flexWrap: 'wrap' }}><button className="btn" disabled={busy || !words.trim()} onClick={send}>{busy ? 'Sending…' : `Send to ${first}`}</button><span className="small muted">Goes to her chat with a Pick a time button, and a notification on her phone. Each invite is good for one call.</span></div>
      </>}
      {err && <div className="error" role="alert">{err}</div>}
    </section>
  )
}
