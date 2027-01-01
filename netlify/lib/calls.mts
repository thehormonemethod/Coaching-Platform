import { admin, pushTo, tellClient } from './shared.mts'
import { callTime, freeStarts, instant, withDefaults, type BookingSettings, type Call } from '../../src/lib/booking.ts'
import { addEvent, calendars, events, getEvent, googleLink, moveEvent, removeEvent, type GLink } from './google.mts'

/** Something to show the person as is. */
export class Say extends Error {}

export type Row = Call & { google_event_id: string | null; google_account: string | null; day_reminder_at: string | null }
type Person = { id: string; full_name: string; email: string | null; timezone: string | null; coach_id: string | null }

export const first = (n: string) => (n || '').split(' ')[0] || 'Your client'
const ok = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data }

export async function settingsFor(coachId: string): Promise<BookingSettings> {
  return withDefaults(ok(await admin.from('booking_settings').select('*').eq('coach_id', coachId).maybeSingle()) as Partial<BookingSettings> | null)
}
const person = async (id: string) => ok(await admin.from('profiles').select('id, full_name, email, timezone, coach_id').eq('id', id).single()) as Person

/** Free start times for each kind of call. `moving` is her own booking, which shouldn't block itself. */
export async function openTimes(coachId: string, moving?: Row) {
  const s = await settingsFor(coachId)
  const now = Date.now(), to = now + (s.ahead_days + 2) * 86400000
  const booked = (ok(await admin.from('calls').select('*').eq('coach_id', coachId).eq('status', 'booked').gt('ends_at', new Date(now - 3 * 3600000).toISOString())) as Row[]).filter((c) => c.id !== moving?.id)
  const link = await googleLink(coachId)
  let busy: { start: number; end: number }[] = []
  if (link) {
    const cals = (await calendars(link)).filter((c) => c.on).map((c) => c.id)
    const at = (v: string, allDay: boolean) => (allDay ? instant(v, 0, s.timezone) : Date.parse(v))
    busy = (await events(link, cals, now - 86400000, to)).filter((e) => e.busy && e.id !== moving?.google_event_id).map((e) => ({ start: at(e.start, e.allDay), end: at(e.end, e.allDay) }))
  }
  const calls = booked.map((c) => ({ start: Date.parse(c.starts_at), end: Date.parse(c.ends_at) }))
  return { settings: s, link, types: s.types.filter((t) => t.on).map((t) => ({ ...t, starts: freeStarts(s, t.minutes, busy, calls, now) })) }
}

/** Her booking's event, but only if it's in the Google account that's connected now. */
const eventOf = (c: Row, l: GLink | null) => (l && c.google_event_id && c.google_account === l.account ? c.google_event_id : null)
const needsGoogle = (s: BookingSettings, link: unknown) => s.meet === 'google' && !link

export async function invite(coachId: string, clientId: string, text: string) {
  const c = await person(clientId)
  if (c.coach_id !== coachId) throw new Say('Not your client')
  const s = await settingsFor(coachId)
  if (needsGoogle(s, await googleLink(coachId))) throw new Say('Connect Google Calendar first so there can be a video link, or switch to phone calls in Booking settings.')
  if (!s.types.some((t) => t.on)) throw new Say('Turn on at least one type of call in Booking settings first.')
  if (!Object.values(s.hours).some((h) => h.on)) throw new Say('Choose the days you take calls in Booking settings first.')
  const inv = ok(await admin.from('call_invites').insert({ coach_id: coachId, client_id: clientId }).select().single())
  const body = text.trim().slice(0, 1000) || `Hey ${first(c.full_name)}! Want to jump on a call? Pick a time that suits you 🤎`
  const m = await admin.from('messages').insert({ client_id: clientId, sender_id: coachId, body, kind: 'text' }).select('id').single()
  if (m.error) { await admin.from('call_invites').delete().eq('id', inv.id); throw new Error(m.error.message) }
  ok(await admin.from('call_invites').update({ message_id: m.data.id }).eq('id', inv.id))
  // Only the newest invite can be used.
  await admin.from('call_invites').update({ status: 'closed' }).eq('client_id', clientId).eq('status', 'open').neq('id', inv.id)
  await tellClient(clientId, { title: 'Sammie', body, url: '/chat' }, 'Sammie invited you to a call').catch((e) => console.error('invite notice', (e as Error).message))
  return inv.id as string
}

const taken = new Say('Sorry, that time has just gone. Please pick another one.')
const isTaken = (m: string) => m.includes('time_taken')

