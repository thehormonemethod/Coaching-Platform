import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { admin, pushTo } from './shared.mts'
import { addDaysIso, DEFAULT_DUE_WEEKDAY, onOrAfterWeekday } from '../../src/lib/schedule.ts'
import { agreementHtml } from '../../src/lib/agreement.ts'

export const token = () => randomBytes(18).toString('hex')

/** The live site address, for links in emails. */
/** The address the request came in on, so a test link's emails point back at the test link. Falls back to the main site. */
export const siteUrl = (req?: Request) => (req ? new URL(req.url).origin : '') || process.env.URL || ''

const FROM = () => process.env.EMAIL_FROM || 'Sammie Marfell <sammie@thehormonemethod.com.au>'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Send an email through Resend. Throws with a plain message if it can't. */
export async function sendEmail(to: string, subject: string, html: string) {
  const key = process.env.RESEND_API_KEY
  if (!key) throw new Error('Email isn\'t set up yet: add RESEND_API_KEY in Netlify')
  const body: Record<string, unknown> = { from: FROM(), to: [to], subject, html }
  if (process.env.REPLY_TO_EMAIL) body.reply_to = process.env.REPLY_TO_EMAIL
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const j = await res.json().catch(() => ({}))
    throw new Error(`The email didn't send: ${(j as { message?: string }).message || res.status}`)
  }
}

/** Shared look for every email: greige page, white card, Fraunces heading. */
export function emailLayout(inner: string) {
  return `<!doctype html><html><body style="margin:0;background:#F4F1EE;padding:24px 12px;font-family:'DM Sans',Helvetica,Arial,sans-serif;color:#2B2B33;font-size:16px;line-height:1.6">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:18px;padding:28px 26px;border:1px solid #E8E3DF">${inner}</div>
<p style="text-align:center;font-size:12px;color:#6E6670;margin:16px 0 0">The Hormone Method · Sammie Marfell</p>
</body></html>`
}

export const button = (href: string, label: string) =>
  `<p style="margin:22px 0"><a href="${esc(href)}" style="display:inline-block;background:#7E6478;color:#ffffff;text-decoration:none;font-weight:600;border-radius:99px;padding:12px 24px">${esc(label)}</a></p>`

export interface Pkg {
  id: string; coach_id: string; name: string; price_label: string | null; stripe_price_id: string | null
  tags: string[]; group_ids: string[]; checkin_every: number; first_checkin_days: number; checkin_form_id: string | null
  intake_form_ids: string[]; habits: string[]; welcome_message: string | null; email_included: string[]; email_terms: string[]; agreement?: string | null
}

export function inviteEmail(first: string, pkg: Pkg, payUrl: string) {
  const list = (items: string[]) => items.length ? `<ul style="margin:6px 0 0;padding-left:20px">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''
  const terms = pkg.email_terms.length
    ? `<div style="background:#F4F1EE;border-radius:12px;padding:14px 16px;margin-top:16px"><b>Payment</b>${pkg.email_terms.map((t) => `<div>${esc(t)}</div>`).join('')}</div>` : ''
  const price = (pkg.price_label || '').match(/\$[\d.,]+/)?.[0]
  return emailLayout(`
<h1 style="font-family:Fraunces,Georgia,serif;font-weight:400;font-size:28px;line-height:1.15;color:#1F2A3C;margin:0 0 14px">Hey ${esc(first)}, I'm so happy you're joining me! 🤎</h1>
${pkg.email_included.length ? `<p style="margin:0">Here's what you've signed up for with <b>${esc(pkg.name)}</b>:</p>${list(pkg.email_included)}` : ''}
${terms}
<p style="margin:16px 0 0">${pkg.agreement ? 'Tap below to read and sign your coaching agreement, then make your first payment. Your app will be ready straight away.' : 'Tap below to make your first payment and your app will be ready straight away.'}</p>
${button(payUrl, pkg.agreement ? 'Read, sign and join' : price ? `Join and pay ${price}` : 'Join and pay')}
<p style="margin:0">Can't wait to get started,<br>Sammie</p>`)
}

