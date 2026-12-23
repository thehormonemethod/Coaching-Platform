import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { Checkin, Metric, Profile } from './types'

/** Tiny fetch hook: re-run `load` with reload(). */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const run = useCallback(() => { load().then(setData).catch((e) => setError(String(e.message ?? e))) }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run() }, [run])
  return { data, error, reload: run }
}

export async function getClients(includeArchived = false) {
  let q = supabase.from('profiles').select('*').eq('role', 'client').order('full_name')
  if (!includeArchived) q = q.neq('status', 'archived')
  const { data } = await q
  return (data as Profile[]) ?? []
}

export async function lastCheckins() {
  const { data } = await supabase.from('checkins').select('id, client_id, submitted_at, reviewed_at').neq('kind', 'weighin').order('submitted_at', { ascending: false }).limit(1000)
  const map: Record<string, Pick<Checkin, 'id' | 'submitted_at' | 'reviewed_at'>> = {}
  for (const c of (data ?? []) as Checkin[]) if (!map[c.client_id]) map[c.client_id] = c
  return map
}

/** First and latest value for each metric, for "change since start" */
export async function metricSummary(clientId: string) {
  const { data } = await supabase.from('metric_entries').select('*').eq('client_id', clientId).order('measured_on')
  const out: Record<string, { first: Metric; last: Metric; all: Metric[] }> = {}
  for (const m of (data ?? []) as Metric[]) {
    if (!out[m.metric]) out[m.metric] = { first: m, last: m, all: [] }
    out[m.metric].last = m
    out[m.metric].all.push(m)
  }
  return out
}

export async function weightChanges() {
  const { data } = await supabase.from('metric_entries').select('client_id, value, measured_on').eq('metric', 'weight').order('measured_on')
  const out: Record<string, { first: number; last: number }> = {}
  for (const m of (data ?? []) as Metric[]) {
    out[m.client_id] = out[m.client_id] ? { ...out[m.client_id], last: Number(m.value) } : { first: Number(m.value), last: Number(m.value) }
  }
  return out
}

export function fmtChange(a: number, b: number, unit = 'kg') {
  const d = Math.round((b - a) * 10) / 10
  if (d === 0) return `0 ${unit}`
  return `${d > 0 ? '+' : '−'}${Math.abs(d)} ${unit}`
}

/** Current (newest) protocol per client, for end dates */
export async function currentProtocols() {
  const { data } = await supabase.from('protocols').select('id, client_id, title, ends_on, created_at').eq('status', 'live').order('created_at', { ascending: false })
  const map: Record<string, { id: string; title: string; ends_on: string | null }> = {}
  for (const p of (data ?? []) as { id: string; client_id: string; title: string; ends_on: string | null }[]) if (!map[p.client_id]) map[p.client_id] = p
  return map
}

export function daysUntil(day: string) {
  const d = new Date(day + 'T00:00:00').getTime()
  const t = new Date(); t.setHours(0, 0, 0, 0)
  return Math.round((d - t.getTime()) / 86400000)
}
