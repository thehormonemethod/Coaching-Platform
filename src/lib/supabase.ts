import { createClient } from '@supabase/supabase-js'
import { blocked, readOnlyFetch, viewAs, VIEW_ONLY } from './viewAs'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configured = Boolean(url && key)
export const supabase = createClient(url || 'https://example.supabase.co', key || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true },
  ...(viewAs ? { global: { fetch: readOnlyFetch } } : {}),
})
// "Log out" in her app would log the coach out, so it does nothing here.
if (viewAs) supabase.auth.signOut = async () => { blocked(); return { error: null } }

/** Throw a readable error when a Supabase call fails. */
export function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

export async function signedUrl(bucket: string, path: string, seconds = 3600) {
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, seconds)
  return data?.signedUrl ?? ''
}

export async function upload(bucket: string, clientId: string, file: File) {
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const path = `${clientId}/${Date.now()}_${safe}`
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type })
  if (error) throw new Error(error.message)
  return path
}

/** Call one of our Netlify functions as the signed-in user. */
export async function callFn<T = unknown>(name: string, body: unknown): Promise<T> {
  if (viewAs && !(name === 'wearables' && (body as { action?: string })?.action === 'status')) { blocked(); throw new Error(VIEW_ONLY) }
  const send = (token: string) => fetch(`/.netlify/functions/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  })
  const { data } = await supabase.auth.getSession()
  let res = await send(data.session?.access_token ?? '')
  if (res.status === 401) {
    // The saved login can go stale (for example after a hard refresh). Refresh it once and try again.
    const { data: fresh } = await supabase.auth.refreshSession()
    if (fresh.session) res = await send(fresh.session.access_token)
  }
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || `Something went wrong (${res.status})`)
  return json as T
}
