// Check-in schedule maths, shared by the app and the reminder function.
// A client is due every `every` weeks, on dates counted from `anchor` (any due date in the sequence).
// Without an anchor, a weekly schedule on `day` is assumed.

const DAY = 86400000
export type Schedule = { checkin_day: number; checkin_every?: number | null; checkin_anchor?: string | null }

/** Days since 1970-01-01 for a yyyy-mm-dd date (time zone free) */
const dayNum = (iso: string) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY)
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)

function anchorNum(s: Schedule) {
  if (s.checkin_anchor) return dayNum(s.checkin_anchor)
  // 1970-01-04 was a Sunday (day number 3)
  return 3 + ((s.checkin_day ?? 0) % 7)
}
const period = (s: Schedule) => 7 * (s.checkin_every || 1)

/** First due date on or after `today` (yyyy-mm-dd) */
export function nextDueIso(s: Schedule, today: string) {
  const t = dayNum(today), a = anchorNum(s), p = period(s)
  const k = Math.ceil((t - a) / p)
  return isoOf(a + k * p)
}

/** Last due date strictly before `today`, or null if the sequence starts later */
export function prevDueIso(s: Schedule, today: string) {
  const t = dayNum(today), a = anchorNum(s), p = period(s)
  const k = Math.ceil((t - a) / p) - 1
  const d = a + k * p
  return s.checkin_anchor && d < a ? null : isoOf(d)
}

export const isDueOn = (s: Schedule, iso: string) => nextDueIso(s, iso) === iso

export function addDaysIso(iso: string, n: number) { return isoOf(dayNum(iso) + n) }
export function daysBetween(a: string, b: string) { return dayNum(b) - dayNum(a) }

export const EVERY_LABEL: Record<number, string> = { 1: 'Weekly', 2: 'Fortnightly', 4: 'Every 4 weeks' }
export function scheduleLabel(s: Schedule) {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  const e = s.checkin_every || 1
  return `${EVERY_LABEL[e]} on ${days[s.checkin_day]}${e === 1 ? 's' : ''}`
}

/**
 * Missed check-in: the last due date has passed and nothing was sent from 6 days before it until today.
 * `sentDays` are yyyy-mm-dd days the client sent check-ins.
 */
export function missedSince(s: Schedule, today: string, sentDays: string[], startedOn?: string | null) {
  const prev = prevDueIso(s, today)
  if (!prev) return null
  if (startedOn && prev < startedOn) return null
  const from = addDaysIso(prev, -6)
  if (sentDays.some((d) => d >= from)) return null
  return { due: prev, days: daysBetween(prev, today) }
}
