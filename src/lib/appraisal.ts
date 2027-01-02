import { PARTS } from './appraisalQuestions.ts'

// The health appraisal's rules, shared by the app and the reminder function, so nothing here touches the browser.

export interface Question { text: string; yesNo: boolean; flag: boolean }
export interface Part { id: string; system: string; name: string; coach: string; low: number; moderate: number; lead?: string; max: number; questions: Question[] }
export type Score = 0 | 1 | 4 | 8
export type Answers = Record<string, (Score | null)[]>
export interface Appraisal { id: string; client_id: string; has_period: boolean; answers: Answers; started_at: string; submitted_at: string | null }

export const ALL_PARTS: Part[] = PARTS.map(({ questions, ...p }) => ({
  ...p, max: questions.length * 8,
  questions: questions.map((q) => ({ text: q.replace(/^[?!]+/, ''), yesNo: q.startsWith('?'), flag: /^\??!/.test(q) })),
}))
/** These only make sense for someone who still gets a period. */
const PERIOD_PARTS = ['12A', '12B', '12C', '12D']
export const partsFor = (hasPeriod: boolean) => (hasPeriod ? ALL_PARTS : ALL_PARTS.filter((p) => !PERIOD_PARTS.includes(p.id)))

export const SCALE: [string, Score][] = [['Rarely', 0], ['Sometimes', 1], ['Often', 4], ['Most days', 8]]
export const YES_NO: [string, Score][] = [['No', 0], ['Yes', 8]]
export const answerWord = (q: Question, v: Score | null | undefined) => (v == null ? 'Not asked' : (q.yesNo ? YES_NO : SCALE).find(([, n]) => n === v)?.[0] ?? '')

export const answered = (p: Part, a: Answers) => p.questions.filter((_, i) => a[p.id]?.[i] != null).length
export const isFull = (p: Part, a: Answers) => answered(p, a) === p.questions.length
export function progress(hasPeriod: boolean, a: Answers) {
  const parts = partsFor(hasPeriod)
  const total = parts.reduce((n, p) => n + p.questions.length, 0)
  const done = parts.reduce((n, p) => n + answered(p, a), 0)
  return { total, done, minutes: Math.max(1, Math.round(((total - done) * 5) / 60)) }
}
/** Only the parts she was asked, so changing the period answer leaves nothing behind. */
export const tidy = (hasPeriod: boolean, a: Answers): Answers => Object.fromEntries(partsFor(hasPeriod).filter((p) => a[p.id]).map((p) => [p.id, a[p.id]]))

/** Total for a part, or null if she wasn't asked it that time. */
export const scoreOf = (p: Part, a: Answers) => (a[p.id]?.length ? a[p.id].reduce<number>((n, v) => n + (v ?? 0), 0) : null)
export type Level = 0 | 1 | 2
export const LEVELS = ['Low', 'Moderate', 'High'] as const
export const levelOf = (p: Part, n: number): Level => (n <= p.low ? 0 : n <= p.moderate ? 1 : 2)
/** Where a score sits on the bar, 0 to 100. Low, moderate and high each take a third. */
export function placeOf(p: Part, n: number) {
  const x = n <= p.low ? n / p.low : n <= p.moderate ? 1 + (n - p.low) / (p.moderate - p.low) : 2 + (n - p.moderate) / (p.max - p.moderate)
  return Math.min(98, Math.max(2, (x / 3) * 100))
}

export interface Row { part: Part; now: number; level: Level; was: number | null; wasLevel: Level | null; change: number | null }
/** Every part she answered this time, next to the time before when there is one. */
export function compare(now: Appraisal, before?: Appraisal | null): Row[] {
  return partsFor(now.has_period).flatMap((part) => {
    const n = scoreOf(part, now.answers)
    if (n == null) return []
    const was = before ? scoreOf(part, before.answers) : null
    return [{ part, now: n, level: levelOf(part, n), was, wasLevel: was == null ? null : levelOf(part, was), change: was == null ? null : n - was }]
  })
}
export const systemsOf = (rows: Row[]) => [...new Set(rows.map((r) => r.part.system))].map((name) => ({ name, rows: rows.filter((r) => r.part.system === name) }))
export function headline(rows: Row[]) {
  const both = rows.filter((r) => r.change != null)
  const better = both.filter((r) => r.change! < 0).length
  return both.length ? `${better} of ${both.length} areas have improved` : `${rows.filter((r) => r.level === 2).length} of ${rows.length} areas are high`
}

type Timing = { appraisal_from?: string | null; appraisal_every?: number | null }
/** When the next one is due, or null if she isn't doing them. `last` is when she last sent one. */
export function dueAt(t: Timing, last: string | null | undefined): Date | null {
  if (!t.appraisal_from) return null
  const from = new Date(t.appraisal_from)
  if (!last || new Date(last) < from) return from
  return new Date(Date.parse(last) + (t.appraisal_every || 8) * 7 * 86400000)
}
/** Days in her time zone, so it opens in the morning rather than at the minute she sent the last one. */
export const dayIn = (d: Date, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
export function isOpen(t: Timing & { timezone?: string | null }, last: string | null | undefined, now = new Date()) {
  const due = dueAt(t, last), tz = t.timezone || 'Australia/Sydney'
  return Boolean(due && dayIn(due, tz) <= dayIn(now, tz))
}
