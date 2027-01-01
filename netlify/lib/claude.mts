import { createHash, randomBytes } from 'node:crypto'
import { admin } from './shared.mts'

// Who may use the Claude connector: the coach approves it once in the app, Claude swaps a one-time code for keys,
// and the keys are checked on every request. Only hashes are stored.

export const SCOPE = 'checkins:read'
/** The only place a one-time code is ever sent. Claude on the web, desktop and phone all use it. */
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'
const CODE_MS = 5 * 60000, ACCESS_MS = 3600000, REFRESH_MS = 30 * 86400000
/** If Claude never got our answer it may ask again with the old key. Later than this, the old key turning up means it was copied. */
const RETRY_MS = 60000

const hash = (s: string) => createHash('sha256').update(s).digest('base64url')
const key = () => randomBytes(32).toString('base64url')
const at = (ms: number) => new Date(Date.now() + ms).toISOString()
export const resourceOf = (origin: string) => `${origin}/mcp`

/** A problem with a plain message that is fine to show. */
export class Refuse extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code } }

function check(error: { code?: string; message: string } | null) {
  if (!error) return
  if (error.code === 'PGRST205' || error.code === '42P01') throw new Refuse('temporarily_unavailable', 'The Claude connector isn\'t switched on yet (migration 020 hasn\'t been run).')
  throw new Error(error.message)
}

export interface Ask { client_id?: string; redirect_uri?: string; response_type?: string; code_challenge?: string; code_challenge_method?: string; resource?: string; scope?: string; state?: string }

/** Is this really Claude asking, for this site? Claude's own ID is a web address on claude.ai, and the answer only ever goes to claude.ai. */
function checkAsk(a: Ask, origin: string) {
  let host = ''
  try { const u = new URL(String(a.client_id)); if (u.protocol === 'https:') host = u.host } catch { /* not an address */ }
  if (host !== 'claude.ai' || a.redirect_uri !== CALLBACK) throw new Refuse('invalid_request', 'This request didn\'t come from Claude, so nothing was connected.')
  if (a.response_type !== 'code' || a.code_challenge_method !== 'S256' || !/^[\w-]{43}$/.test(String(a.code_challenge))) throw new Refuse('invalid_request', 'Claude\'s request was incomplete. Start again from Claude.')
  if (a.resource && a.resource !== resourceOf(origin)) throw new Refuse('invalid_target', 'This request was for a different address.')
}

const back = (a: Ask, origin: string, q: Record<string, string>) => `${CALLBACK}?${new URLSearchParams({ ...q, ...(a.state ? { state: String(a.state) } : {}), iss: origin })}`

/** Called before the approve page shows its button. */
export async function canAsk(a: Ask, origin: string) {
  checkAsk(a, origin)
  check((await admin.from('claude_links').select('id').limit(1)).error)
}

export function declined(a: Ask, origin: string) { checkAsk(a, origin); return back(a, origin, { error: 'access_denied' }) }

export async function approve(coachId: string, a: Ask, origin: string) {
  checkAsk(a, origin)
  check((await admin.from('claude_links').delete().eq('coach_id', coachId).is('connected_at', null)).error) // earlier tries that never finished
  const code = key()
  check((await admin.from('claude_links').insert({
    coach_id: coachId, client_id: a.client_id, redirect_uri: a.redirect_uri, resource: resourceOf(origin), scope: SCOPE,
    code_hash: hash(code), code_challenge: a.code_challenge, code_expires_at: at(CODE_MS),
  })).error)
  return back(a, origin, { code })
}

function newKeys() {
  const access = key(), refresh = key()
  return {
    row: { access_hash: hash(access), access_expires_at: at(ACCESS_MS), refresh_hash: hash(refresh), refresh_expires_at: at(REFRESH_MS), refreshed_at: at(0) },
    reply: { access_token: access, token_type: 'Bearer', expires_in: ACCESS_MS / 1000, refresh_token: refresh, scope: SCOPE },
  }
}
const noGrant = () => new Refuse('invalid_grant', 'This sign-in has expired. Connect again from Claude.')

