import { supabase } from './supabase'
import { isoDay } from './dates'
import { viewAs } from './viewAs'

/** Something the client was told about, kept for 30 days behind the bell on her Home screen. */
export interface Notice { id: string; title: string; body: string; url: string; read_at: string | null; created_at: string }

export async function loadNotices(clientId: string): Promise<Notice[]> {
  const since = new Date(Date.now() - 30 * 86400000).toISOString()
  const [{ data }, { count }] = await Promise.all([
    supabase.from('notifications').select('id, title, body, url, read_at, created_at').eq('user_id', clientId).gte('created_at', since).order('created_at', { ascending: false }).limit(100),
    supabase.from('messages').select('id', { count: 'exact', head: true }).eq('client_id', clientId).is('read_at', null).neq('sender_id', clientId),
  ])
  const all = (data ?? []) as Notice[]
  // She has already seen her messages in Chat, so their notices are read too.
  const seen = count === 0 ? all.filter((n) => n.url === '/chat' && !n.read_at).map((n) => n.id) : []
  if (!seen.length) return all
  markRead(seen)
  return all.map((n) => (seen.includes(n.id) ? { ...n, read_at: new Date().toISOString() } : n))
}

export async function markRead(ids: string[]) {
  if (ids.length && !viewAs) await supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids).is('read_at', null)
}

export function noticeIcon(url: string) {
  if (url.startsWith('/chat')) return 'chat'
  if (url.startsWith('/call')) return 'calendar'
  if (url.startsWith('/train')) return 'dumbbell'
  if (url.startsWith('/protocols')) return 'doc'
  if (url.startsWith('/appraisal')) return 'doc'
  if (url.startsWith('/weigh-in')) return 'chart'
  if (url.startsWith('/checkin')) return 'check'
  return 'bell'
}

/** "Today, 9:12 am", "Yesterday, 4:05 pm" or "Tue 22 Dec, 2:30 pm" */
export function noticeTime(iso: string, now = new Date()) {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const day = isoDay(d) === isoDay(now) ? 'Today' : isoDay(d) === isoDay(yesterday) ? 'Yesterday' : d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })
  return `${day}, ${time}`
}
