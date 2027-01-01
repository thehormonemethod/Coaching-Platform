import { admin } from './shared.mts'

// The coach's Google Calendar: sign-in, keys, reading events and writing booked calls.
// Keys never leave the server, and event details are only ever returned to the coach herself.

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN = 'https://oauth2.googleapis.com/token'
const API = 'https://www.googleapis.com/calendar/v3'
const S = 'https://www.googleapis.com/auth/'
/** See events on all her calendars, list those calendars, and add or change events on her own. */
const SCOPES = [S + 'calendar.events.readonly', S + 'calendar.calendarlist.readonly', S + 'calendar.events.owned']

const id = () => process.env.GOOGLE_CLIENT_ID || ''
const secret = () => process.env.GOOGLE_CLIENT_SECRET || ''
export const googleReady = () => Boolean(id() && secret())
export const googleCallback = (origin: string) => `${origin}/.netlify/functions/google-callback`

export interface GLink { coach_id: string; access_token: string | null; refresh_token: string | null; expires_at: string | null; account: string | null; hidden_calendars: string[]; connected_at: string | null; last_error: string | null }
export interface GCal { id: string; name: string; colour: string; primary: boolean; on: boolean }
export interface GEvent { id: string; cal: string; title: string; start: string; end: string; allDay: boolean; busy: boolean }

/** Google says the connection is gone for good, so she has to sign in again. */
export class Reconnect extends Error {}
export class GoogleError extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status } }

const b64url = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString('base64url')
const random = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)))

export async function googleSignInUrl(coachId: string, origin: string) {
  const state = random(24), verifier = random(48)
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const { error } = await admin.from('google_links').upsert({ coach_id: coachId, oauth_state: state, oauth_started_at: new Date().toISOString(), pkce_verifier: verifier }, { onConflict: 'coach_id' })
  if (error) throw new Error(error.message)
  return `${AUTH}?${new URLSearchParams({
    response_type: 'code', client_id: id(), redirect_uri: googleCallback(origin), scope: SCOPES.join(' '), state,
    access_type: 'offline', prompt: 'consent', code_challenge: challenge, code_challenge_method: 'S256',
  })}`
}

async function tokenCall(form: Record<string, string>) {
  const res = await fetch(TOKEN, { method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...form, client_id: id(), client_secret: secret() }) })
  const b = await res.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string }
  if (!res.ok || !b.access_token) {
    if (b.error === 'invalid_grant') throw new Reconnect('Google needs connecting again')
    throw new Error(`Google sign-in failed (${res.status}${b.error ? `: ${b.error}` : ''})`)
  }
  return b as { access_token: string; refresh_token?: string; expires_in?: number; scope?: string }
}
const expiry = (secs?: number) => new Date(Date.now() + ((secs ?? 3600) - 120) * 1000).toISOString()

/** Google sent her back with a code: swap it for keys and save them. */
export async function finishGoogle(state: string, code: string, origin: string) {
  const { data: l } = await admin.from('google_links').select('coach_id, oauth_started_at, pkce_verifier').eq('oauth_state', state).maybeSingle()
  if (!l || Date.now() - Date.parse(l.oauth_started_at ?? '') > 15 * 60000) throw new Error('expired')
  await admin.from('google_links').update({ oauth_state: null, pkce_verifier: null }).eq('coach_id', l.coach_id) // works once
  const t = await tokenCall({ grant_type: 'authorization_code', code, redirect_uri: googleCallback(origin), code_verifier: l.pkce_verifier ?? '' })
  const given = (t.scope ?? '').split(' ')
  if (!SCOPES.every((s) => given.includes(s)) || !t.refresh_token) throw new Error('boxes')
  const cals = await listCalendars(t.access_token)
  const { error } = await admin.from('google_links').update({
    access_token: t.access_token, refresh_token: t.refresh_token, expires_at: expiry(t.expires_in), connected_at: new Date().toISOString(), last_error: null,
    account: b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cals.find((c) => c.primary)?.id ?? ''))).slice(0, 16),
    hidden_calendars: cals.filter((c) => !c.selected && !c.primary).map((c) => c.id), // start with the ones she has ticked in Google
  }).eq('coach_id', l.coach_id)
  if (error) throw new Error(error.message)
}

export async function googleLink(coachId: string): Promise<GLink | null> {
  const { data, error } = await admin.from('google_links').select('*').eq('coach_id', coachId).maybeSingle()
  if (error) throw new Error(error.message)
  return data?.connected_at && data.refresh_token ? data as GLink : null
}

async function access(l: GLink) {
  if (l.access_token && l.expires_at && Date.parse(l.expires_at) > Date.now()) return l.access_token
  try {
    const t = await tokenCall({ grant_type: 'refresh_token', refresh_token: l.refresh_token ?? '' })
    l.access_token = t.access_token; l.expires_at = expiry(t.expires_in)
    await admin.from('google_links').update({ access_token: l.access_token, expires_at: l.expires_at, last_error: null }).eq('coach_id', l.coach_id)
    return t.access_token
  } catch (e) {
    if (e instanceof Reconnect) await admin.from('google_links').update({ last_error: e.message }).eq('coach_id', l.coach_id)
    throw e
  }
}

