import { createClient, type Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile, Role } from './types'

/**
 * Lets the coach hop between her coach login and her own client login on one device.
 * The login she isn't using is parked here, together with the pair it belongs to,
 * so nobody else who logs in on this device is ever offered it.
 */
const KEY = 'account-swap'
interface Parked { role: Role; coachId: string; clientId: string; access_token: string; refresh_token: string }
type Tokens = Pick<Session, 'access_token' | 'refresh_token'>

function read(): Parked | null {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null }
}
const save = (p: Omit<Parked, 'access_token' | 'refresh_token'>, t: Tokens) =>
  localStorage.setItem(KEY, JSON.stringify({ ...p, access_token: t.access_token, refresh_token: t.refresh_token }))

export const clearSwap = () => localStorage.removeItem(KEY)

/** The parked login that pairs with this profile, if there is one. */
export function parkedFor(me: Profile): Parked | null {
  const p = read()
  if (!p || p.role === me.role) return null
  return (me.role === 'coach' ? p.coachId : p.clientId) === me.id ? p : null
}

// A throwaway connection for checking the other login. If that login has expired, the one in use is not touched.
const side = () => createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'account-swap-check' },
})

async function enter(me: Profile, otherId: string, next: Tokens) {
  const pair = me.role === 'coach' ? { coachId: me.id, clientId: otherId } : { coachId: otherId, clientId: me.id }
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error('Your login has expired. Log out and back in, then try again.')
  const { error } = await supabase.auth.setSession({ access_token: next.access_token, refresh_token: next.refresh_token })
  if (error) throw new Error('That didn’t go through. Check your internet and try again.')
  save({ role: me.role, ...pair }, data.session)
  // Start fresh so nothing from the other account is left on screen
  window.location.replace('/')
}

/** Swap to the parked account. Returns 'login' when she needs to log in to it (again). */
export async function swap(me: Profile): Promise<'ok' | 'login'> {
  const p = parkedFor(me)
  if (!p) return 'login'
  const { data, error } = await side().auth.setSession({ access_token: p.access_token, refresh_token: p.refresh_token })
  if (error?.name === 'AuthRetryableFetchError') throw new Error('Couldn’t connect. Check your internet and try again.')
  if (error || !data.session) { clearSwap(); return 'login' }
  save(p, data.session) // checking can renew the login, so keep the new one
  await enter(me, me.role === 'coach' ? p.clientId : p.coachId, data.session)
  return 'ok'
}

/** First swap on this device: log in to the other account, check it really is hers, then go. */
export async function swapWithLogin(me: Profile, email: string, password: string) {
  const other = side()
  const { data, error } = await other.auth.signInWithPassword({ email: email.trim(), password })
  if (error || !data.session) throw new Error(error?.message === 'Invalid login credentials' ? 'That email and password don’t match.' : error?.message ?? 'Couldn’t log in.')
  const { data: found } = await other.from('profiles').select('id, role, coach_id, status').eq('id', data.session.user.id).maybeSingle()
  const them = found as Pick<Profile, 'id' | 'role' | 'coach_id' | 'status'> | null
  const problem = !them ? 'We couldn’t find that account.'
    : me.role === 'coach'
      ? them.role !== 'client' ? 'That’s your coach login. Use the email for your client account.'
        : them.coach_id !== me.id ? 'That login isn’t one of your clients.'
          : them.status === 'archived' ? 'That client account is archived. Make it active first.' : ''
      : them.role !== 'coach' || them.id !== me.coach_id ? 'That isn’t your coach login.' : ''
  if (problem) { await other.auth.signOut({ scope: 'local' }); throw new Error(problem) }
  await enter(me, them!.id, data.session)
}
