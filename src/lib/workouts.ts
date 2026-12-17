import { supabase } from './supabase'
import { addDaysIso } from './schedule'

export interface Exercise { name: string; sets: string; reps: string; rest?: string; video?: string; notes?: string }
export interface Program { id: string; coach_id: string; client_id: string | null; title: string; location: string; weeks: number; notes: string | null; start_date: string | null; archived: boolean; created_at: string }
export interface PWorkout { id: string; program_id: string; title: string; position: number; notes: string | null; exercises: Exercise[] }
export interface WDay { id: string; client_id: string; workout_id: string; on_date: string; done_at: string | null }
export interface SetLog { reps?: string; weight?: string; done?: boolean }
export interface WLog { id: string; client_id: string; workout_id: string | null; day_id: string | null; title: string; done_on: string; sets: Record<string, SetLog[]>; quick: boolean; notes: string | null; created_at: string }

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

/** Spread n workouts over the week: 3 → Mon Wed Fri, 4 → Mon Tue Thu Fri */
export function defaultDays(n: number) {
  const patterns: Record<number, number[]> = { 1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] }
  return patterns[Math.min(n, 7)] ?? Array.from({ length: n }, (_, i) => i % 7)
}
