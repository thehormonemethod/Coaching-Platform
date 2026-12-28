import { useState } from 'react'
import { callFn } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { ago, nice } from '../lib/dates'
import { hm, loadWearables, SHOW_WEARABLES, SOURCE_NAME, summary, type WearDay } from '../lib/wearables'
import { Loading } from './ui'

function Tile({ k, v, unit, sub, warn }: { k: string; v: string; unit?: string; sub?: string; warn?: boolean }) {
  return (
    <div className="soft" style={{ padding: '12px 14px' }}>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--muted)' }}>{k}</div>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 26, color: 'var(--plum)', marginTop: 2 }}>{v}{unit && <span style={{ fontFamily: 'var(--sans)', fontSize: 13, color: 'var(--muted)', marginLeft: 4 }}>{unit}</span>}</div>
      {sub && <div className="small" style={{ fontSize: 12, color: warn ? '#8A5A2B' : 'var(--muted)' }}>{sub}</div>}
    </div>
  )
}

const r0 = (n: number) => Math.round(n).toLocaleString('en-AU')

function lastDays(n: number, upTo?: string) {
  const out: string[] = []
  const now = new Date()
  const local = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  // Her days are in her own time zone, which can be a day ahead of yours.
  const d = upTo && upTo > local ? new Date(upTo + 'T12:00:00') : now
  for (let i = n - 1; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i); out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`) }
  return out
}

/** Seven bars, one a day, with the week's average. */
function Week({ title, rows, k, fmt, endYesterday }: { title: string; rows: WearDay[]; k: 'steps' | 'sleep_minutes'; fmt: (v: number) => string; endYesterday?: boolean }) {
  const [back, setBack] = useState(0)
  const latest = rows.reduce((m, r) => (r.day > m ? r.day : m), '')
  const earliest = rows.reduce((m, r) => (r[k] != null && (!m || r.day < m) ? r.day : m), '')
  const all = lastDays((endYesterday ? 8 : 7) + back * 7, latest)
  const days = all.slice(0, 7)
  const canBack = !!earliest && days[0] > earliest
  const by = new Map(rows.map((r) => [r.day, r[k]]))
  const vals = days.map((d) => by.get(d) ?? null)
  const have = vals.filter((v): v is number => v != null)
  if (!have.length && back === 0) return null
  const max = Math.max(...have) || 1
  const total = have.reduce((a, c) => a + c, 0)
  const avg = have.length ? total / have.length : 0
  const range = back === 0 ? 'last 7 days' : `${nice(days[0] + 'T12:00:00', { day: 'numeric', month: 'short' })} to ${nice(days[6] + 'T12:00:00', { day: 'numeric', month: 'short' })}`
  const arrow = { background: 'none', border: '1px solid var(--line, #e8e2dc)', borderRadius: 999, width: 26, height: 26, padding: 0, cursor: 'pointer', color: 'var(--plum)', fontSize: 14, lineHeight: '24px' } as const
  const H = 64
  return (
    <div>
      <div className="between" style={{ marginBottom: 6 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" aria-label="Previous week" style={{ ...arrow, opacity: canBack ? 1 : 0.35 }} disabled={!canBack} onClick={() => setBack(back + 1)}>‹</button>
          <button type="button" aria-label="Next week" style={{ ...arrow, opacity: back > 0 ? 1 : 0.35 }} disabled={back === 0} onClick={() => setBack(back - 1)}>›</button>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--muted)' }}>{title}, {range}</span>
        </span>
        <span className="small muted">{have.length ? `Total ${fmt(total)} · Average ${fmt(avg)}` : 'No data this week'}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, alignItems: 'end' }}>
        {days.map((d, i) => {
          const v = vals[i]
          const label = new Date(d + 'T12:00:00').toLocaleDateString('en-AU', { weekday: 'short' })
          return (
            <div key={d} title={`${new Date(d + 'T12:00:00').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'short' })}: ${v == null ? 'no data' : fmt(v)}`} style={{ textAlign: 'center' }}>
              <div style={{ height: H, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                {v == null ? <div style={{ width: '70%', height: 2, background: 'var(--line, #e8e2dc)', borderRadius: 2 }} /> : <div style={{ width: '70%', height: Math.max(3, (v / max) * H), background: 'var(--plum)', borderRadius: '4px 4px 0 0' }} />}
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{label}</div>
              <div style={{ fontSize: 11, color: 'var(--ink, inherit)' }}>{v == null ? '–' : k === 'steps' ? (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : r0(v)) : hm(v).replace(/m$/, '').replace(' ', '')}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Your view of her ring or band: HRV, sleep, readiness, resting heart rate and steps. */
export default function WearableSummary({ clientId, name }: { clientId: string; name: string }) {
  const { data, reload } = useLoad(() => loadWearables(clientId, 120), [clientId])
  const [busy, setBusy] = useState(false)
  if (!data) return !SHOW_WEARABLES ? null : <div className="card"><Loading /></div>
  const s = summary(data.links, data.days)
  if (!s && !SHOW_WEARABLES) return null
  if (!s) return (
    <div className="card stack" style={{ gap: 6 }}>
      <h2>Wearable</h2>
      <p className="small muted" style={{ margin: 0 }}>Not connected. {name} can connect Oura, WHOOP or Apple Health from her Home screen, and her sleep, HRV and steps will show here.</p>
    </div>
  )
  async function sync() { setBusy(true); await callFn('wearables', { action: 'sync', client_id: clientId }).catch(() => null); setBusy(false); reload() }
  const hrvLow = s.hrv && s.hrvAvg && s.hrv.v < s.hrvAvg * 0.9
  const rhrHigh = s.rhr && s.rhrAvg && s.rhr.v > s.rhrAvg + 2
  const recovery = s.source === 'whoop' ? 'Recovery' : 'Readiness'
  const line = s.rows.filter((r) => r.hrv != null).slice(-14)
  const W = 280, H = 70
  const vals = line.map((r) => r.hrv as number)
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1
  const pt = (i: number) => [line.length === 1 ? W / 2 : 8 + (i / (line.length - 1)) * (W - 16), 8 + (1 - (vals[i] - lo) / span) * (H - 30)]
  return (
    <div className="card stack" style={{ gap: 12 }}>
      <div className="between" style={{ flexWrap: 'wrap', gap: 6 }}>
        <h2>Wearable</h2>
        <span className="small muted">{SOURCE_NAME[s.source] ?? s.source}{s.link?.last_sync_at ? ` · synced ${ago(s.link.last_sync_at).toLowerCase()}` : ''}{s.source !== 'apple' && <> · <button className="linkbtn small" style={{ padding: 0 }} onClick={sync} disabled={busy}>{busy ? 'Syncing…' : 'Sync now'}</button></>}</span>
      </div>
      {s.link?.last_error && <div className="small" style={{ color: '#8A5A2B' }}>Last sync didn't work: {s.link.last_error}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {(s.source !== 'apple' || s.hrv) && <Tile k="HRV" v={s.hrv ? String(Math.round(s.hrv.v)) : '–'} unit="ms" sub={s.hrvAvg ? `${hrvLow ? 'Below' : 'Around'} her 7-day average of ${Math.round(s.hrvAvg)}` : s.hrv ? nice(s.hrv.day + 'T12:00:00') : undefined} warn={!!hrvLow} />}
        <Tile k="Sleep" v={s.sleep ? hm(s.sleep.v) : '–'} sub={[s.sleepScore && `Score ${s.sleepScore.v}`, s.deep && `${hm(s.deep.v)} deep`].filter(Boolean).join(' · ') || undefined} />
        {s.source !== 'apple' && <Tile k={recovery} v={s.readiness ? String(s.readiness.v) + (s.source === 'whoop' ? '%' : '') : '–'} sub={s.readinessAvg ? `7-day average ${Math.round(s.readinessAvg)}` : undefined} />}
        {(s.source !== 'apple' || s.rhr) && <Tile k="Resting HR" v={s.rhr ? String(Math.round(s.rhr.v)) : '–'} unit="bpm" sub={s.rhrAvg ? `${rhrHigh ? 'Up on' : 'Around'} her usual ${Math.round(s.rhrAvg)}` : undefined} warn={!!rhrHigh} />}
        {s.source !== 'whoop' && <Tile k="Steps" v={s.steps ? r0(s.steps.v) : '–'} sub={s.steps ? `${nice(s.steps.day + 'T12:00:00', { weekday: 'short' })}${s.stepsAvg ? ` · 7-day average ${r0(s.stepsAvg)}` : ''}` : undefined} />}
        {s.active && <Tile k="Active minutes" v={String(s.active.v)} sub={nice(s.active.day + 'T12:00:00', { weekday: 'short' })} />}
      </div>
      {s.source !== 'whoop' && <Week title="Steps" rows={s.rows} k="steps" fmt={r0} endYesterday />}
      <Week title="Sleep" rows={s.rows} k="sleep_minutes" fmt={(v) => hm(Math.round(v))} />
      {line.length > 1 && <div>
        <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 4 }}>HRV, last {line.length} days</div>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="HRV trend">
          <polyline points={line.map((_, i) => pt(i).join(',')).join(' ')} fill="none" stroke="var(--berry)" strokeWidth="2" strokeLinejoin="round" />
          {line.map((r, i) => <circle key={r.day} cx={pt(i)[0]} cy={pt(i)[1]} r="3.5" fill="var(--berry)" stroke="#fff" strokeWidth="1.5"><title>{nice(r.day + 'T12:00:00')}: {Math.round(vals[i])} ms</title></circle>)}
          <text x="8" y={H - 4} fontSize="10" fill="var(--muted)">{nice(line[0].day + 'T12:00:00')}</text>
          <text x={W - 8} y={H - 4} fontSize="10" fill="var(--muted)" textAnchor="end">{nice(line[line.length - 1].day + 'T12:00:00')}</text>
        </svg>
      </div>}
    </div>
  )
}