/** The signed agreement, emailed to the client (and a copy to the coach). */
export function signedCopyEmail(opts: { forCoach: boolean; first: string; pkgName: string; agreement: string; name: string; signedAt: string; email: string; shareConsent: boolean }) {
  const when = new Date(opts.signedAt).toLocaleString('en-AU', { timeZone: 'Australia/Brisbane', dateStyle: 'long', timeStyle: 'short' })
  const intro = opts.forCoach
    ? `<p style="margin:0 0 14px"><b>${esc(opts.name)}</b> (${esc(opts.email)}) signed the ${esc(opts.pkgName)} agreement.</p>`
    : `<h1 style="font-family:Fraunces,Georgia,serif;font-weight:400;font-size:26px;line-height:1.15;color:#1F2A3C;margin:0 0 12px">Your signed agreement, ${esc(opts.first)} 🤎</h1><p style="margin:0 0 14px">Here's a copy of the coaching agreement you signed, for your records. Keep this email somewhere safe.</p>`
  return emailLayout(`${intro}
<div style="border:1px solid #E8E3DF;border-radius:14px;padding:6px 18px 10px;font-size:15px">${agreementHtml(opts.agreement)}</div>
<div style="background:#F4F1EE;border-radius:12px;padding:14px 16px;margin-top:16px;font-size:15px">
<div><b>Signed by:</b> ${esc(opts.name)}</div>
<div><b>Email:</b> ${esc(opts.email)}</div>
<div><b>Date:</b> ${esc(when)} (Brisbane time)</div>
<div><b>Agreed to:</b> I've read and agree to this coaching agreement</div>
<div><b>Sharing results:</b> ${opts.shareConsent ? 'Yes, happy for Sammie to share my results (first name only or no name)' : 'No'}</div>
</div>`)
}

export function welcomeEmail(first: string, loginUrl: string, paid = true) {
  return emailLayout(`
<h1 style="font-family:Fraunces,Georgia,serif;font-weight:400;font-size:28px;line-height:1.15;color:#1F2A3C;margin:0 0 14px">You're in, ${esc(first)}! 🤎</h1>
<p style="margin:0">${paid ? 'Your payment went through and your' : 'Your'} coaching app is all set up.</p>
${button(loginUrl, 'Open my app')}
<p style="margin:0">You'll choose your password the first time you open it. Then add the app to your phone's home screen: on iPhone tap <b>Share</b>, then <b>Add to Home Screen</b>. On Android tap the menu, then <b>Install app</b>.</p>
<p style="margin:14px 0 0">Start with your intake forms so I can get to know you.</p>
<p style="margin:14px 0 0">Sammie</p>`)
}

// ---------------------------------------------------------------- Stripe
export async function stripe(path: string, params: Record<string, string> = {}, method: 'GET' | 'POST' = 'POST') {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) throw new Error('Payments aren\'t set up yet: add STRIPE_SECRET_KEY in Netlify')
  const body = new URLSearchParams(params).toString()
  const res = await fetch(`https://api.stripe.com/v1/${path}${method === 'GET' && body ? `?${body}` : ''}`, {
    method,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: method === 'POST' ? body : undefined,
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((j as { error?: { message?: string } }).error?.message || `Stripe said no (${res.status})`)
  return j as Record<string, unknown>
}

/** Checks a Stripe webhook really came from Stripe. Returns '' when it did, otherwise the reason. */
export function stripeSignatureProblem(raw: string, header: string | null) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim()
  if (!secret) return 'STRIPE_WEBHOOK_SECRET is missing in Netlify'
  if (!secret.startsWith('whsec_')) return 'STRIPE_WEBHOOK_SECRET in Netlify should start with whsec_ (the endpoint signing secret)'
  if (!header) return 'No Stripe-Signature header'
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]))
  const t = Number(parts.t)
  if (!t || Math.abs(Date.now() / 1000 - t) > 600) return 'Signature timestamp too old'
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3))
  const expected = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')
  const ok = sigs.some((s) => s.length === expected.length && timingSafeEqual(Buffer.from(s), Buffer.from(expected)))
  return ok ? '' : 'Signature does not match: STRIPE_WEBHOOK_SECRET in Netlify is not this endpoint\'s signing secret'
}
export const stripeSigned = (raw: string, header: string | null) => stripeSignatureProblem(raw, header) === ''