export async function swapCode(f: URLSearchParams, origin: string) {
  const code = f.get('code') ?? '', verifier = f.get('code_verifier') ?? ''
  if (!code || !verifier) throw new Refuse('invalid_request', 'code and code_verifier are required')
  // Taking the code off the row and reading it are one step, so a code only ever works once.
  const { data: l, error } = await admin.from('claude_links').update({ code_hash: null }).eq('code_hash', hash(code)).select('*').maybeSingle()
  check(error)
  if (!l || Date.parse(l.code_expires_at) < Date.now() || l.client_id !== f.get('client_id') || l.redirect_uri !== f.get('redirect_uri')
    || l.resource !== resourceOf(origin) || (f.get('resource') ?? l.resource) !== l.resource || hash(verifier) !== l.code_challenge) throw noGrant()
  const k = newKeys()
  check((await admin.from('claude_links').update({ ...k.row, code_challenge: null, connected_at: at(0) }).eq('id', l.id)).error)
  // Connecting again replaces the earlier connection to the same address.
  check((await admin.from('claude_links').delete().eq('coach_id', l.coach_id).eq('resource', l.resource).neq('id', l.id)).error)
  return k.reply
}

export async function refresh(f: URLSearchParams, origin: string) {
  const old = hash(f.get('refresh_token') ?? '')
  const { data: l, error } = await admin.from('claude_links').select('*').or(`refresh_hash.eq.${old},old_refresh_hash.eq.${old}`).maybeSingle()
  check(error)
  if (!l || l.client_id !== f.get('client_id') || l.resource !== resourceOf(origin) || (f.get('resource') ?? l.resource) !== l.resource || Date.parse(l.refresh_expires_at) < Date.now()) throw noGrant()
  if (l.refresh_hash !== old && Date.now() - Date.parse(l.refreshed_at) > RETRY_MS) {
    check((await admin.from('claude_links').delete().eq('id', l.id)).error)
    throw noGrant()
  }
  const k = newKeys()
  const { data: done, error: e2 } = await admin.from('claude_links').update({ ...k.row, old_refresh_hash: old }).eq('id', l.id).eq('refresh_hash', l.refresh_hash).select('id')
  check(e2)
  if (!done?.length) throw noGrant()
  return k.reply
}

/** The coach behind this key, or null. Asks the database every time, so Disconnect works straight away. */
export async function coachFor(req: Request, origin: string): Promise<string | null> {
  const t = /^Bearer ([\w-]{43})$/i.exec(req.headers.get('authorization') ?? '')?.[1]
  if (!t) return null
  const { data: l, error } = await admin.from('claude_links').select('id, coach_id, scope, resource, access_expires_at, last_used_at').eq('access_hash', hash(t)).maybeSingle()
  check(error)
  if (!l || l.resource !== resourceOf(origin) || l.scope !== SCOPE || Date.parse(l.access_expires_at) < Date.now()) return null
  const { data: p, error: e2 } = await admin.from('profiles').select('role').eq('id', l.coach_id).maybeSingle()
  check(e2)
  if (p?.role !== 'coach') return null
  if (!l.last_used_at || Date.now() - Date.parse(l.last_used_at) > 60000) await admin.from('claude_links').update({ last_used_at: at(0) }).eq('id', l.id)
  return l.coach_id
}

export async function links(coachId: string) {
  const { data, error } = await admin.from('claude_links').select('id, resource, connected_at, last_used_at, refresh_expires_at').eq('coach_id', coachId).not('connected_at', 'is', null).gt('refresh_expires_at', at(0)).order('connected_at')
  check(error)
  return data ?? []
}
export async function unlink(coachId: string) { check((await admin.from('claude_links').delete().eq('coach_id', coachId)).error) }
