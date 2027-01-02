import { caller, json } from '../lib/shared.mts'
import { approve, canAsk, declined, links, Refuse, resourceOf, unlink, type Ask } from '../lib/claude.mts'

/** The coach's side of the Claude connector: approve it, see it in Settings, disconnect it. */
export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)
  try {
    const me = await caller(req)
    if (!me) return json({ error: 'Not logged in' }, 401)
    if (me.role !== 'coach') return json({ error: 'Only the coach can do this' }, 403)
    const b = await req.json().catch(() => ({})) as { action?: string; ask?: Ask }
    const { origin } = new URL(req.url), ask = b.ask ?? {}
    switch (b.action) {
      case 'status': return json({ url: resourceOf(origin), links: await links(me.id) })
      case 'check': await canAsk(ask, origin); return json({ ok: true })
      case 'approve': return json({ url: await approve(me.id, ask, origin) })
      case 'decline': return json({ url: declined(ask, origin) })
      case 'disconnect': await unlink(me.id); return json({ ok: true })
    }
    return json({ error: 'Unknown request' }, 400)
  } catch (e) {
    if (e instanceof Refuse) return json({ error: e.message, off: e.code === 'temporarily_unavailable' }, 400)
    console.error('claude connect', (e as Error).message)
    return json({ error: 'That didn\'t work just now. Try again in a minute.' }, 500)
  }
}
