import { admin } from './shared.mts'

// Oura and WHOOP: sign-in links, keys and daily numbers. Apple Health arrives by Shortcut (wearable-push).
// Keys are read here only; the app can never read access_token or refresh_token.

export type Provider = 'oura' | 'whoop'
export interface Link { client_id: string; provider: string; access_token: string | null; refresh_token: string | null; expires_at: string | null }
export interface Day { client_id: string; day: string; source: string; hrv?: number | null; resting_hr?: number | null; sleep_minutes?: number | null; deep_minutes?: number | null; sleep_score?: number | null; readiness?: number | null; steps?: number | null; active_minutes?: number | null }

const CFG = {
  oura: {
    auth: 'https://cloud.ouraring.com/oauth/authorize',
    token: 'https://api.ouraring.com/oauth/token',
    scope: 'daily heartrate personal',
    id: () => process.env.OURA_CLIENT_ID || '', secret: () => process.env.OURA_CLIENT_SECRET || '',
  },
  whoop: {
    auth: 'https://api.prod.whoop.com/oauth/oauth2/auth',
    token: 'https://api.prod.whoop.com/oauth/oauth2/token',
    scope: 'offline read:recovery read:sleep read:cycles',
    id: () => process.env.WHOOP_CLIENT_ID || '', secret: () => process.env.WHOOP_CLIENT_SECRET || '',
  },
} as const

export const ready = (p: Provider) => Boolean(CFG[p].id() && CFG[p].secret())
export const NAME: Record<string, string> = { oura: 'Oura', whoop: 'WHOOP', apple: 'Apple Health' }

const b64url = (buf: ArrayBuffer | Uint8Array) => Buffer.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf)).toString('base64url')
const random = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)))

export const callbackUrl = (origin: string) => `${origin}/.netlify/functions/wearable-callback`

/** Start a sign-in: remember a one-time state (and PKCE code for Oura), return the provider's sign-in page. */
export async function authorizeUrl(clientId: string, p: Provider, origin: string) {
  const state = random(24)
  const verifier = random(48)
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const { error } = await admin.from('wearable_links').upsert({ client_id: clientId, provider: p, oauth_state: state, pkce_verifier: verifier }, { onConflict: 'client_id,provider' })
  if (error) throw new Error(error.message)
  const q = new URLSearchParams({ response_type: 'code', client_id: CFG[p].id(), redirect_uri: callbackUrl(origin), scope: CFG[p].scope, state })
  if (p === 'oura') { q.set('code_challenge', challenge); q.set('code_challenge_method', 'S256') }
  return `${CFG[p].auth}?${q}`
}

async function tokenCall(p: Provider, form: Record<string, string>) {
  const res = await fetch(CFG[p].token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...form, client_id: CFG[p].id(), client_secret: CFG[p].secret() }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.access_token) throw new Error(`${NAME[p]} sign-in failed (${res.status}${body.error ? `: ${body.error}` : ''})`)
  return body as { access_token: string; refresh_token?: string; expires_in?: number }
}

/** The provider sent her back with a code: swap it for keys and save them. */
export async function finishSignIn(state: string, code: string, origin: string) {
  const { data: link } = await admin.from('wearable_links').select('client_id, provider, pkce_verifier').eq('oauth_state', state).maybeSingle()
  if (!link) throw new Error('This sign-in link has expired. Please try connecting again.')
  const p = link.provider as Provider
  const t = await tokenCall(p, { grant_type: 'authorization_code', code, redirect_uri: callbackUrl(origin), ...(p === 'oura' ? { code_verifier: link.pkce_verifier ?? '' } : {}) })
  await admin.from('wearable_links').update({
    access_token: t.access_token, refresh_token: t.refresh_token ?? null,
    expires_at: t.expires_in ? new Date(Date.now() + (t.expires_in - 120) * 1000).toISOString() : null,
    oauth_state: null, pkce_verifier: null, connected_at: new Date().toISOString(), last_error: null,
  }).eq('client_id', link.client_id).eq('provider', p)
  return { clientId: link.client_id as string, provider: p }
}

