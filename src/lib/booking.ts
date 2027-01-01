// Call booking maths, shared by the app and the server. Clients only ever see the free start times this works out.

export interface Hours { on: boolean; from: number; to: number }
export interface CallType { id: string; name: string; minutes: number; about: string; on: boolean }
export interface BookingSettings {
  hours: Record<string, Hours>; types: CallType[]; meet: 'google' | 'phone'
  gap_minutes: number; notice_hours: number; ahead_days: number; timezone: string
}
export interface Call {
  id: string; invite_id: string | null; coach_id: string; client_id: string; type_name: string; starts_at: string; ends_at: string
  note: string; meet: 'google' | 'phone'; meet_url: string | null; status: 'booked' | 'cancelled'; created_at: string
}
export interface CallInvite { id: string; client_id: string; message_id: string | null; status: 'open' | 'booked' | 'closed'; created_at: string }
export interface Busy { start: number; end: number }

export const WEEKDAYS: [string, string][] = [['1', 'Monday'], ['2', 'Tuesday'], ['3', 'Wednesday'], ['4', 'Thursday'], ['5', 'Friday'], ['6', 'Saturday'], ['0', 'Sunday']]

export const DEFAULT_SETTINGS: BookingSettings = {
  hours: Object.fromEntries(WEEKDAYS.map(([k]) => [k, { on: k === '2' || k === '4', from: 540, to: 900 }])),
  types: [
    { id: 'quick', name: 'Quick catch-up', minutes: 15, about: 'One question or a small change', on: true },
    { id: 'coaching', name: 'Coaching call', minutes: 30, about: 'Talk through your plan properly', on: true },
  ],
  meet: 'google', gap_minutes: 15, notice_hours: 24, ahead_days: 21, timezone: 'Australia/Brisbane',
}

/** Saved settings with any gaps filled in. */
export function withDefaults(s: Partial<BookingSettings> | null | undefined): BookingSettings {
  return { ...DEFAULT_SETTINGS, ...(s ?? {}), hours: { ...DEFAULT_SETTINGS.hours, ...(s?.hours ?? {}) }, types: s?.types?.length ? s.types : DEFAULT_SETTINGS.types }
}

export const clock = (m: number) => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')}${m % 1440 < 720 ? 'am' : 'pm'}`
export const placeOf = (tz: string) => (tz.split('/').pop() ?? tz).replace(/_/g, ' ')

const formats: Record<string, Intl.DateTimeFormat> = {}
/** The date and minutes from midnight that `ms` is in `tz`. */
export function wall(ms: number, tz: string) {
  const f = (formats[tz] ??= new Intl.DateTimeFormat('en-AU', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }))
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value]))
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) }
}

/** The moment it is `minutes` past midnight on `day` in `tz`, allowing for daylight saving. */
export function instant(day: string, minutes: number, tz: string) {
  const want = Date.parse(day + 'T00:00:00Z') + minutes * 60000
  let t = want
  for (let i = 0; i < 2; i++) {
    const w = wall(t, tz)
    t += want - (Date.parse(w.day + 'T00:00:00Z') + w.minutes * 60000)
  }
  return t
}

const nextDay = (day: string) => new Date(Date.parse(day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10)

/**
 * Every free start time for a call of `minutes`. `busy` is her Google events; `calls` are calls already booked, which keep a gap after them.
 */
export function freeStarts(s: BookingSettings, minutes: number, busy: Busy[], calls: Busy[], now: number): number[] {
  const out: number[] = []
  const gap = s.gap_minutes * 60000, len = minutes * 60000
  const earliest = now + s.notice_hours * 3600000
  const last = now + s.ahead_days * 86400000
  const step = minutes <= 15 ? 15 : 30
  const taken = [...busy, ...calls.map((c) => ({ start: c.start, end: c.end + gap }))]
  for (let day = wall(now, s.timezone).day; instant(day, 0, s.timezone) <= last; day = nextDay(day)) {
    const h = s.hours[String(new Date(day + 'T00:00:00Z').getUTCDay())]
    if (!h?.on) continue
    for (let m = h.from; m + minutes <= h.to; m += step) {
      const t = instant(day, m, s.timezone)
      if (wall(t, s.timezone).minutes !== m) continue // an hour that daylight saving skips
      if (t < earliest || t > last) continue
      if (taken.some((b) => t < b.end && t + len + gap > b.start)) continue
      out.push(t)
    }
  }
  return out
}

/** "Tue 5 Jan, 11:00am" in the given time zone, or this device's. */
export function callTime(iso: string, opts: { long?: boolean; tz?: string } = {}) {
  const d = new Date(iso)
  const day = d.toLocaleDateString('en-AU', { weekday: opts.long ? 'long' : 'short', day: 'numeric', month: opts.long ? 'long' : 'short', timeZone: opts.tz })
  return `${day.replace(',', '')}, ${timeOnly(d, opts.tz)}`
}
export const timeOnly = (d: Date | number, tz?: string) => new Date(d).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: tz }).replace(/\s/g, '').toLowerCase()
export const minutesOf = (c: Pick<Call, 'starts_at' | 'ends_at'>) => Math.round((Date.parse(c.ends_at) - Date.parse(c.starts_at)) / 60000)
