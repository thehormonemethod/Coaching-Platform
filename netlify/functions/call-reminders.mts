import type { Config } from '@netlify/functions'
import { admin, pushTo, tellClient } from '../lib/shared.mts'
import { callTime, timeOnly } from '../../src/lib/booking.ts'
import { first, followGoogle, settingsFor, type Row } from '../lib/calls.mts'

/** Every 15 minutes: remind her the day before and just before a call, and Sammie just before. */
export default async () => {
  const now = Date.now(), iso = (ms: number) => new Date(now + ms).toISOString()
  const { data: ahead } = await admin.from('calls').select('coach_id').eq('status', 'booked').gt('starts_at', iso(0))
  if (!ahead?.length) return new Response('none')
  // Catch anything Sammie changed in Google first, so nobody is reminded about the wrong time.
  for (const coach of new Set(ahead.map((c) => c.coach_id as string))) await followGoogle(coach).catch((e) => console.error('follow google', (e as Error).message))
  const { data } = await admin.from('calls').select('*').eq('status', 'booked').gt('starts_at', iso(0)).lt('starts_at', iso(24 * 3600000))
  let sent = 0
  /** Marks it first, so a reminder can only ever go once. */
  const claim = async (c: Row, col: 'day_reminder_at' | 'soon_reminder_at') => Boolean((await admin.from('calls').update({ [col]: iso(0) }).eq('id', c.id).eq('status', 'booked').is(col, null).select('id')).data?.length)
  for (const c of (data ?? []) as Row[]) {
    const { data: p } = await admin.from('profiles').select('full_name, timezone').eq('id', c.client_id).single()
    const tz = p?.timezone || undefined, left = Date.parse(c.starts_at) - now
    if (left <= 20 * 60000) {
      if (!await claim(c, 'soon_reminder_at')) continue
      await tellClient(c.client_id, { title: 'Your call is starting soon', body: `${c.type_name} with Sammie at ${timeOnly(Date.parse(c.starts_at), tz)}.`, url: c.invite_id ? `/call/${c.invite_id}` : '/' })
      const s = await settingsFor(c.coach_id)
      await pushTo(c.coach_id, { title: `Call with ${first(p?.full_name ?? '')} soon`, body: `${c.type_name} at ${timeOnly(Date.parse(c.starts_at), s.timezone)}`, url: '/calendar' })
      sent++
    } else if (left > 2 * 3600000 && await claim(c, 'day_reminder_at')) {
      await tellClient(c.client_id, { title: 'Your call with Sammie is coming up', body: `${callTime(c.starts_at, { tz })}. ${c.type_name}.`, url: c.invite_id ? `/call/${c.invite_id}` : '/' })
      sent++
    }
  }
  return new Response(JSON.stringify({ sent }))
}

export const config: Config = { schedule: '*/15 * * * *' }
