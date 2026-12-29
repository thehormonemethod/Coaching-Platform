import type { Config } from '@netlify/functions'
import { admin, tellClient } from '../lib/shared.mts'
import { addDaysIso, isDueOn, OPENS_DAYS_BEFORE } from '../../src/lib/schedule.ts'

/** Runs every hour. In each client's time zone: 8am the day a check-in opens (Monday), and 8am on the due day (Wednesday, due by 6pm). */
export default async () => {
  const { data: clients } = await admin.from('profiles').select('id, full_name, checkin_day, checkin_every, checkin_anchor, timezone').eq('role', 'client').eq('status', 'active')
  const now = new Date()
  let sent = 0
  // The bell keeps 30 days of notices.
  await admin.from('notifications').delete().lt('created_at', new Date(now.getTime() - 30 * 86400000).toISOString())
  for (const c of clients ?? []) {
    const parts = new Intl.DateTimeFormat('en-AU', { timeZone: c.timezone || 'Australia/Sydney', hour: 'numeric', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
    const hour = Number(get('hour'))
    const localDate = `${get('year')}-${get('month')}-${get('day')}`
    const first = (c.full_name || '').split(' ')[0] || 'lovely'

    let kind = ''
    let msg = { title: '', body: '', url: '/checkin' }
    let daysSinceOpen = 0
    if (isDueOn(c, addDaysIso(localDate, OPENS_DAYS_BEFORE)) && hour === 8) { kind = 'checkin-open'; msg = { ...msg, title: 'Check-in is open', body: `Hey ${first}, your check-in is open 🤎 Have it in by ${new Date(addDaysIso(localDate, OPENS_DAYS_BEFORE) + 'T12:00:00Z').toLocaleDateString('en-AU', { weekday: 'long', timeZone: 'UTC' })} 6pm.` } }
    if (isDueOn(c, localDate) && hour === 8) { kind = 'checkin-day'; daysSinceOpen = OPENS_DAYS_BEFORE; msg = { ...msg, title: 'Check-in due today', body: `Morning ${first}! Your check-in is due by 6pm today. Takes 5 minutes.` } }
    // Weekly weigh-in: 8am every week on the day check-ins open, unless this week's is already in
    const weekly = { checkin_day: c.checkin_day, checkin_every: 1, checkin_anchor: null }
    if (!kind && hour === 8 && isDueOn(weekly, addDaysIso(localDate, OPENS_DAYS_BEFORE))) {
      const since = new Date(now.getTime() - hour * 3600000).toISOString()
      const { count } = await admin.from('checkins').select('id', { count: 'exact', head: true }).eq('client_id', c.id).eq('kind', 'weighin').gte('submitted_at', since)
      if (!count) {
        const { error } = await admin.from('reminder_log').insert({ client_id: c.id, kind: 'weighin-open', for_date: localDate })
        if (!error) sent += await tellClient(c.id, { title: 'Weigh-in time', body: `Morning ${first}! Your weekly weigh-in is open. Weight, measurements and photos, about 3 minutes 🤎`, url: '/weigh-in' })
      }
    }
    if (!kind) continue

    // Skip if they've already sent it since it opened (midnight on the opening day)
    const since = new Date(now.getTime() - (daysSinceOpen * 24 + hour) * 3600000).toISOString()
    const { count } = await admin.from('checkins').select('id', { count: 'exact', head: true }).eq('client_id', c.id).eq('kind', 'checkin').gte('submitted_at', since)
    if (count) continue

    const { error } = await admin.from('reminder_log').insert({ client_id: c.id, kind, for_date: localDate })
    if (error) continue // already sent
    sent += await tellClient(c.id, msg)
  }
  return new Response(JSON.stringify({ sent }))
}

export const config: Config = { schedule: '@hourly' }
