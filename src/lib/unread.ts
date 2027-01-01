import { supabase } from './supabase'

/** The page the app loaded or refreshed on, as the router names it. */
export const START_KEY: string = window.history.state?.key ?? 'default'

/** Tells the menu badge and the inbox list to count again. */
export const unreadChanged = () => window.dispatchEvent(new Event('unread-changed'))

/** Chats the coach has marked as unread to come back to: client id to message id. Only the coach can see these. */
export async function unreadMarks(): Promise<Record<string, string>> {
  const { data } = await supabase.from('unread_marks').select('client_id, message_id')
  return Object.fromEntries(((data ?? []) as { client_id: string; message_id: string }[]).map((m) => [m.client_id, m.message_id]))
}

export async function markUnread(client_id: string, message_id: string) {
  const { error } = await supabase.from('unread_marks').upsert({ client_id, message_id })
  if (error) throw new Error(error.message)
  unreadChanged()
}

export async function clearUnread(client_id: string) {
  const { error } = await supabase.from('unread_marks').delete().eq('client_id', client_id)
  if (error) throw new Error(error.message)
  unreadChanged()
}