/** A working access key, refreshing it first if it has run out. Refresh keys only work once, so save the new one. */
async function accessFor(l: Link): Promise<string> {
  const p = l.provider as Provider
  if (l.access_token && (!l.expires_at || new Date(l.expires_at).getTime() > Date.now())) return l.access_token
  if (!l.refresh_token) throw new Error(`${NAME[p]} needs connecting again`)
  const t = await tokenCall(p, { grant_type: 'refresh_token', refresh_token: l.refresh_token, ...(p === 'whoop' ? { scope: 'offline' } : {}) })
  const expires_at = t.expires_in ? new Date(Date.now() + (t.expires_in - 120) * 1000).toISOString() : null
  await admin.from('wearable_links').update({ access_token: t.access_token, refresh_token: t.refresh_token ?? l.refresh_token, expires_at }).eq('client_id', l.client_id).eq('provider', p)
  return t.access_token
}

async function getAll(url: string, token: string, listKey: 'data' | 'records', nextParam: 'next_token' | 'nextToken') {
  const out: Record<string, unknown>[] = []
  let next: string | null = null
  for (let i = 0; i < 10; i++) {
    const u = new URL(url)
    if (next) u.searchParams.set(nextParam, next)
    const res = await fetch(u, { headers: { authorization: `Bearer ${token}` } })
    if (res.status === 401) throw new Error('Not allowed (401). Please connect again.')
    if (!res.ok) throw new Error(`${u.hostname} said ${res.status}`)
    const body = await res.json()
    out.push(...((body[listKey] ?? []) as Record<string, unknown>[]))
    next = body.next_token ?? null
    if (!next) break
  }
  return out
}

const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null)
const mins = (secs: unknown) => (num(secs) == null ? null : Math.round((secs as number) / 60))
const isoMinus = (days: number) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)

async function ouraDays(clientId: string, token: string, days: number): Promise<Day[]> {
  const start = isoMinus(days), end = isoMinus(-1)
  const base = 'https://api.ouraring.com/v2/usercollection/'
  const q = `?start_date=${start}&end_date=${end}`
  const [sleepScores, sleeps, readiness, activity] = await Promise.all([
    getAll(base + 'daily_sleep' + q, token, 'data', 'next_token'),
    getAll(base + 'sleep' + q, token, 'data', 'next_token'),
    getAll(base + 'daily_readiness' + q, token, 'data', 'next_token'),
    getAll(base + 'daily_activity' + q, token, 'data', 'next_token'),
  ])
  const by: Record<string, Day> = {}
  const d = (day: string) => (by[day] ??= { client_id: clientId, day, source: 'oura' })
  for (const s of sleepScores) if (s.day) d(s.day as string).sleep_score = num(s.score)
  for (const r of readiness) if (r.day) d(r.day as string).readiness = num(r.score)
  for (const a of activity) if (a.day) {
    const row = d(a.day as string)
    row.steps = num(a.steps)
    const act = (num(a.high_activity_time) ?? 0) + (num(a.medium_activity_time) ?? 0)
    row.active_minutes = act ? Math.round(act / 60) : null
  }
  // The main night's sleep (skip naps): longest period per day.
  const main: Record<string, Record<string, unknown>> = {}
  for (const s of sleeps) {
    const day = s.day as string; if (!day) continue
    if (s.type && s.type !== 'long_sleep' && s.type !== 'sleep') continue
    if (!main[day] || (num(s.total_sleep_duration) ?? 0) > (num(main[day].total_sleep_duration) ?? 0)) main[day] = s
  }
  for (const [day, s] of Object.entries(main)) {
    const row = d(day)
    row.hrv = num(s.average_hrv)
    row.resting_hr = num(s.lowest_heart_rate)
    row.sleep_minutes = mins(s.total_sleep_duration)
    row.deep_minutes = mins(s.deep_sleep_duration)
  }
  return Object.values(by)
}

