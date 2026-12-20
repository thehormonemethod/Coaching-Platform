import { EVERY_LABEL, nextDueIso, type Schedule } from '../lib/schedule'
import { isoDay } from '../lib/dates'

/** Pick how often, and the date of the next check-in. The weekday comes from that date. */
export function ScheduleFields({ value, onChange }: { value: Schedule; onChange: (s: { checkin_day: number; checkin_every: number; checkin_anchor: string }) => void }) {
  const today = isoDay()
  const next = value.checkin_anchor && value.checkin_anchor >= today ? value.checkin_anchor : nextDueIso(value, today)
  const set = (every: number, date: string) => onChange({ checkin_every: every, checkin_anchor: date, checkin_day: new Date(date + 'T12:00:00').getDay() })
  const every = value.checkin_every || 1
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="field" style={{ fontWeight: 600, fontSize: 15 }}>How often
        <div className="chips" style={{ marginTop: 6 }}>
          {[1, 2, 4].map((n) => <button type="button" key={n} className={`chip ${every === n ? 'on' : ''}`} aria-pressed={every === n} onClick={() => set(n, next)}>{EVERY_LABEL[n]}</button>)}
        </div>
      </div>
      <label className="field">Next check-in due<input type="date" min={today} value={next} onChange={(e) => e.target.value && set(every, e.target.value)} /></label>
      <div className="small muted">{every === 1 ? 'Then every week on the same day.' : `Then every ${every * 7} days from that date, so it never skips or doubles up.`} Each one opens 2 days before and is due by 6pm on the day.</div>
    </div>
  )
}
