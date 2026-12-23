import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import { isoDay } from '../lib/dates'
import { cycleInfo, loadPeriods, shortDate } from '../lib/cycle'
import { CycleRing } from '../components/Cycle'
import { Icon, Loading } from '../components/ui'

/** Small card for the client's Home screen. */
export function CycleCard() {
  const { profile } = useAuth()
  const p = profile!
  const { data } = useLoad(() => loadPeriods(p.id))
  if (p.cycle_off || !data) return null
  const info = cycleInfo(data)
  return (
    <Link to="/cycle" className="card tight row" style={{ textDecoration: 'none', color: 'inherit', gap: 14 }}>
      {info ? <CycleRing info={info} size={60} stroke={26} /> : <span className="icon-chip"><Icon name="calendar" /></span>}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="kicker" style={{ display: 'block' }}>Your cycle</span>
        {info ? <>
          <span style={{ display: 'block', fontFamily: 'var(--serif)', fontSize: 22, color: 'var(--plum)', marginTop: 4 }}>Day {info.day} · <em className="accent">{info.phase.name}</em></span>
          <span className="small muted" style={{ display: 'block' }}>{info.late ? 'Has your period started? Tap to log it' : info.phase.short}</span>
        </> : <span className="small muted" style={{ display: 'block', marginTop: 4 }}>Log the first day of your period to see where you're at</span>}
      </span>
      <span style={{ color: 'var(--berry)', fontSize: 22 }}>›</span>
    </Link>
  )
}

export default function CyclePage() {
  const { profile, refresh } = useAuth()
  const p = profile!
  const { data, reload } = useLoad(() => loadPeriods(p.id))
  const [logging, setLogging] = useState(false)
  const [draft, setDraft] = useState(isoDay())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function save() {
    if (!draft) return
    if (draft > isoDay()) { setErr("That date hasn't happened yet."); return }
    setBusy(true); setErr('')
    const { error } = await supabase.from('period_starts').upsert({ client_id: p.id, day: draft })
    setBusy(false)
    if (error) { setErr(error.message); return }
    setLogging(false); reload()
  }
  async function remove(day: string) {
    await supabase.from('period_starts').delete().eq('client_id', p.id).eq('day', day)
    reload()
  }
  async function toggleOff() {
    await supabase.from('profiles').update({ cycle_off: !p.cycle_off }).eq('id', p.id)
    await refresh()
  }

  if (!data) return <Loading />
  const info = cycleInfo(data)
  const logBox = logging ? (
    <div className="card tight stack">
      <h2>When did your period start?</h2>
      <span className="small muted">Day 1 is the first day of proper bleeding, not spotting.</span>
      <input type="date" value={draft} max={isoDay()} onChange={(e) => setDraft(e.target.value)} />
      {err && <div className="small" style={{ color: 'var(--berry)' }}>{err}</div>}
      <div className="row" style={{ gap: 10 }}>
        <button className="btn" style={{ flex: 1 }} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        <button className="btn ghost" style={{ flex: 1 }} onClick={() => { setLogging(false); setErr('') }}>Cancel</button>
      </div>
    </div>
  ) : <button className="btn" onClick={() => { setDraft(isoDay()); setLogging(true) }}>My period started</button>

  return (
    <>
      <Link to="/" className="small" style={{ fontWeight: 600, color: 'var(--berry)', textDecoration: 'none' }}>‹ Home</Link>
      <div>
        <p className="kicker">Your cycle</p>
        <h1 style={{ fontSize: 32, marginTop: 6 }}>{info ? <>Day {info.day}, <em className="accent">{info.phase.key === 'period' ? 'your period' : `${info.phase.name.toLowerCase()} phase`}</em></> : <>Track your <em className="accent">cycle</em></>}</h1>
      </div>

      {p.cycle_off ? (
        <div className="card tight stack">
          <p style={{ margin: 0 }}>Cycle tracking is turned off. Sammie won't expect cycle updates from you.</p>
          <button className="btn" onClick={toggleOff}>Turn cycle tracking back on</button>
        </div>
      ) : !info ? (
        <>
          <div className="card tight stack">
            <p style={{ margin: 0 }}>Log the first day of your last period. From then on, the app shows what day you're on, which phase you're in, and what's normal for you right now.</p>
            <p className="small muted" style={{ margin: 0 }}>You only ever need to log the day your period starts. Sammie can see it too, so you won't be asked in check-ins.</p>
          </div>
          {logBox}
        </>
      ) : (
        <>
          <div className="card tight" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div style={{ position: 'relative', width: 220, height: 220 }}>
              <CycleRing info={info} />
              <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <span className="small muted">Day</span>
                <span style={{ fontFamily: 'var(--serif)', fontSize: 48, lineHeight: 1, color: 'var(--plum)' }}>{info.day}</span>
                <span className="small muted" style={{ marginTop: 4 }}>of about {info.length}</span>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', justifyContent: 'center' }}>
              {info.phases.map((ph) => (
                <span key={ph.key} className="small" style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: ph.key === info.phase.key ? 700 : 400 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 99, background: ph.colour }} />{ph.name}
                </span>
              ))}
            </div>
            <div className="small muted" style={{ textAlign: 'center' }}>
              {info.late ? <>Your period was due around <b style={{ color: 'var(--plum)' }}>{shortDate(info.nextIso)}</b>. Log it when it starts.</> : <>Next period due around <b style={{ color: 'var(--plum)' }}>{shortDate(info.nextIso)}</b></>}
            </div>
          </div>

          {logBox}

          <div className="card tight">
            <div className="between" style={{ alignItems: 'baseline' }}><h2>What's normal right now</h2><span className="small muted">Days {info.phase.from} to {info.phase.to}</span></div>
            <div className="list" style={{ marginTop: 6 }}>
              {info.phase.normal.map(([k, v]) => (
                <div key={k} style={{ display: 'flex', gap: 12, padding: '12px 0' }}>
                  <span style={{ width: 84, flex: 'none', fontSize: 12, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--berry)', paddingTop: 2 }}>{k}</span>
                  <span style={{ fontSize: 15, lineHeight: 1.5 }}>{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ background: '#F6EBDD', borderRadius: 18, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="kicker" style={{ color: '#5B3A29' }}>Sammie's tip</span>
            <span style={{ fontSize: 15, lineHeight: 1.55 }}>{info.phase.tip}</span>
          </div>

          <div className="card tight">
            <h2>Your periods</h2>
            <div className="list" style={{ marginTop: 6 }}>
              {[...data].reverse().slice(0, 6).map((d, i) => {
                const h = info.history.find((x) => x.from === d)
                return (
                  <div key={d} className="row" style={{ padding: '10px 0', gap: 10 }}>
                    <span style={{ flex: 1 }}>{shortDate(d)}{i === 0 ? ' (latest)' : ''}</span>
                    {h && <b>{h.days} days</b>}
                    <button onClick={() => remove(d)} style={{ background: 'none', border: 0, padding: 4, font: 'inherit', fontSize: 13, color: 'var(--muted)', textDecoration: 'underline', cursor: 'pointer' }} aria-label={`Remove ${shortDate(d)}`}>Remove</button>
                  </div>
                )
              })}
            </div>
            <div className="small muted" style={{ marginTop: 10 }}>{info.history.length ? <>Average <b style={{ color: 'var(--plum)' }}>{info.length} days</b>. </> : 'Your average shows once you log your next period. '}Sammie can see this too.</div>
          </div>
        </>
      )}

      {!p.cycle_off && <button className="btn quiet" onClick={toggleOff}>Not cycling right now? (pregnant, menopause, some contraception)</button>}
    </>
  )
}
