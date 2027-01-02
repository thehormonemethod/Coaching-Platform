import { admin } from './shared.mts'
import { addDaysIso, cycle, daysBetween, nextDueIso, scheduleLabel, type Schedule } from '../../src/lib/schedule.ts'
import type { Answer, Checkin, Question } from '../../src/lib/types.ts'

// What the Claude connector can look up. Everything here only reads, and every lookup starts from the coach's own
// clients, because the server key skips the database's own rules. Contact details, birthdays and photos stay out.

interface Who extends Schedule { id: string; full_name: string; status: string; timezone: string }
type Brief = Pick<Checkin, 'id' | 'client_id' | 'form_id' | 'submitted_at' | 'reviewed_at'>
export type Kind = 'accountability' | 'main'

function ok<T>(r: { data: T; error: { message: string } | null }): T { if (r.error) throw new Error(r.error.message); return r.data }

const WHO = 'id, full_name, status, timezone, checkin_day, checkin_every, checkin_anchor'
const clientsOf = async (coachId: string) => (ok(await admin.from('profiles').select(WHO).eq('coach_id', coachId).eq('role', 'client').order('full_name')) ?? []) as Who[]
const titlesOf = async (coachId: string) => new Map((ok(await admin.from('checkin_forms').select('id, title').eq('coach_id', coachId)) ?? []).map((f) => [f.id as string, f.title as string]))

/** The client's own day and hour at a moment. */
function local(iso: string, timeZone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) }
}
const isAccountabilityForm = (title?: string) => /accountab/i.test(title ?? '')

/**
 * Main or accountability? A form with "accountability" in its name settles it. Otherwise an extra one counts when her
 * main check-in for the same fortnight (or 4 weeks) already came in at least 3 days earlier. A quick resend stays main.
 */
export function kindOf(c: Brief, who: Who, all: Brief[], titles: Map<string, string>): { kind: Kind; why: string } {
  if (isAccountabilityForm(titles.get(c.form_id ?? ''))) return { kind: 'accountability', why: 'sent on the accountability form' }
  if ((who.checkin_every || 1) > 1) {
    const { day, hour } = local(c.submitted_at, who.timezone)
    const cy = cycle(who, day, hour)
    const opened = cy.isOpen ? cy.nextOpens : cy.lastOpened
    const main = opened && all.find((x) => {
      if (x.client_id !== c.client_id || x.id === c.id || isAccountabilityForm(titles.get(x.form_id ?? ''))) return false
      const d = local(x.submitted_at, who.timezone).day
      return d >= opened && daysBetween(d, day) >= 3
    })
    if (main) return { kind: 'accountability', why: 'sent in between, after the main check-in for that period was already in' }
  }
  return { kind: 'main', why: 'the first one sent for that check-in period' }
}

export async function listCheckins(coachId: string, q: { type: Kind | 'all'; status: 'waiting' | 'reviewed' | 'all'; days: number; client?: string }) {
  const [everyone, titles] = await Promise.all([clientsOf(coachId), titlesOf(coachId)])
  const want = q.client?.trim().toLowerCase()
  const clients = everyone.filter((c) => (want ? c.full_name.toLowerCase().includes(want) : c.status !== 'archived'))
  if (!clients.length) return { check_ins: [], note: want ? 'No client of yours matches that name.' : 'No clients yet.' }
  const since = Date.now() - q.days * 86400000
  // Look back one more check-in period, to tell main and accountability apart.
  const rows: Brief[] = []
  for (let from = 0; ; from += 500) {
    const page = (ok(await admin.from('checkins').select('id, client_id, form_id, submitted_at, reviewed_at').in('client_id', clients.map((c) => c.id)).eq('kind', 'checkin')
      .gte('submitted_at', new Date(since - 35 * 86400000).toISOString()).order('submitted_at', { ascending: false }).order('id').range(from, from + 499)) ?? []) as Brief[]
    rows.push(...page)
    if (page.length < 500) break
  }
  const found = rows.filter((c) => Date.parse(c.submitted_at) >= since && (q.status === 'all' || Boolean(c.reviewed_at) === (q.status === 'reviewed'))).map((c) => {
    const who = clients.find((x) => x.id === c.client_id)!
    const k = kindOf(c, who, rows, titles)
    return { id: c.id, client: who.full_name, type: k.kind, why_this_type: k.why, form: titles.get(c.form_id ?? '') ?? null, sent: local(c.submitted_at, who.timezone).day, reviewed: Boolean(c.reviewed_at) }
  })
  const match = found.filter((c) => q.type === 'all' || c.type === q.type)
  return { days_looked_back: q.days, total: match.length, check_ins: match.slice(0, 50), ...(q.type === 'all' ? {} : { other_type_not_shown: found.length - match.length }) }
}

