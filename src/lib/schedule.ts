// Check-in schedule maths, shared by the app and the reminder function.
// A client is due every `every` weeks, on dates counted from `anchor` (any due date in the sequence).
// Without an anchor, a weekly schedule on `day` is assumed.

const DAY = 86400000

/** Sammie's rhythm: a check-in opens 2 days before its due day (Monday for a Wednesday) and is due by 6pm on the day. */
export const OPENS_DAYS_BEFORE = 2
export const DUE_HOUR = 18
/** New clients from a package get check-ins due on this weekday (3 = Wednesday). */
export const DEFAULT_DUE_WEEKDAY = 3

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
  // Before the first check-in, the next one is the first one (never a made-up date before it).
  if (s.checkin_anchor && t < a) return isoOf(a)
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

/** First date on or after `iso` that falls on `weekday` (0 = Sunday). */
export function onOrAfterWeekday(iso: string, weekday: number) {
  const n = dayNum(iso)
  const wd = (n + 4) % 7 // 1970-01-01 was a Thursday
  return isoOf(n + ((weekday - wd + 7) % 7))
}

/**
 * Where a client is in their check-in cycle, given the local date and hour.
 * `last` is the most recent due date whose 6pm deadline has passed; `next` is the next one still to come.
 * Each check-in window opens OPENS_DAYS_BEFORE days before its due date.
 */
export function cycle(s: Schedule, today: string, hour: number) {
  const pastDeadlineToday = isDueOn(s, today) && hour >= DUE_HOUR
  const next = pastDeadlineToday ? nextDueIso(s, addDaysIso(today, 1)) : nextDueIso(s, today)
  const last = pastDeadlineToday ? today : prevDueIso(s, today)
  return { next, nextOpens: addDaysIso(next, -OPENS_DAYS_BEFORE), last, lastOpened: last ? addDaysIso(last, -OPENS_DAYS_BEFORE) : null, isOpen: today >= addDaysIso(next, -OPENS_DAYS_BEFORE) }
}

/**
 * Missed check-in: the last 6pm deadline has passed and nothing was sent since that check-in opened.
 * `sentDays` are yyyy-mm-dd days the client sent check-ins.
 */
export function missedSince(s: Schedule, today: string, sentDays: string[], startedOn?: string | null, hour = 12) {
  const { last, lastOpened } = cycle(s, today, hour)
  if (!last || !lastOpened) return null
  if (startedOn && last < startedOn) return null
  if (sentDays.some((d) => d >= lastOpened)) return null
  return { due: last, days: daysBetween(last, today) }
}
