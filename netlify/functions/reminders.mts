import type { Config } from '@netlify/functions'
import { admin, pushTo } from '../lib/shared.mts'
import { addDaysIso, isDueOn } from '../../src/lib/schedule.ts'

/** Runs every hour. Sends check-in reminders at 6pm the day before and 8am on the day, in each client's time zone. */
export default async () => {
  const { data: clients } = await admin.from('profiles').select('id, full_name, checkin_day, checkin_every, checkin_anchor, timezone').eq('role', 'client').eq('status', 'active')
  const now = new Date()
  let sent = 0
  for (const c of clients ?? []) {
    const parts = new Intl.DateTimeFormat('en-AU', { timeZone: c.timezone || 'Australia/Sydney', hour: 'numeric', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
    const hour = Number(get('hour'))
    const localDate = `${get('year')}-${get('month')}-${get('day')}`
    const first = (c.full_name || '').split(' ')[0] || 'lovely'

    let kind = ''
    let msg = { title: '', body: '', url: '/checkin' }
    if (isDueOn(c, addDaysIso(localDate, 1)) && hour === 18) { kind = 'checkin-eve'; msg = { ...msg, title: 'Check-in tomorrow', body: `Hey ${first}, your check-in is due tomorrow 🤎` } }
    if (isDueOn(c, localDate) && hour === 8) { kind = 'checkin-day'; msg = { ...msg, title: 'Check-in day', body: `Morning ${first}! Your check-in is due today. Takes 5 minutes.` } }
    if (!kind) continue

    // Skip if they already checked in during the last 6 days
    const since = new Date(now.getTime() - 6 * 86400000).toISOString()
    const { count } = await admin.from('checkins').select('id', { count: 'exact', head: true }).eq('client_id', c.id).eq('kind', 'checkin').gte('submitted_at', since)
    if (count) continue

    const { error } = await admin.from('reminder_log').insert({ client_id: c.id, kind, for_date: localDate })
    if (error) continue // already sent
    sent += await pushTo(c.id, msg)
  }
  return new Response(JSON.stringify({ sent }))
}

export const config: Config = { schedule: '@hourly' }