// ---------------------------------------------------------------- set up a paid client
/** Creates the client's account and applies everything in their package. Safe to call twice. */
export async function setUpClient(inviteId: string, stripeIds: { customer?: string; subscription?: string }, site: string, opts: { quiet?: boolean } = {}) {
  const { data: inv } = await admin.from('invites').select('*').eq('id', inviteId).single()
  if (!inv) throw new Error('Invite not found')
  if (inv.status === 'set_up') return inv
  await admin.from('invites').update({ status: 'paid', paid_at: stripeIds.customer ? new Date().toISOString() : null, stripe_customer_id: stripeIds.customer ?? null, stripe_subscription_id: stripeIds.subscription ?? null }).eq('id', inv.id)

  const { data: pkg } = await admin.from('packages').select('*').eq('id', inv.package_id).maybeSingle() as { data: Pkg | null }
  const coachId: string = inv.coach_id
  const email = String(inv.email).toLowerCase()

  // The login. If they already have one (a returning client), reuse it.
  let clientId: string | null = null
  const { data: existing } = await admin.from('profiles').select('id, coach_id').eq('email', email).maybeSingle()
  if (existing && existing.coach_id === coachId) clientId = existing.id
  if (!clientId) {
    const { data, error } = await admin.auth.admin.createUser({
      email, password: token() + 'Aa1!', email_confirm: true,
      user_metadata: { full_name: inv.full_name, needs_password: true },
      app_metadata: { coach_id: coachId },
    })
    if (error) throw new Error(error.message)
    clientId = data.user.id
  }

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' })
  // First check-in lands on a Wednesday (opens Monday), as close to first_checkin_days after joining as possible.
  const anchor = onOrAfterWeekday(addDaysIso(today, (pkg?.first_checkin_days ?? 14) - 3), DEFAULT_DUE_WEEKDAY)
  let formId = pkg?.checkin_form_id ?? null
  if (!formId) formId = (await admin.from('checkin_forms').select('id').eq('coach_id', coachId).eq('is_default', true).limit(1).maybeSingle()).data?.id ?? null
  await admin.from('profiles').update({
    role: 'client', coach_id: coachId, full_name: inv.full_name, email, status: 'active',
    plan_name: pkg?.name ?? null, start_date: today,
    tags: pkg?.tags ?? [], intake_form_ids: pkg?.intake_form_ids ?? [],
    checkin_every: pkg?.checkin_every ?? 2, checkin_anchor: anchor, checkin_day: new Date(anchor + 'T12:00:00').getDay(),
    checkin_form_id: formId,
  }).eq('id', clientId)

  if (pkg) {
    if (pkg.habits.length) {
      const { data: have } = await admin.from('habits').select('name').eq('client_id', clientId)
      const names = new Set((have ?? []).map((h) => h.name))
      const rows = pkg.habits.filter((h) => !names.has(h)).map((name, sort) => ({ client_id: clientId, name, sort }))
      if (rows.length) await admin.from('habits').insert(rows)
    }
    if (pkg.group_ids.length) await admin.from('group_members').upsert(pkg.group_ids.map((group_id) => ({ group_id, client_id: clientId })), { onConflict: 'group_id,client_id', ignoreDuplicates: true })
    if (pkg.welcome_message?.trim()) await admin.from('messages').insert({ client_id: clientId, sender_id: coachId, body: pkg.welcome_message.trim() })
  }

  const loginToken = token()
  await admin.from('invites').update({ status: 'set_up', client_id: clientId, login_token: loginToken, error: null }).eq('id', inv.id)
  const first = String(inv.full_name).split(' ')[0] || 'lovely'
  // Quiet: the coach is moving their history across first and sends the welcome email later.
  if (!opts.quiet) {
    await sendEmail(email, 'Your coaching app is ready 🤎', welcomeEmail(first, `${site}/.netlify/functions/login?t=${loginToken}`, !!stripeIds.customer))
    await admin.from('invites').update({ welcome_sent_at: new Date().toISOString() }).eq('id', inv.id)
  }
  await pushTo(coachId, { title: 'New client 🎉', body: `${inv.full_name} ${stripeIds.customer ? 'paid and ' : ''}is all set up`, url: `/clients/${clientId}` }).catch(() => 0)
  return { ...inv, status: 'set_up', client_id: clientId }
}

export async function coachTask(coachId: string, clientId: string | null, title: string) {
  const { error } = await admin.from('tasks').insert({ coach_id: coachId, client_id: clientId, title, due_date: new Date().toISOString().slice(0, 10) })
  if (error) throw new Error(`Couldn't add the task: ${error.message}`)
}
