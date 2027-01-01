import { admin, caller, json } from '../lib/shared.mts'
import { book, cancel, followGoogle, invite, openTimes, Say, type Row } from '../lib/calls.mts'
import { calendars, disconnectGoogle, events, googleLink, googleReady, googleSignInUrl, Reconnect } from '../lib/google.mts'

/** Calendar and call booking. The coach sees her calendar; a client only ever gets free start times for an invite of hers. */
export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)
  let me: Awaited<ReturnType<typeof caller>>
  try { me = await caller(req) } catch (e) { return json({ error: (e as Error).message }, 500) }
  if (!me) return json({ error: 'Not logged in' }, 401)
  const b = await req.json().catch(() => ({}))
  try {
    if (me.role === 'coach') return await coach(me, b, new URL(req.url).origin)
    if ((me as unknown as { status: string }).status === 'archived') return json({ error: 'Your account isn\'t active' }, 403)
    return await client(me, b)
  } catch (e) {
    if (e instanceof Say) return json({ error: e.message }, 400)
    console.error('calls', b.action, (e as Error).message)
    return json({ error: me.role === 'coach'
      ? e instanceof Reconnect ? 'Google Calendar needs connecting again.' : (e as Error).message
      : 'That didn\'t work just now. Try again in a minute, or message Sammie.' }, 500)
  }
}

type Me = NonNullable<Awaited<ReturnType<typeof caller>>>

async function coach(me: Me, b: Record<string, unknown>, origin: string) {
  switch (b.action) {
    case 'calendar': {
      const from = Number(b.from), to = Number(b.to)
      if (!(to > from) || to - from > 50 * 86400000) return json({ error: 'Bad dates' }, 400)
      const link = await googleLink(me.id)
      if (!link) return json({ ready: googleReady(), connected: false, calendars: [], events: [] })
      try {
        await followGoogle(me.id)
        const cals = await calendars(link)
        const [evs, { data: mine }] = await Promise.all([events(link, cals.filter((c) => c.on).map((c) => c.id), from, to), admin.from('calls').select('google_event_id').eq('coach_id', me.id).not('google_event_id', 'is', null)])
        const ours = new Set((mine ?? []).map((c) => c.google_event_id))
        return json({ ready: true, connected: true, calendars: cals, events: evs.filter((e) => !ours.has(e.id)) })
      } catch (e) {
        if (e instanceof Reconnect) return json({ ready: true, connected: false, reconnect: true, calendars: [], events: [] })
        throw e
      }
    }
    case 'connect':
      if (!googleReady()) return json({ error: 'Google isn\'t set up in Netlify yet (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).' }, 400)
      return json({ url: await googleSignInUrl(me.id, origin) })
    case 'disconnect': await disconnectGoogle(me.id); return json({ ok: true })
    case 'show': {
      const link = await googleLink(me.id); if (!link) return json({ error: 'Google isn\'t connected' }, 400)
      const id = String(b.calendar), hidden = link.hidden_calendars.filter((x) => x !== id)
      if (!b.on) hidden.push(id)
      const { error } = await admin.from('google_links').update({ hidden_calendars: hidden }).eq('coach_id', me.id)
      return error ? json({ error: error.message }, 500) : json({ ok: true })
    }
    case 'invite': return json({ id: await invite(me.id, String(b.client_id), String(b.text ?? '')) })
    case 'withdraw': {
      const { error } = await admin.from('call_invites').update({ status: 'closed' }).eq('id', b.invite_id).eq('coach_id', me.id).eq('status', 'open')
      return error ? json({ error: error.message }, 500) : json({ ok: true })
    }
    case 'times': return json(await times('coach_id', me.id, b.invite_id)) // "View their app" shows her the same times
    case 'cancel': await cancel(me, String(b.call_id)); return json({ ok: true })
  }
  return json({ error: 'Unknown request' }, 400)
}

/** Free start times for an invite, for the client it was sent to or the coach who sent it. */
async function times(whose: 'client_id' | 'coach_id', id: string, inviteId: unknown) {
  const { data: inv } = await admin.from('call_invites').select('*').eq('id', inviteId).eq(whose, id).maybeSingle()
  if (!inv || inv.status === 'closed') throw new Say('This invite has closed. Message Sammie if you still need a call.')
  const { data: old } = await admin.from('calls').select('*').eq('invite_id', inv.id).eq('status', 'booked').maybeSingle()
  const open = await openTimes(inv.coach_id, (old as Row | null) ?? undefined)
  return { meet: open.settings.meet, types: open.types.map(({ id, name, minutes, about, starts }) => ({ id, name, minutes, about, starts })) }
}

async function client(me: Me, b: Record<string, unknown>) {
  switch (b.action) {
    case 'times': return json(await times('client_id', me.id, b.invite_id))
    case 'book': return json({ id: await book(me.id, String(b.invite_id), String(b.type), Number(b.start), String(b.note ?? '').trim().slice(0, 1000)) })
    case 'cancel': await cancel(me, String(b.call_id)); return json({ ok: true })
  }
  return json({ error: 'Unknown request' }, 400)
}
