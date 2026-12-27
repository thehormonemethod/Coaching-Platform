const DAY = 86400000

/** yyyy-mm-dd in the device's local time */
export function isoDay(d = new Date()) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return z.toISOString().slice(0, 10)
}

export function addDays(d: Date, n: number) { return new Date(d.getTime() + n * DAY) }

/** Monday-start week containing d */
export function weekDays(d = new Date()) {
  const start = addDays(d, -((d.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export function ago(iso: string | null | undefined) {
  if (!iso) return 'Never'
  const ms = Date.now() - new Date(iso).getTime()
  const days = Math.floor(ms / DAY)
  if (ms < 60000) return 'Just now'
  if (ms < 3600000) return `${Math.floor(ms / 60000)} min ago`
  if (days < 1) { const h = Math.floor(ms / 3600000); return `${h} ${h === 1 ? 'hr' : 'hrs'} ago` }
  if (days === 1) return 'Yesterday'
  if (days < 14) return `${days} days ago`
  return `${Math.floor(days / 7)} weeks ago`
}

export function nice(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  if (!iso) return ''
  return new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('en-AU', opts)
}

export function time(iso: string) {
  return new Date(iso).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' })
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The next date (today included) that falls on weekday `dow` */
export function nextDue(dow: number, from = new Date()) {
  return addDays(from, (dow - from.getDay() + 7) % 7)
}

export function age(birth: string | null) {
  if (!birth) return null
  const b = new Date(birth); const n = new Date()
  let a = n.getFullYear() - b.getFullYear()
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--
  return a
}

export function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening'
}

/** Midnight at the start of today, in the coach's own time zone, as an ISO time. */
export function startOfTodayIso() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString() }