/** WHOOP numbers belong to the morning she woke up, in her own time zone. */
function localDay(end: string, offset: string | undefined) {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(offset ?? '')
  const shift = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 600
  return new Date(new Date(end).getTime() + shift * 60000).toISOString().slice(0, 10)
}

async function whoopDays(clientId: string, token: string, days: number): Promise<Day[]> {
  const start = new Date(Date.now() - days * 86400000).toISOString()
  const base = 'https://api.prod.whoop.com/developer/v2/'
  const [sleeps, recs] = await Promise.all([
    getAll(`${base}activity/sleep?limit=25&start=${encodeURIComponent(start)}`, token, 'records', 'nextToken'),
    getAll(`${base}recovery?limit=25&start=${encodeURIComponent(start)}`, token, 'records', 'nextToken'),
  ])
  const by: Record<string, Day> = {}
  const sleepDay: Record<string, string> = {}
  for (const s of sleeps) {
    if (s.nap || !s.end) continue
    const day = localDay(s.end as string, s.timezone_offset as string | undefined)
    sleepDay[s.id as string] = day
    const sc = (s.score ?? {}) as Record<string, unknown>
    const st = (sc.stage_summary ?? {}) as Record<string, unknown>
    const inBed = num(st.total_in_bed_time_milli), awake = num(st.total_awake_time_milli) ?? 0
    by[day] = { client_id: clientId, day, source: 'whoop',
      sleep_minutes: inBed == null ? null : Math.round((inBed - awake) / 60000),
      deep_minutes: num(st.total_slow_wave_sleep_time_milli) == null ? null : Math.round((st.total_slow_wave_sleep_time_milli as number) / 60000),
      sleep_score: num(sc.sleep_performance_percentage) == null ? null : Math.round(sc.sleep_performance_percentage as number) }
  }
  for (const r of recs) {
    const day = sleepDay[r.sleep_id as string]; if (!day) continue
    const sc = (r.score ?? {}) as Record<string, unknown>
    const row = (by[day] ??= { client_id: clientId, day, source: 'whoop' })
    row.readiness = num(sc.recovery_score) == null ? null : Math.round(sc.recovery_score as number)
    row.hrv = num(sc.hrv_rmssd_milli) == null ? null : Math.round((sc.hrv_rmssd_milli as number) * 10) / 10
    row.resting_hr = num(sc.resting_heart_rate)
  }
  return Object.values(by)
}

/** Pull the last few days for one connection and save them. */
export async function syncLink(l: Link, days = 7) {
  const p = l.provider as Provider
  try {
    const token = await accessFor(l)
    const rows = p === 'oura' ? await ouraDays(l.client_id, token, days) : await whoopDays(l.client_id, token, days)
    if (rows.length) {
      const { error } = await admin.from('wearable_days').upsert(rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), { onConflict: 'client_id,day,source' })
      if (error) throw new Error(error.message)
    }
    await admin.from('wearable_links').update({ last_sync_at: new Date().toISOString(), last_error: null }).eq('client_id', l.client_id).eq('provider', p)
    return rows.length
  } catch (e) {
    await admin.from('wearable_links').update({ last_error: (e as Error).message.slice(0, 200) }).eq('client_id', l.client_id).eq('provider', p)
    throw e
  }
}

export async function syncClient(clientId: string, days = 7) {
  const { data } = await admin.from('wearable_links').select('client_id, provider, access_token, refresh_token, expires_at').eq('client_id', clientId).in('provider', ['oura', 'whoop']).not('access_token', 'is', null)
  let n = 0
  for (const l of (data ?? []) as Link[]) n += await syncLink(l, days).catch(() => 0)
  return n
}
