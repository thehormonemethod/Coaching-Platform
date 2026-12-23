import { supabase } from './supabase'

// Cycle tracker: works out cycle day and phase from the logged first days of each period.
const DAY = 86400000
const at = (iso: string) => new Date(iso + 'T12:00:00')
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export interface Phase {
  key: 'period' | 'follicular' | 'ovulation' | 'luteal'
  name: string
  from: number
  to: number
  colour: string
  short: string
  normal: [string, string][]
  tip: string
}

function phasesFor(len: number): Phase[] {
  const ov = Math.max(9, len - 14)
  return [
    { key: 'period', name: 'Period', from: 1, to: 5, colour: '#7E6478', short: 'Rest is productive this week',
      normal: [['Energy', 'Lower, especially days 1 to 3. That is your body doing a lot of work.'], ['Hunger', 'Can go either way. Warm, easy meals help.'], ['Mood', 'Often calmer and more inward once bleeding starts.'], ['Training', 'Walks, mobility and lighter sessions. Lift if you feel good.'], ['The scale', 'Water weight usually starts dropping off.']],
      tip: 'Add iron rich foods like red meat, lentils and spinach, and go easy on yourself. A slower week now is not falling off track.' },
    { key: 'follicular', name: 'Follicular', from: 6, to: ov - 2, colour: '#C8B6C2', short: 'Energy is on the way up',
      normal: [['Energy', 'Rising day by day.'], ['Hunger', 'Usually lower and easier to manage.'], ['Mood', 'Brighter, more motivated and social.'], ['Training', 'A great time to push, try heavier weights or new things.'], ['The scale', 'Often your lightest, least bloated days.']],
      tip: 'Ride the motivation. If there is a new habit you want to start, this is the easiest week to begin it.' },
    { key: 'ovulation', name: 'Ovulation', from: ov - 1, to: ov + 1, colour: '#1F2A3C', short: 'Peak energy and confidence',
      normal: [['Energy', 'Usually at its highest.'], ['Hunger', 'Can dip a little.'], ['Mood', 'Confident and chatty.'], ['Training', 'Strongest days for lifting and intensity.'], ['Body', 'Some notice a mild one sided ache or clear, stretchy discharge.']],
      tip: 'Go for your heaviest sessions this week, and keep protein up to make the most of them.' },
    { key: 'luteal', name: 'Luteal', from: ov + 2, to: len, colour: '#E8D9C5', short: 'Hungrier and slower is normal',
      normal: [['Energy', 'Steady at first, then lower in the last few days.'], ['Hunger', 'Higher. Your body really does burn a bit more now.'], ['Mood', 'Shorter fuse or flatter mood late in this phase is common.'], ['Training', 'Steady work. Sessions can feel harder at the same weight.'], ['The scale', 'Up 1 to 2 kg of water before your period is normal. It is not fat.']],
      tip: 'Lean into protein and fibre at every meal, and add magnesium rich foods like dark chocolate, nuts and seeds. Plan for the hunger instead of fighting it.' },
  ]
}

export interface CycleInfo {
  day: number
  length: number
  phase: Phase
  phases: Phase[]
  nextIso: string
  late: boolean
  history: { from: string; to: string; days: number }[]
}

/** Cycle day and phase on a given date (default today). Null when nothing is logged yet. */
export function cycleInfo(starts: string[], onIso?: string): CycleInfo | null {
  const all = [...new Set(starts)].sort()
  const on = onIso ? at(onIso) : at(isoOf(new Date()))
  const P = all.filter((x) => at(x) <= on)
  if (!P.length) return null
  const lens = P.slice(1).map((x, i) => Math.round((at(x).getTime() - at(P[i]).getTime()) / DAY)).filter((n) => n >= 18 && n <= 45)
  const recent = lens.slice(-3)
  const length = recent.length ? Math.round(recent.reduce((a, b) => a + b, 0) / recent.length) : 28
  const last = at(P[P.length - 1])
  const day = Math.floor((on.getTime() - last.getTime()) / DAY) + 1
  const phases = phasesFor(length)
  const phase = phases.find((p) => day >= p.from && day <= p.to) ?? phases[3]
  const history = P.slice(1).map((x, i) => ({ from: P[i], to: isoOf(new Date(at(x).getTime() - DAY)), days: Math.round((at(x).getTime() - at(P[i]).getTime()) / DAY) })).reverse()
  return { day, length, phase, phases, nextIso: isoOf(new Date(last.getTime() + length * DAY)), late: day > length, history }
}

export function shortDate(iso: string) {
  return at(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
}

export async function loadPeriods(clientId: string) {
  const { data } = await supabase.from('period_starts').select('day').eq('client_id', clientId).order('day')
  return ((data ?? []) as { day: string }[]).map((r) => r.day)
}
