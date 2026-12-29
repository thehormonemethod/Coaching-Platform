import { supabase } from './supabase'
import { addDaysIso } from './schedule'

export type Section = 'warmup' | 'main' | 'finisher'
export const SECTIONS: [Section, string][] = [['warmup', 'Warm-up'], ['main', 'Main work'], ['finisher', 'Finisher']]
export type GroupKind = 'superset' | 'circuit'

/**
 * One exercise in a workout. Everything after `notes` is optional, so older programs still work:
 * no section means Main work, and no group means it stands on its own.
 * Exercises next to each other with the same `group` form a superset or circuit; the group's
 * kind, rounds and rest are read from its first exercise.
 */
export interface Exercise {
  name: string; sets: string; reps: string; rest?: string; video?: string; notes?: string
  section?: Section
  group?: string; kind?: GroupKind; rounds?: string; groupRest?: string
  timed?: boolean; side?: boolean; tempo?: string; rpe?: string; weight?: string
  swaps?: string[]; follow?: boolean
}
export interface WeekStep { sets?: string; reps?: string; rpe?: string; note?: string }
export interface Program { id: string; coach_id: string; client_id: string | null; title: string; location: string; weeks: number; notes: string | null; start_date: string | null; archived: boolean; created_at: string; progression?: WeekStep[] | null }
export interface PWorkout { id: string; program_id: string; title: string; position: number; notes: string | null; exercises: Exercise[] }
export interface WDay { id: string; client_id: string; workout_id: string; on_date: string; done_at: string | null }
export interface SetLog { reps?: string; weight?: string; done?: boolean }
export interface WLog { id: string; client_id: string; workout_id: string | null; day_id: string | null; title: string; done_on: string; sets: Record<string, SetLog[]>; swaps?: Record<string, string>; quick: boolean; notes: string | null; created_at: string }

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** YouTube video id from any normal YouTube link, or '' */
export function youtubeId(url?: string) {
  if (!url) return ''
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/)
  return m ? m[1] : ''
}

/** Monday (yyyy-mm-dd) of the week holding `iso` */
export function mondayOf(iso: string) {
  const d = new Date(iso + 'T12:00:00')
  return addDaysIso(iso, -((d.getDay() + 6) % 7))
}

export async function loadProgram(id: string) {
  const [p, w] = await Promise.all([
    supabase.from('programs').select('*').eq('id', id).single(),
    supabase.from('program_workouts').select('*').eq('program_id', id).order('position'),
  ])
  return { program: p.data as Program, workouts: (w.data ?? []) as PWorkout[] }
}

/**
 * Copy a template to a client and put its workouts on the calendar.
 * `days[i]` is the weekday (0 = Monday) for workout i. Weeks start on the Monday of `start`.
 */
export async function assignProgram(templateId: string, clientId: string, start: string, days: number[]) {
  const { program, workouts } = await loadProgram(templateId)
  const { data: copy, error } = await supabase.from('programs').insert({
    client_id: clientId, title: program.title, location: program.location, weeks: program.weeks, notes: program.notes, start_date: start,
    ...(program.progression ? { progression: program.progression } : {}),
  }).select().single()
  if (error || !copy) throw new Error(error?.message ?? 'Could not copy the program')
  const { data: ws, error: e2 } = await supabase.from('program_workouts').insert(
    workouts.map((w, i) => ({ program_id: copy.id, title: w.title, position: i, notes: w.notes, exercises: w.exercises })),
  ).select()
  if (e2) throw new Error(e2.message)
  await scheduleWorkouts(clientId, (ws ?? []) as PWorkout[], start, program.weeks, days)
  return copy as Program
}

export async function scheduleWorkouts(clientId: string, ws: PWorkout[], start: string, weeks: number, days: number[]) {
  const monday = mondayOf(start)
  const rows: { client_id: string; workout_id: string; on_date: string }[] = []
  const sorted = [...ws].sort((a, b) => a.position - b.position)
  for (let wk = 0; wk < weeks; wk++) {
    sorted.forEach((w, i) => {
      const date = addDaysIso(monday, wk * 7 + (days[i] ?? i))
      if (date >= start) rows.push({ client_id: clientId, workout_id: w.id, on_date: date })
    })
  }
  if (rows.length) {
    const { error } = await supabase.from('workout_days').insert(rows)
    if (error) throw new Error(error.message)
  }
}

/**
 * Delete a program.
 * A template goes for good: clients train from their own copies, so nothing of theirs points at it.
 * A client's copy comes off their app and calendar, but its row stays (archived) because their
 * logged sets are stored by exercise position and need it to show the exercise names.
 */
