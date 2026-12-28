/** Set aside for now: false hides the wearable card from clients and the empty one from the coach. Turn back on by making this true. */
export const SHOW_WEARABLES: boolean = false

import { supabase } from './supabase'

export interface WearDay { client_id: string; day: string; source: string; hrv: number | null; resting_hr: number | null; sleep_minutes: number | null; deep_minutes: number | null; sleep_score: number | null; readiness: number | null; steps: number | null; active_minutes: number | null }
export interface WearLink { client_id: string; provider: 'oura' | 'whoop' | 'apple'; connected_at: string | null; last_sync_at: string | null; last_error: string | null }

export const SOURCE_NAME: Record<string, string> = { oura: 'Oura Ring', whoop: 'WHOOP', apple: 'Apple Health' }

export async function loadWearables(clientId: string, days = 21) {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)
  const [{ data: links }, { data: rows }] = await Promise.all([
    supabase.from('wearable_links').select('client_id, provider, connected_at, last_sync_at, last_error').eq('client_id', clientId),
    supabase.from('wearable_days').select('*').eq('client_id', clientId).gte('day', since).order('day'),
  ])
  return { links: (links ?? []) as WearLink[], days: (rows ?? []) as WearDay[] }
}

export const hm = (m: number | null) => (m == null ? '–' : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`)

type Key = 'hrv' | 'resting_hr' | 'sleep_minutes' | 'deep_minutes' | 'sleep_score' | 'readiness' | 'steps' | 'active_minutes'

/** The newest value of each number from her main device, with a 7-day average to compare against. */
export function summary(links: WearLink[], days: WearDay[]) {
  const live = links.filter((l) => l.connected_at).sort((a, b) => (b.last_sync_at ?? '').localeCompare(a.last_sync_at ?? ''))
  const source = live[0]?.provider ?? days[days.length - 1]?.source
  if (!source) return null
  const rows = days.filter((d) => d.source === source)
  const latest = (k: Key, beforeToday = false) => {
    const today = new Date().toISOString().slice(0, 10)
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i][k] != null && (!beforeToday || rows[i].day < today)) return { v: rows[i][k] as number, day: rows[i].day }
    return null
  }
  const avg = (k: Key) => {
    const v = rows.slice(-8, -1).map((r) => r[k]).filter((x): x is number => x != null)
    return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null
  }
  const steps = latest('steps', true) ?? latest('steps')
  return {
    source, link: live[0] ?? null, rows,
    hrv: latest('hrv'), hrvAvg: avg('hrv'), rhr: latest('resting_hr'), rhrAvg: avg('resting_hr'),
    sleep: latest('sleep_minutes'), deep: latest('deep_minutes'), sleepScore: latest('sleep_score'),
    readiness: latest('readiness'), readinessAvg: avg('readiness'),
    steps, stepsAvg: avg('steps'), active: latest('active_minutes', true) ?? latest('active_minutes'),
  }
}
