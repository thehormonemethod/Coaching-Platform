import { supabase, must } from './supabase'
import { fmtChange } from './data'
import { addDays, isoDay } from './dates'
import { METRICS } from './defaults'
import type { Checkin, Metric } from './types'
import type { WLog } from './workouts'

export const ACTIVITY_DAYS = 7
export type ActivityKind = 'workout' | 'checkin' | 'weighin' | 'appraisal'
export interface Activity {
  id: string; kind: ActivityKind; client_id: string
  /** When it happened, and the coach's local day it falls on */
  at: string; day: string
  /** False when only the date is known, not the time */
  timed: boolean
  what: string; detail: string; to: string
}
type Entry = Metric & { checkin_id: string | null; created_at: string }

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The saved time when it matches the date it was logged for, otherwise midday on that date. */
function when(date: string, created: string) {
  const noon = new Date(date + 'T12:00:00')
  const timed = Math.abs(new Date(created).getTime() - noon.getTime()) < 36 * 3600000
  return { at: timed ? created : noon.toISOString(), day: timed ? isoDay(new Date(created)) : date, timed }
}

/** "Weight 68.4 kg (−0.6 kg), Waist 78 cm", each compared with the entry before it. `all` is newest first. */
function measured(rows: Entry[], all: Entry[]) {
  const order = METRICS.map((m) => m.key)
  const rank = (m: string) => (order.indexOf(m) + 1 || 99)
  return [...rows].sort((a, b) => rank(a.metric) - rank(b.metric)).map((r) => {
    const prev = all.slice(all.indexOf(r) + 1).find((x) => x.client_id === r.client_id && x.metric === r.metric)
    const label = METRICS.find((m) => m.key === r.metric)?.label ?? r.metric[0].toUpperCase() + r.metric.slice(1)
    const change = !prev ? '' : Number(prev.value) === Number(r.value) ? ' (no change)' : ` (${fmtChange(Number(prev.value), Number(r.value), r.unit)})`
    return `${label} ${Number(r.value)} ${r.unit}`.trim() + change
  }).join(', ')
}

function workoutDetail(l: WLog) {
  const done = Object.values(l.sets ?? {}).map((rows) => rows.filter((s) => s.done || s.reps || s.weight).length).filter(Boolean)
  const what = done.length ? `${count(done.length, 'exercise')}, ${count(done.reduce((a, b) => a + b, 0), 'set')}` : 'Ticked off as done'
  const note = l.notes?.trim()
  return note ? `${what}. Note: “${note.length > 140 ? note.slice(0, 138).trimEnd() + '…' : note}”` : what
}

/** Workouts, check-ins, weigh-ins and measurements from every client over the last week, newest first. */
export async function recentActivity(): Promise<Activity[]> {
  const first = addDays(new Date(), 1 - ACTIVITY_DAYS); first.setHours(0, 0, 0, 0)
  const since = isoDay(first)
  const [logs, checkins, metrics, appraisals] = await Promise.all([
    supabase.from('workout_logs').select('*').gte('done_on', since).order('done_on', { ascending: false }),
    supabase.from('checkins').select('id, client_id, kind, submitted_at, reviewed_at, photo_paths').neq('kind', 'intake').gte('submitted_at', first.toISOString()).order('submitted_at', { ascending: false }),
    // Goes back further than a week so each number can be compared with the one before it
    supabase.from('metric_entries').select('*').gte('measured_on', isoDay(addDays(first, -90))).order('measured_on', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('appraisals').select('id, client_id, submitted_at').gte('submitted_at', first.toISOString()),
  ])
  const all = (must(metrics) ?? []) as Entry[]
  const out: Activity[] = []

  for (const l of (must(logs) ?? []) as WLog[]) {
    out.push({ id: l.id, kind: 'workout', client_id: l.client_id, ...when(l.done_on, l.created_at), what: `finished ${l.title}`, detail: workoutDetail(l), to: `/clients/${l.client_id}/workouts?log=${l.id}` })
  }
  for (const c of (must(checkins) ?? []) as Checkin[]) {
    const base = { id: c.id, client_id: c.client_id, at: c.submitted_at, day: isoDay(new Date(c.submitted_at)), timed: true }
    const nums = measured(all.filter((m) => m.checkin_id === c.id), all)
    const photos = c.photo_paths?.length ? count(c.photo_paths.length, 'photo') : ''
    if (c.kind === 'weighin') out.push({ ...base, kind: 'weighin', what: 'logged a weigh-in', detail: [nums, photos].filter(Boolean).join(', '), to: `/clients/${c.client_id}/progress` })
    else out.push({ ...base, kind: 'checkin', what: 'sent a check-in', detail: c.reviewed_at ? 'Reviewed' : 'Waiting for your review', to: `/clients/${c.client_id}/checkins?c=${c.id}` })
  }
  for (const a of appraisals.data ?? []) {
    out.push({ id: a.id, kind: 'appraisal', client_id: a.client_id, at: a.submitted_at, day: isoDay(new Date(a.submitted_at)), timed: true, what: 'finished a health appraisal', detail: 'Results are ready', to: `/clients/${a.client_id}/appraisal` })
  }
  // Numbers added on their own: a quick weight from Home, or one the coach typed in on Progress
  const loose = new Map<string, Entry[]>()
  for (const m of all) if (!m.checkin_id && m.measured_on >= since) loose.set(m.client_id + m.measured_on, [...(loose.get(m.client_id + m.measured_on) ?? []), m])
  for (const rows of loose.values()) {
    const m = rows[0]
    out.push({ id: m.id, kind: 'weighin', client_id: m.client_id, ...when(m.measured_on, m.created_at), what: rows.length > 1 ? 'has new measurements' : 'has a new measurement', detail: measured(rows, all), to: `/clients/${m.client_id}/progress` })
  }
  return out.filter((a) => a.day >= since).sort((a, b) => b.day.localeCompare(a.day) || Date.parse(b.at) - Date.parse(a.at))
}