export async function deleteProgram(p: Pick<Program, 'id' | 'client_id'>) {
  const check = (e: { message: string } | null) => { if (e) throw new Error(e.message) }
  if (!p.client_id) { check((await supabase.from('programs').delete().eq('id', p.id)).error); return }
  const { data: ws, error } = await supabase.from('program_workouts').select('id').eq('program_id', p.id)
  check(error)
  const ids = (ws ?? []).map((w) => w.id as string)
  // Calendar first: if this fails the program is still listed, so it can be tried again.
  if (ids.length) check((await supabase.from('workout_days').delete().in('workout_id', ids).is('done_at', null)).error)
  check((await supabase.from('programs').update({ archived: true }).eq('id', p.id)).error)
}

/** Spread n workouts over the week: 3 → Mon Wed Fri, 4 → Mon Tue Thu Fri */
export function defaultDays(n: number) {
  const patterns: Record<number, number[]> = { 1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] }
  return patterns[Math.min(n, 7)] ?? Array.from({ length: n }, (_, i) => i % 7)
}

export const secOf = (e: Exercise): Section => e.section ?? 'main'

export interface Block { section: Section; group?: string; kind?: GroupKind; rounds: number; rest: string; letter: string; items: { e: Exercise; i: number; code: string }[] }

/** Splits a workout into its blocks, warm-up first, keeping each exercise's index in the saved list. */
export function blocksOf(ex: Exercise[]): Block[] {
  const order: Record<Section, number> = { warmup: 0, main: 1, finisher: 2 }
  const sorted = ex.map((e, i) => ({ e, i })).sort((a, b) => order[secOf(a.e)] - order[secOf(b.e)] || a.i - b.i)
  const out: Block[] = []
  for (const it of sorted) {
    const last = out[out.length - 1]
    if (it.e.group && last && last.group === it.e.group && last.section === secOf(it.e)) { last.items.push({ ...it, code: '' }); continue }
    out.push({ section: secOf(it.e), group: it.e.group || undefined, kind: it.e.group ? it.e.kind ?? 'superset' : undefined,
      rounds: Math.max(1, parseInt(it.e.group ? it.e.rounds || it.e.sets : it.e.sets) || 3), rest: (it.e.group ? it.e.groupRest : it.e.rest) || '', letter: '', items: [{ ...it, code: '' }] })
  }
  out.forEach((b, k) => { b.letter = String.fromCharCode(65 + (k % 26)); b.items.forEach((x, n) => { x.code = b.group ? b.letter + (n + 1) : b.letter }) })
  return out
}

/** Seconds from things like 90s, 90, 1:30, 2 min, 1.5 min. 0 when there is no rest. */
export function restSeconds(s?: string) {
  if (!s) return 0
  const t = s.trim().toLowerCase()
  const mmss = t.match(/^(\d+):(\d{1,2})$/)
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2])
  const n = parseFloat(t)
  if (!isFinite(n)) return 0
  return /m/.test(t) && !/ms/.test(t) ? Math.round(n * 60) : Math.round(n)
}
export const clock = (sec: number) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`

/** Which week of the program a date falls in, from 1. */
export function weekOf(p: Pick<Program, 'start_date' | 'weeks'>, iso: string) {
  if (!p.start_date) return 1
  return Math.min(p.weeks, Math.max(1, Math.floor((new Date(iso + 'T12:00:00').getTime() - new Date(p.start_date + 'T12:00:00').getTime()) / (7 * 86400000)) + 1))
}

/** Sets, reps and effort for an exercise in a given week, using the weekly progression when it follows it. */
export function planFor(e: Exercise, step?: WeekStep | null) {
  const use = e.follow && step
  return { sets: (use && step.sets) || e.sets, reps: (use && step.reps) || e.reps, rpe: (use && step.rpe) || e.rpe || '' }
}

/** A short target, like "3 × 10 each side" or "30 sec". */
export function targetText(e: Exercise, step?: WeekStep | null, inCircuit = false) {
  const p = planFor(e, step)
  const reps = e.timed && /^\d+$/.test(p.reps.trim()) ? `${p.reps} sec` : p.reps
  const each = e.side ? ' each side' : ''
  return inCircuit || !p.sets ? `${reps}${each}` : `${p.sets} × ${reps}${each}`
}

/** The extras shown beside an exercise: tempo, effort, suggested weight. */
export function extrasOf(e: Exercise, step?: WeekStep | null) {
  const p = planFor(e, step)
  return [e.tempo && `tempo ${e.tempo}`, p.rpe && `RPE ${p.rpe}`, e.weight && e.weight].filter(Boolean) as string[]
}

export const newGroupId = () => Math.random().toString(36).slice(2, 8)
