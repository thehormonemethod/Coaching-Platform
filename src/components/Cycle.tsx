import type { CycleInfo } from '../lib/cycle'
import { cycleInfo, loadPeriods, shortDate } from '../lib/cycle'
import { useLoad } from '../lib/data'

/** The cycle ring: one coloured arc per phase, with a dot on today. */
export function CycleRing({ info, size = 220, stroke = 18 }: { info: CycleInfo; size?: number; stroke?: number }) {
  const C = 2 * Math.PI * 80
  const L = info.length
  const day = Math.min(info.day, L)
  const ang = (2 * Math.PI * (day - 0.5)) / L - Math.PI / 2
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" aria-hidden="true" style={{ flex: 'none' }}>
      <g transform="rotate(-90 100 100)">
        {info.phases.map((p) => (
          <circle key={p.key} cx="100" cy="100" r="80" fill="none" stroke={p.colour} strokeWidth={stroke}
            strokeDasharray={`${Math.max(0, (C * (p.to - p.from + 1)) / L - 2).toFixed(1)} ${C.toFixed(1)}`}
            strokeDashoffset={(-(C * (p.from - 1)) / L).toFixed(1)} />
        ))}
      </g>
      <circle cx={100 + 80 * Math.cos(ang)} cy={100 + 80 * Math.sin(ang)} r={stroke * 0.7} fill="#fff" stroke="#1F2A3C" strokeWidth={stroke / 4} />
    </svg>
  )
}

/** Short summary for the coach: day, phase, average and what her next check-in lands on. */
export function CycleSummary({ info, nextCheckin }: { info: CycleInfo; nextCheckin?: CycleInfo | null }) {
  return (
    <>
      <div className="row" style={{ gap: 16 }}>
        <CycleRing info={info} size={84} stroke={22} />
        <div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 24, color: 'var(--plum)' }}>Day {info.day} · <em className="accent">{info.phase.name.toLowerCase()}</em></div>
          <div className="small muted" style={{ marginTop: 4 }}>
            {info.late ? `Period expected around ${shortDate(info.nextIso)}, not logged yet` : `Average cycle ${info.length} days · next period around ${shortDate(info.nextIso)}`}
          </div>
        </div>
      </div>
      {nextCheckin && <div className="small" style={{ marginTop: 14, padding: '12px 14px', borderRadius: 12, background: 'var(--blush)', lineHeight: 1.5 }}>
        Her next check-in lands on <b>day {nextCheckin.day}, {nextCheckin.phase.name.toLowerCase()}</b>. {nextCheckin.phase.short}.
      </div>}
      {info.history.length > 0 && <div className="small muted" style={{ marginTop: 12 }}>Last cycles: <b style={{ color: 'var(--plum)' }}>{info.history.slice(0, 4).map((h) => h.days).join(' · ')} days</b></div>}
    </>
  )
}

/** One line for a check-in review: where she was in her cycle on that day. */
export function CycleOnDay({ clientId, iso }: { clientId: string; iso: string }) {
  const { data } = useLoad(() => loadPeriods(clientId), [clientId])
  const info = data ? cycleInfo(data, iso.slice(0, 10)) : null
  if (!info) return null
  return (
    <div className="row small" style={{ gap: 10, padding: '10px 14px', borderRadius: 12, background: 'var(--blush)' }}>
      <CycleRing info={info} size={28} stroke={30} />
      <span>Sent on <b>cycle day {info.day}, {info.phase.name.toLowerCase()}</b>. {info.phase.short}.</span>
    </div>
  )
}
