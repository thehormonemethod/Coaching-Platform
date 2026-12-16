import type { Checkin } from '../lib/types'

export type FollowStatus = 'done' | 'partly' | 'not'
export const STATUS: Record<FollowStatus, { label: string; bg: string; ink: string }> = {
  done: { label: 'Done', bg: 'var(--berry)', ink: '#fff' },
  partly: { label: 'Partly', bg: 'var(--chocolate)', ink: 'var(--cream)' },
  not: { label: 'Not yet', bg: 'var(--espresso)', ink: 'var(--cream)' },
}

/** The newest reviewed check-in that set a focus, plus the check-in after it (where follow-up is recorded). Lists are newest first. */
export function currentFocus(checkins: Checkin[]) {
  const i = checkins.findIndex((c) => c.reviewed_at && c.focus?.length)
  if (i < 0) return null
  return { set: checkins[i], next: i > 0 ? checkins[i - 1] : null }
}

/** For a given check-in, the focus that was set on the one before it. */
export function previousFocus(checkins: Checkin[], c: Checkin) {
  const older = checkins.filter((x) => x.submitted_at < c.submitted_at)
  return older.find((x) => x.focus?.length) ?? null
}

export function FocusList({ items, statuses }: { items: string[]; statuses?: Record<string, FollowStatus> }) {
  return (
    <div className="list">
      {items.map((t, i) => {
        const st = statuses?.[String(i)]
        return (
          <div key={i} className="row" style={{ padding: '10px 0' }}>
            <span style={{ width: 26, height: 26, borderRadius: 99, background: 'var(--petal)', color: 'var(--plum)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13, flex: 'none' }}>{i + 1}</span>
            <span style={{ flex: 1 }}>{t}</span>
            {statuses && (st ? <span className="pill" style={{ background: STATUS[st].bg, color: STATUS[st].ink }}>{STATUS[st].label}</span> : <span className="pill">To follow up</span>)}
          </div>
        )
      })}
    </div>
  )
}
