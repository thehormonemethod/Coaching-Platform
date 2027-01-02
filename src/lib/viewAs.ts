/**
 * "View their app": the coach opens /view-as/<client id> in a phone-sized frame and gets the
 * client's own app, signed in as herself. Nothing in that frame can save, send or mark as read.
 */
const match = typeof window === 'undefined' ? null : /^\/view-as\/([0-9a-f-]{36})(?=\/|$)/i.exec(window.location.pathname)

/** The client being looked at, or null everywhere else in the app. */
export const viewAs: string | null = match ? match[1] : null
export const viewAsBase = viewAs ? `/view-as/${viewAs}` : undefined

export const VIEW_ONLY = "You're only looking, so nothing was changed."
const EVENT = 'view-only-blocked'

export function blocked() { window.dispatchEvent(new Event(EVENT)) }
export function onBlocked(fn: () => void) { window.addEventListener(EVENT, fn); return () => window.removeEventListener(EVENT, fn) }

/** The only calls that leave the frame are reads, file links, and keeping the coach's own login fresh. */
export function isRead(method: string, url: string) {
  if (method === 'GET' || method === 'HEAD') return true
  const { pathname, searchParams } = new URL(url)
  if (method !== 'POST') return false
  return pathname.startsWith('/storage/v1/object/sign/') || pathname.startsWith('/storage/v1/object/list/') || (pathname === '/auth/v1/token' && searchParams.get('grant_type') === 'refresh_token')
}

/** Our own functions that only look something up, so the page shows what she sees. */
const READ_FNS = ['wearables:status', 'calls:times']
export const isReadFn = (name: string, body: unknown) => READ_FNS.includes(`${name}:${(body as { action?: string } | null)?.action}`)

/** fetch that turns every change away before it reaches the database. */
export const readOnlyFetch: typeof fetch = async (input, init) => {
  const req = input instanceof Request ? input : null
  const method = (init?.method ?? req?.method ?? 'GET').toUpperCase()
  if (isRead(method, req ? req.url : String(input))) return fetch(input, init)
  blocked()
  return new Response(JSON.stringify({ message: VIEW_ONLY, msg: VIEW_ONLY, error: VIEW_ONLY }), { status: 423, headers: { 'content-type': 'application/json' } })
}

// The coach can read every book, resource and group she owns. These repeat the database's rules for
// a client (for_me and in_group in schema.sql), so the frame leaves out what this client can't see.
export const forTags = <T extends { audience_tag: string | null }>(rows: T[], tags: string[]) =>
  viewAs ? rows.filter((r) => !r.audience_tag || tags.includes(r.audience_tag)) : rows