/** Book from an invite, or move the call already booked from it. */
export async function book(clientId: string, inviteId: string, typeId: string, start: number, note: string) {
  const inv = ok(await admin.from('call_invites').select('*').eq('id', inviteId).eq('client_id', clientId).maybeSingle())
  if (!inv || inv.status === 'closed') throw new Say('This invite has closed. Message Sammie if you still need a call.')
  const old = ok(await admin.from('calls').select('*').eq('invite_id', inviteId).eq('status', 'booked').maybeSingle()) as Row | null
  if (old && Date.parse(old.starts_at) < Date.now()) throw new Say('This call has already happened. Message Sammie if you need another one.')
  const open = await openTimes(inv.coach_id, old ?? undefined)
  const t = open.types.find((x) => x.id === typeId)
  if (!t || !t.starts.includes(start)) throw taken
  if (needsGoogle(open.settings, open.link)) throw new Say('Bookings are having a little break. Message Sammie and she\'ll sort out a time.')
  const s = open.settings
  const starts_at = new Date(start).toISOString(), ends_at = new Date(start + t.minutes * 60000).toISOString()
  const soonish = start - Date.now() < 26 * 3600000 ? new Date().toISOString() : null // no "tomorrow" reminder if it's that close already
  const me = await person(clientId)

  if (old) {
    const times = { starts_at, ends_at, type_name: t.name, day_reminder_at: soonish, soon_reminder_at: null }
    const up = await admin.from('calls').update({ ...times, ...(note ? { note } : {}) }).eq('id', old.id).eq('status', 'booked')
    if (up.error) throw isTaken(up.error.message) ? taken : new Error(up.error.message)
    try { const ev = eventOf(old, open.link); if (ev) await moveEvent(open.link!, ev, starts_at, ends_at, s.timezone) } catch (e) {
      await admin.from('calls').update({ starts_at: old.starts_at, ends_at: old.ends_at, type_name: old.type_name, note: old.note, day_reminder_at: old.day_reminder_at }).eq('id', old.id)
      throw e
    }
    await pushTo(inv.coach_id, { title: 'Call moved', body: `${first(me.full_name)} moved her call to ${callTime(starts_at, { tz: s.timezone })}`, url: '/calendar' }).catch(() => 0)
    return old.id
  }

  const ins = await admin.from('calls').insert({ invite_id: inv.id, coach_id: inv.coach_id, client_id: clientId, type_name: t.name, starts_at, ends_at, note, meet: s.meet, day_reminder_at: soonish }).select().single()
  if (ins.error) throw isTaken(ins.error.message) || ins.error.code === '23505' ? taken : new Error(ins.error.message)
  const call = ins.data as Row
  if (open.link) {
    const eventId = call.id.replace(/-/g, '')
    try {
      const url = await addEvent(open.link, { id: eventId, title: `${t.name}: ${me.full_name} and Sammie`, about: note ? `What to talk about: ${note}` : '', start: starts_at, end: ends_at, timezone: s.timezone, guest: me.email, meet: s.meet === 'google' })
      ok(await admin.from('calls').update({ google_event_id: eventId, google_account: open.link.account, meet_url: url }).eq('id', call.id))
    } catch (e) {
      // Never leave a half-made booking: clear both sides and let her try again.
      await removeEvent(open.link, eventId).catch(() => null)
      await admin.from('calls').delete().eq('id', call.id)
      throw e
    }
  }
  await admin.from('call_invites').update({ status: 'booked' }).eq('id', inv.id)
  await pushTo(inv.coach_id, { title: 'Call booked 🎉', body: `${first(me.full_name)} booked ${callTime(starts_at, { tz: s.timezone })}`, url: '/calendar' }).catch(() => 0)
  return call.id
}

/** Cancel, and tell the other person. If she cancels, her invite opens again; if Sammie does, it closes. */
export async function cancel(me: { id: string; role: string; full_name: string }, callId: string) {
  const c = ok(await admin.from('calls').select('*').eq('id', callId).eq(me.role === 'coach' ? 'coach_id' : 'client_id', me.id).maybeSingle()) as Row | null
  if (!c) throw new Say('Call not found')
  if (c.status === 'cancelled') return
  const link = await googleLink(c.coach_id)
  const ev = eventOf(c, link)
  if (ev) await removeEvent(link!, ev)
  ok(await admin.from('calls').update({ status: 'cancelled' }).eq('id', c.id))
  if (c.invite_id) await admin.from('call_invites').update({ status: me.role === 'coach' ? 'closed' : 'open' }).eq('id', c.invite_id)
  await tellAboutCancel(c, me.role === 'coach')
}
async function tellAboutCancel(c: Row, toClient: boolean) {
  if (toClient) {
    const p = await person(c.client_id)
    await tellClient(c.client_id, { title: 'Your call is cancelled', body: `Sammie had to cancel your call on ${callTime(c.starts_at, { tz: p.timezone || undefined })}. She'll be in touch.`, url: '/chat' }).catch(() => 0)
  } else {
    const [p, s] = await Promise.all([person(c.client_id), settingsFor(c.coach_id)])
    await pushTo(c.coach_id, { title: 'Call cancelled', body: `${first(p.full_name)} cancelled ${callTime(c.starts_at, { tz: s.timezone })}`, url: '/calendar' }).catch(() => 0)
  }
}

/** If Sammie moved or deleted a call in Google itself, the app follows. */
export async function followGoogle(coachId: string) {
  const link = await googleLink(coachId); if (!link) return
  const calls = ok(await admin.from('calls').select('*').eq('coach_id', coachId).eq('status', 'booked').gt('ends_at', new Date().toISOString()).eq('google_account', link.account ?? '').not('google_event_id', 'is', null)) as Row[]
  await Promise.all(calls.map(async (c) => {
    const e = await getEvent(link, c.google_event_id!)
    if (!e) {
      const done = ok(await admin.from('calls').update({ status: 'cancelled' }).eq('id', c.id).eq('status', 'booked').select('id'))
      if (!done?.length) return
      if (c.invite_id) await admin.from('call_invites').update({ status: 'closed' }).eq('id', c.invite_id)
      return tellAboutCancel(c, true)
    }
    const s = e.start?.dateTime, f = e.end?.dateTime
    if (!s || !f || (Date.parse(s) === Date.parse(c.starts_at) && Date.parse(f) === Date.parse(c.ends_at))) return
    const starts_at = new Date(s).toISOString()
    const { data: moved, error } = await admin.from('calls').update({ starts_at, ends_at: new Date(f).toISOString(), day_reminder_at: null, soon_reminder_at: null }).eq('id', c.id).eq('starts_at', c.starts_at).select('id')
    if (error || !moved?.length) return
    const p = await person(c.client_id)
    await tellClient(c.client_id, { title: 'Your call has moved', body: `It's now ${callTime(starts_at, { tz: p.timezone || undefined })}.`, url: c.invite_id ? `/call/${c.invite_id}` : '/' }).catch(() => 0)
  }))
}
