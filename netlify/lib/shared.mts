import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import * as webpush from 'web-push'

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
const service = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

export const admin: SupabaseClient = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** Who is calling? Returns their profile, or null. */
export async function caller(req: Request) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  if (!url || !service) throw new Error('The app is missing its Supabase secret key in Netlify (SUPABASE_SERVICE_ROLE_KEY)')
  const { data, error: authError } = await admin.auth.getUser(token)
  if (authError) console.error('getUser failed', authError.message)
  if (!data.user) return null
  const { data: profile, error } = await admin.from('profiles').select('*').eq('id', data.user.id).single()
  if (error) throw new Error(`Couldn't read your profile: ${error.message}`)
  return profile as { id: string; role: 'coach' | 'client'; coach_id: string | null; full_name: string } | null
}

let vapidReady = false
function vapid() {
  if (vapidReady) return true
  const pub = process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  if (!pub || !priv) return false
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:coach@example.com', pub, priv)
  vapidReady = true
  return true
}

/** Send a phone notification to every device this person turned reminders on for. */
export async function pushTo(userId: string, payload: { title: string; body: string; url?: string }) {
  if (!vapid()) return 0
  const { data: subs } = await admin.from('push_subscriptions').select('*').eq('user_id', userId)
  let sent = 0
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(payload))
      sent++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
    }
  }
  return sent
}

/**
 * Tell a client something: save it for the bell in her app, then try her phone.
 * Saving comes first and never stops the phone notification, so a missed one can still be found in the app.
 */
export async function tellClient(clientId: string, payload: { title: string; body: string; url: string }, bellTitle = payload.title) {
  // One notice for a run of chat messages: the newest replaces an unread one.
  if (payload.url === '/chat') await admin.from('notifications').delete().eq('user_id', clientId).eq('url', '/chat').is('read_at', null)
  const { data, error } = await admin.from('notifications').insert({ user_id: clientId, title: bellTitle, body: payload.body.slice(0, 300), url: payload.url }).select('id').single()
  if (error) console.error('notice not saved', error.message)
  // ?n= lets the app mark it read when she opens it from her phone's notification.
  const url = data && payload.url !== '/chat' ? `${payload.url}${payload.url.includes('?') ? '&' : '?'}n=${data.id}` : payload.url
  return pushTo(clientId, { ...payload, url })
}