const blank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
function say(q: Question, v: Answer) {
  if (Array.isArray(v)) return v.join('; ')
  if (q.type === 'yesno') return v === true || v === 'true' || v === 'yes' ? 'Yes' : 'No'
  if (q.type === 'rating') return `${v}/5${q.lo && q.hi ? ` (1 = ${q.lo}, 5 = ${q.hi})` : ''}`
  return String(v) + (q.type === 'scale' ? '/10' : q.unit ? ` ${q.unit}` : '')
}
function answers(c: Checkin) {
  let section = ''
  const out: { section?: string; question: string; answer: string }[] = []
  for (const q of c.form_snapshot ?? []) {
    if (q.type === 'section') { section = q.label; continue }
    const v = c.answers[q.id]
    if (q.type !== 'photos' && !blank(v)) out.push({ ...(section ? { section } : {}), question: q.label + (q.hint ? ` (${q.hint})` : ''), answer: say(q, v) })
  }
  if (!blank(c.answers.focus_note)) out.push({ question: 'What got in the way of the focus?', answer: String(c.answers.focus_note) })
  return out
}
const review = (c: Checkin) => !c.reviewed_at ? null : c.review ?? (c.review_audio_path ? '(Sammie replied with a voice note, which can\'t be read here)' : '(ticked off without a reply)')

/** One check-in with what Sammie needs to answer it. Null when it isn't one of this coach's clients. */
export async function readCheckin(coachId: string, id: string) {
  const c = ok(await admin.from('checkins').select('*').eq('id', id).eq('kind', 'checkin').maybeSingle()) as Checkin | null
  if (!c) return null
  const who = ok(await admin.from('profiles').select(WHO).eq('id', c.client_id).eq('coach_id', coachId).eq('role', 'client').maybeSingle()) as Who | null
  if (!who) return null
  const t = Date.parse(c.submitted_at)
  const [titles, before, weigh] = await Promise.all([
    titlesOf(coachId),
    admin.from('checkins').select('*').eq('client_id', who.id).eq('kind', 'checkin').lt('submitted_at', c.submitted_at).order('submitted_at', { ascending: false }).limit(12),
    // The weigh-in from the same week, as on the check-in page: up to 6 days before, or the day after
    admin.from('checkins').select('*').eq('client_id', who.id).eq('kind', 'weighin').gte('submitted_at', new Date(t - 6 * 86400000).toISOString()).lte('submitted_at', new Date(t + 86400000).toISOString()).order('submitted_at', { ascending: false }).limit(1),
  ])
  const earlier = (ok(before) ?? []) as Checkin[], w = ((ok(weigh) ?? []) as Checkin[])[0]
  const k = kindOf(c, who, [c, ...earlier], titles)
  const prev = earlier[0]
  const set = earlier.find((x) => x.reviewed_at && x.focus?.length)
  const today = local(new Date().toISOString(), who.timezone)
  const cy = cycle(who, today.day, today.hour)
  const mainIn = earlier.concat(c).some((x) => local(x.submitted_at, who.timezone).day >= cy.nextOpens && kindOf(x, who, [c, ...earlier], titles).kind === 'main')
  return {
    client: who.full_name, type: k.kind, why_this_type: k.why, form: titles.get(c.form_id ?? '') ?? null,
    sent: local(c.submitted_at, who.timezone).day, already_answered: review(c),
    answers: answers(c), photos_attached: c.photo_paths.length,
    focus_sammie_set: set ? { set_on: local(set.reviewed_at!, who.timezone).day, items: set.focus.map((text, i) => ({ text, how_it_went: c.focus_followup?.[String(i)] ?? 'not answered' })) } : null,
    weigh_in_same_week: w ? { sent: local(w.submitted_at, who.timezone).day, answers: answers(w) } : null,
    previous_check_in: prev ? { sent: local(prev.submitted_at, who.timezone).day, type: kindOf(prev, who, earlier, titles).kind, answers: answers(prev), sammies_reply: review(prev) } : null,
    main_check_ins: scheduleLabel(who), next_main_check_in_due: mainIn && cy.isOpen ? nextDueIso(who, addDaysIso(cy.next, 1)) : cy.next,
  }
}
