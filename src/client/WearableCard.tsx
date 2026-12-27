import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { callFn } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { ago } from '../lib/dates'
import { hm, loadWearables, SOURCE_NAME, summary } from '../lib/wearables'
import { useAuth } from '../lib/auth'

const STEPS = [
  ['Get the Shortcut', 'Tap the button below. It opens the Shortcuts app with "Send to Sammie app" ready to add. When it asks for your code, paste the one below.'],
  ['Allow Health access', 'Run it once. Tap Allow for steps and sleep when your iPhone asks.'],
  ['Turn on the morning send', 'In Shortcuts, tap Automation, then + , Time of Day, 7:00am, Daily. Choose "Send to Sammie app" and set it to run without asking.'],
]

const TOAST: Record<string, string> = {
  'connected-oura': 'Oura connected 🤎 Your numbers are on their way to Sammie.',
  'connected-whoop': 'WHOOP connected 🤎 Your numbers are on their way to Sammie.',
  cancelled: 'No problem. Nothing was connected.',
  error: "That didn't work. Please try connecting again.",
}

/** Her Home card: connect Oura, WHOOP or Apple Health once, then see her own numbers. */
export default function WearableCard() {
  const { profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const { data, reload } = useLoad(async () => {
    const [w, st] = await Promise.all([loadWearables(profile!.id, 10), callFn<{ oura: boolean; whoop: boolean }>('wearables', { action: 'status' }).catch(() => ({ oura: false, whoop: false }))])
    return { ...w, status: st }
  }, [profile?.id])
  const [msg, setMsg] = useState('')
  const [apple, setApple] = useState<{ code: string; shortcut: string | null } | null>(null)
  const [busy, setBusy] = useState('')
  const [more, setMore] = useState(false)
  useEffect(() => {
    const w = params.get('wearable')
    if (w) { setMsg(TOAST[w] ?? ''); params.delete('wearable'); setParams(params, { replace: true }) }
  }, [params, setParams])
  if (!data) return null
  const s = summary(data.links, data.days)
  const connected = data.links.filter((l) => l.connected_at)
  const appleWaiting = data.links.some((l) => l.provider === 'apple' && !l.connected_at)

  async function connect(provider: 'oura' | 'whoop') {
    setBusy(provider); setMsg('')
    try { const { url } = await callFn<{ url: string }>('wearables', { action: 'connect', provider }); window.location.href = url }
    catch (e) { setMsg((e as Error).message); setBusy('') }
  }
  async function startApple() {
    setBusy('apple')
    try { setApple(await callFn<{ code: string; shortcut: string | null }>('wearables', { action: 'apple' })) } catch (e) { setMsg((e as Error).message) }
    setBusy('')
  }
  async function disconnect(provider: string) {
    if (!confirm(`Disconnect ${SOURCE_NAME[provider]}? Sammie will stop getting new numbers.`)) return
    await callFn('wearables', { action: 'disconnect', provider }).catch(() => null)
    setApple(null); reload()
  }
  const toast = msg && <div className="notice small" role="status" onClick={() => setMsg('')}>{msg}</div>

  if (apple) return (
    <div className="card stack" style={{ gap: 12 }}>
      <div className="between"><span className="kicker">Connect Apple Health</span><button className="linkbtn small" onClick={() => { setApple(null); reload() }}>Close</button></div>
      <div className="small">Three quick steps, once. Your iPhone then sends your numbers to Sammie each morning. It works with Apple Watch, and with Garmin, Fitbit and others if they sync to Apple Health.</div>
      {STEPS.map(([t, d], i) => (
        <div key={t} className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
          <span style={{ width: 26, height: 26, borderRadius: 99, background: 'var(--petal)', color: 'var(--berry)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, flex: 'none' }}>{i + 1}</span>
          <span><b style={{ fontWeight: 600 }}>{t}</b><br /><span className="small muted">{i === 0 && !apple.shortcut ? 'Sammie will send you a link that opens the Shortcuts app with "Send to Sammie app" ready to add. When it asks for your code, paste the one below.' : d}</span></span>
        </div>
      ))}
      <div className="soft between" style={{ gap: 8 }}>
        <span><span className="small muted">Your code</span><br /><b style={{ fontSize: 20, letterSpacing: '.15em' }}>{apple.code}</b></span>
        <button className="btn ghost sm" onClick={() => { navigator.clipboard?.writeText(apple.code); setMsg('Code copied') }}>Copy</button>
      </div>
      {apple.shortcut ? <a className="btn block" href={apple.shortcut}>Get the Shortcut</a> : <div className="small muted">Sammie will send you the Shortcut link.</div>}
      {toast}
      <div className="small muted">It only sends your steps and sleep. Delete the Shortcut any time to stop.</div>
    </div>
  )

  if (!connected.length || !s) return (
    <div className="card stack" style={{ gap: 10 }}>
      <span className="kicker">Wear a ring or band?</span>
      <div>Connect it once and Sammie can see your sleep, HRV and steps, so you never have to type them in.</div>
      <div className="row" style={{ gap: 8 }}>
        {data.status.oura && <button className="btn ghost" style={{ flex: 1 }} disabled={!!busy} onClick={() => connect('oura')}>{busy === 'oura' ? 'Opening…' : 'Connect Oura'}</button>}
        {data.status.whoop && <button className="btn ghost" style={{ flex: 1 }} disabled={!!busy} onClick={() => connect('whoop')}>{busy === 'whoop' ? 'Opening…' : 'Connect WHOOP'}</button>}
      </div>
      <button className="btn ghost" disabled={!!busy} onClick={startApple}>{appleWaiting ? 'Finish setting up Apple Health' : 'Apple Watch, Garmin or other? Use Apple Health'}</button>
      {toast}
      <div className="small muted">You'll sign in and say yes once. You can disconnect any time.</div>
    </div>
  )

  const third = s.source === 'apple' ? { v: s.rhr ? String(Math.round(s.rhr.v)) : '–', k: 'Resting HR' } : { v: s.readiness ? String(s.readiness.v) + (s.source === 'whoop' ? '%' : '') : '–', k: s.source === 'whoop' ? 'Recovery' : 'Readiness' }
  const tiles = [
    ...(s.source === 'apple' && !s.hrv ? [] : [{ v: s.hrv ? String(Math.round(s.hrv.v)) : '–', k: 'HRV ms' }]),
    { v: s.sleep ? hm(s.sleep.v) : '–', k: 'Sleep' },
    ...(s.source === 'apple' && !s.rhr ? [] : [third]),
    ...(s.source === 'whoop' ? [] : [{ v: s.steps ? (s.steps.v >= 1000 ? (s.steps.v / 1000).toFixed(1) + 'k' : String(s.steps.v)) : '–', k: 'Steps' }]),
  ]
  const link = s.link
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div className="between"><span className="kicker">Your {SOURCE_NAME[s.source]}</span><span className="small muted">{link?.last_sync_at ? `synced ${ago(link.last_sync_at).toLowerCase()}` : 'waiting for numbers'}</span></div>
      <div className="row" style={{ gap: 6 }}>
        {tiles.map((t) => <div key={t.k} className="soft" style={{ flex: 1, textAlign: 'center', padding: '10px 4px' }}><div style={{ fontFamily: 'var(--serif)', fontSize: 20, color: 'var(--plum)' }}>{t.v}</div><div className="small muted" style={{ fontSize: 12 }}>{t.k}</div></div>)}
      </div>
      {toast}
      <div className="between small muted" style={{ gap: 8 }}>
        <span>Sammie can see these to guide your week.</span>
        {more
          ? <span className="row" style={{ gap: 10 }}>
              {s.source === 'apple' && <button className="linkbtn small" style={{ padding: 0 }} onClick={startApple}>Setup</button>}
              <button className="linkbtn small" style={{ padding: 0 }} onClick={() => disconnect(s.source)}>Disconnect</button>
              <button className="linkbtn small" style={{ padding: 0 }} aria-label="Close" onClick={() => setMore(false)}>✕</button>
            </span>
          : <button className="linkbtn" style={{ padding: '0 4px', fontSize: 18, lineHeight: 1 }} aria-label="More options" onClick={() => setMore(true)}>⋯</button>}
      </div>
    </div>
  )
}

