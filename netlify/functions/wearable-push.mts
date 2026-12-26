import { admin, json } from '../lib/shared.mts'

// The Apple Health Shortcut posts here each morning with her personal code.
// It sends steps (yesterday), sleep (last night), HRV and resting heart rate.

const n = (v: unknown) => {
  if (v == null || v === '') return null
  const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, '').replace(/[^0-9.-]/g, ' ').trim().split(/\s+/)[0])
  return isFinite(x) ? x : null
}

// "7 hr 25 min", "7h 25m", "7:25:00" or a list of those or of seconds: total minutes, or null for a bare number.
function textMinutes(v: unknown): number | null {
  if (Array.isArray(v)) {
    const parts = v.map((x) => textMinutes(x) ?? (n(x) != null ? (n(x)! > 1440 ? n(x)! / 60 : n(x)!) : null)).filter((x): x is number => x != null)
    return parts.length ? Math.round(parts.reduce((a, c) => a + c, 0)) : null
  }
  if (typeof v !== 'string') return null
  const t = v.toLowerCase()
  const clock = t.match(/^\s*(\d+):(\d{1,2})(?::(\d{1,2}))?\s*$/)
  if (clock) return Math.round(+clock[1] * 60 + +clock[2] + (clock[3] ? +clock[3] / 60 : 0))
  const h = t.match(/([\d.]+)\s*(?:h|hr|hrs|hour|hours)\b/), m = t.match(/([\d.]+)\s*(?:m|min|mins|minute|minutes)\b/), sec = t.match(/([\d.]+)\s*(?:s|sec|secs|second|seconds)\b/)
  if (!h && !m && !sec) return null
  return Math.round((h ? +h[1] * 60 : 0) + (m ? +m[1] : 0) + (sec ? +sec[1] / 60 : 0))
}

function toList(v: unknown): unknown[] {
  if (Array.isArray(v)) return v
  if (typeof v === 'string' && v.includes('\n')) return v.split('\n').map((x) => x.trim()).filter(Boolean)
  return v == null || v === '' ? [] : [v]
}

// Shortcuts may send ISO dates or text like "26 Dec 2026 at 10:42 pm". Only the gaps between them matter here.
function when(v: unknown): number | null {
  if (typeof v === 'number') return v > 1e12 ? v : v * 1000
  if (typeof v !== 'string') return null
  const t = Date.parse(v.replace(/\s+at\s+/i, ' ').replace(/\u202f/g, ' '))
  return isFinite(t) ? t : null
}

/** Total minutes covered by the pieces of sleep, counting overlaps once. Null if the dates can't be read. */
function unionMinutes(starts: unknown, ends: unknown): number | null {
  const a = toList(starts).map(when), z = toList(ends).map(when)
  const pieces = a.map((s, i) => [s, z[i]] as const).filter((p): p is readonly [number, number] => p[0] != null && p[1] != null && p[1] > p[0]).sort((x, y) => x[0] - y[0])
  if (!pieces.length) return null
  let total = 0, [cs, ce] = pieces[0]
  for (const [s, e] of pieces.slice(1)) {
    if (s <= ce) ce = Math.max(ce, e)
    else { total += ce - cs; cs = s; ce = e }
  }
  total += ce - cs
  return Math.round(total / 60000)
}

function dayIn(tz: string, offsetDays = 0) {
  const d = new Date(Date.now() - offsetDays * 86400000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Send a POST' }, 405)
  const raw = await req.text()
  let b: Record<string, unknown> = {}
  try { b = JSON.parse(raw) } catch { b = Object.fromEntries(new URLSearchParams(raw)) }
  const code = String(b.code ?? '').trim().toUpperCase()
  if (!code) return json({ error: 'Missing your code' }, 400)
  const { data: link } = await admin.from('wearable_links').select('client_id').eq('provider', 'apple').eq('push_code', code).maybeSingle()
  if (!link) return json({ error: 'That code is not recognised. Copy it again from the app.' }, 404)
  const { data: p } = await admin.from('profiles').select('timezone').eq('id', link.client_id).single()
  const tz = p?.timezone || 'Australia/Sydney'

  // Sleep can come in hours or minutes, as text like "7 hr 25 min" or "7:25:00", or as a list of pieces.
  let sleep = n(b.sleep_minutes) ?? textMinutes(b.sleep)
  if (sleep == null && n(b.sleep_hours) != null) sleep = Math.round(n(b.sleep_hours)! * 60)
  // A bare number: up to 24 is hours, up to 1,440 is minutes, more is seconds (what Shortcuts gives for durations).
  if (sleep == null && n(b.sleep) != null) { const s = n(b.sleep)!; sleep = Math.round(s <= 24 ? s * 60 : s <= 1440 ? s : s / 60) }
  // Best: the start and end of each piece of sleep. Watch, phone and apps often record the same night twice,
  // so overlapping pieces are merged and only counted once.
  const merged = unionMinutes(b.sleep_starts, b.sleep_ends)
  if (merged != null) sleep = merged
  let note: string | null = null
  if (sleep != null && sleep > 16 * 60) { note = `Sleep came through as ${Math.floor(sleep / 60)}h ${sleep % 60}m, which looks doubled, so it wasn't saved. Check the Shortcut sends sleep_starts and sleep_ends.`; sleep = null }
  const today = { client_id: link.client_id, day: dayIn(tz), source: 'apple', updated_at: new Date().toISOString() } as Record<string, unknown>
  if (sleep != null) today.sleep_minutes = sleep
  if (n(b.hrv) != null) today.hrv = Math.round(n(b.hrv)! * 10) / 10
  if (n(b.resting_hr) != null) today.resting_hr = Math.round(n(b.resting_hr)!)
  const yesterday = { client_id: link.client_id, day: dayIn(tz, 1), source: 'apple', updated_at: new Date().toISOString() } as Record<string, unknown>
  if (n(b.steps) != null) yesterday.steps = Math.round(n(b.steps)!)
  if (n(b.active_minutes) != null) yesterday.active_minutes = Math.round(n(b.active_minutes)!)

  for (const row of [today, yesterday]) {
    if (Object.keys(row).length <= 4) continue
    const { error } = await admin.from('wearable_days').upsert(row, { onConflict: 'client_id,day,source' })
    if (error) return json({ error: error.message }, 500)
  }
  const now = new Date().toISOString()
  await admin.from('wearable_links').update({ last_sync_at: now, last_error: note }).eq('client_id', link.client_id).eq('provider', 'apple')
  await admin.from('wearable_links').update({ connected_at: now }).eq('client_id', link.client_id).eq('provider', 'apple').is('connected_at', null)
  return json({ ok: true, message: note ? 'Sent to Sammie, but sleep looked doubled so it was left out' : 'Sent to Sammie 🤎', sleep_minutes: sleep })
}