async function call<T>(token: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(API + path, { method: init.method ?? 'GET', signal: AbortSignal.timeout(8000), headers: { authorization: `Bearer ${token}`, ...(init.body ? { 'content-type': 'application/json' } : {}) }, body: init.body ? JSON.stringify(init.body) : undefined })
  if (res.status === 204) return undefined as T
  const b = await res.json().catch(() => ({})) as { error?: { message?: string } }
  if (!res.ok) throw new GoogleError(res.status, `Google Calendar said: ${b.error?.message ?? res.status}`)
  return b as T
}

async function listCalendars(token: string) {
  const r = await call<{ items?: { id: string; summary: string; summaryOverride?: string; backgroundColor?: string; primary?: boolean; selected?: boolean }[] }>(token, '/users/me/calendarList?maxResults=250')
  return (r.items ?? []).map((c) => ({ id: c.id, name: c.summaryOverride || c.summary, colour: c.backgroundColor ?? '#7E6478', primary: !!c.primary, selected: !!c.selected }))
}

export async function calendars(l: GLink): Promise<GCal[]> {
  const all = await listCalendars(await access(l))
  return all.map((c) => ({ id: c.id, name: c.primary ? 'My calendar' : c.name, colour: c.colour, primary: c.primary, on: !l.hidden_calendars.includes(c.id) })).sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name))
}

interface RawEvent { id: string; status?: string; summary?: string; transparency?: string; eventType?: string; hangoutLink?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string }; attendees?: { self?: boolean; responseStatus?: string }[]; conferenceData?: { createRequest?: { status?: { statusCode?: string } } } }

/** Events between two moments on the calendars given. Throws if any of them can't be read, so a gap never looks like free time. */
export async function events(l: GLink, cals: string[], from: number, to: number): Promise<GEvent[]> {
  const token = await access(l)
  const lists = await Promise.all(cals.map(async (cal) => {
    const out: GEvent[] = []
    let page = ''
    do {
      const q = new URLSearchParams({ singleEvents: 'true', maxResults: '2500', timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), fields: 'nextPageToken,items(id,status,summary,transparency,eventType,start,end,attendees(self,responseStatus))', ...(page ? { pageToken: page } : {}) })
      const r = await call<{ items?: RawEvent[]; nextPageToken?: string }>(token, `/calendars/${encodeURIComponent(cal)}/events?${q}`)
      for (const e of r.items ?? []) {
        if (e.status === 'cancelled' || !e.start || !e.end || e.eventType === 'workingLocation') continue
        if (e.attendees?.some((a) => a.self && a.responseStatus === 'declined')) continue
        const allDay = Boolean(e.start.date)
        out.push({ id: e.id, cal, title: e.summary || '(No title)', start: (e.start.dateTime ?? e.start.date)!, end: (e.end.dateTime ?? e.end.date)!, allDay, busy: e.transparency !== 'transparent' })
      }
      page = r.nextPageToken ?? ''
    } while (page)
    return out
  }))
  return lists.flat()
}

export interface CallEvent { id: string; title: string; about: string; start: string; end: string; timezone: string; guest: string | null; meet: boolean }

/** Put a booked call in her Google Calendar. Google emails the client the invite. */
export async function addEvent(l: GLink, c: CallEvent) {
  const token = await access(l)
  const e = await call<RawEvent>(token, '/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all', { method: 'POST', body: {
    id: c.id, summary: c.title, description: c.about, start: { dateTime: c.start, timeZone: c.timezone }, end: { dateTime: c.end, timeZone: c.timezone },
    attendees: c.guest ? [{ email: c.guest }] : [], guestsCanInviteOthers: false,
    ...(c.meet ? { conferenceData: { createRequest: { requestId: c.id, conferenceSolutionKey: { type: 'hangoutsMeet' } } } } : {}),
  } })
  let url = e.hangoutLink ?? null
  for (let i = 0; c.meet && !url && i < 3; i++) { // Google sometimes makes the video link a moment later
    await new Promise((r) => setTimeout(r, 700))
    url = (await getEvent(l, c.id))?.hangoutLink ?? null
  }
  return url
}
export async function moveEvent(l: GLink, eventId: string, start: string, end: string, timezone: string) {
  await call(await access(l), `/calendars/primary/events/${eventId}?sendUpdates=all`, { method: 'PATCH', body: { start: { dateTime: start, timeZone: timezone }, end: { dateTime: end, timeZone: timezone } } })
}
/** Already gone counts as done. */
export async function removeEvent(l: GLink, eventId: string) {
  try { await call(await access(l), `/calendars/primary/events/${eventId}?sendUpdates=all`, { method: 'DELETE' }) } catch (e) { if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e }
}
/** Null when it has been deleted. */
export async function getEvent(l: GLink, eventId: string): Promise<RawEvent | null> {
  try {
    const e = await call<RawEvent>(await access(l), `/calendars/primary/events/${eventId}`)
    return e.status === 'cancelled' ? null : e
  } catch (e) { if (e instanceof GoogleError && (e.status === 404 || e.status === 410)) return null; throw e }
}

export async function disconnectGoogle(coachId: string) {
  const { data: l } = await admin.from('google_links').select('refresh_token').eq('coach_id', coachId).maybeSingle()
  if (l?.refresh_token) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: l.refresh_token }), signal: AbortSignal.timeout(8000) }).catch(() => null)
  const { error } = await admin.from('google_links').delete().eq('coach_id', coachId)
  if (error) throw new Error(error.message)
}
