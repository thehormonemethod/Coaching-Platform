import { admin, caller, json } from '../lib/shared.mts'
import { authorizeUrl, NAME, ready, syncClient, type Provider } from '../lib/wearables.mts'

const code = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('')

/** Connect, sync or disconnect a wearable. */
export default async (req: Request) => {
  let me: Awaited<ReturnType<typeof caller>>
  try { me = await caller(req) } catch (e) { return json({ error: (e as Error).message }, 500) }
  if (!me) return json({ error: 'Not logged in' }, 401)
  const b = await req.json().catch(() => ({}))
  const origin = new URL(req.url).origin

  if (b.action === 'status') return json({ oura: ready('oura'), whoop: ready('whoop'), apple: true })

  if (b.action === 'connect' && me.role === 'client') {
    const p = b.provider as Provider
    if (p !== 'oura' && p !== 'whoop') return json({ error: 'Unknown device' }, 400)
    if (!ready(p)) return json({ error: `${NAME[p]} isn't switched on in the app yet. Let Sammie know.` }, 400)
    return json({ url: await authorizeUrl(me.id, p, origin) })
  }

  if (b.action === 'apple' && me.role === 'client') {
    const { data: have } = await admin.from('wearable_links').select('push_code').eq('client_id', me.id).eq('provider', 'apple').maybeSingle()
    let push = have?.push_code as string | undefined
    if (!push) {
      push = code()
      const { error } = await admin.from('wearable_links').upsert({ client_id: me.id, provider: 'apple', push_code: push }, { onConflict: 'client_id,provider' })
      if (error) return json({ error: error.message }, 500)
    }
    return json({ code: push, shortcut: process.env.HEALTH_SHORTCUT_URL || 'https://www.icloud.com/shortcuts/e0410416afef45019242348bea558802', endpoint: `${origin}/.netlify/functions/wearable-push` })
  }

  if (b.action === 'sync') {
    const clientId = me.role === 'client' ? me.id : (b.client_id as string)
    if (me.role === 'coach') {
      const { data: c } = await admin.from('profiles').select('coach_id').eq('id', clientId).single()
      if (c?.coach_id !== me.id) return json({ error: 'Not your client' }, 403)
    }
    return json({ rows: await syncClient(clientId, 14) })
  }

  if (b.action === 'disconnect' && me.role === 'client') {
    const p = b.provider as string
    const { data: l } = await admin.from('wearable_links').select('access_token').eq('client_id', me.id).eq('provider', p).maybeSingle()
    if (p === 'oura' && l?.access_token) await fetch(`https://api.ouraring.com/oauth/revoke?access_token=${encodeURIComponent(l.access_token)}`).catch(() => null)
    await admin.from('wearable_links').delete().eq('client_id', me.id).eq('provider', p)
    return json({ ok: true })
  }
  return json({ error: 'Unknown request' }, 400)
}
