import { admin } from '../lib/shared.mts'
import { sendEmail, signedCopyEmail, siteUrl } from '../lib/onboarding.mts'

/** Saves a client's signature on their invite's agreement, emails the signed copy, then sends them on to pay. */
export default async (req: Request) => {
  if (req.method !== 'POST') return new Response('Use the link in your email', { status: 405 })
  const f = await req.formData()
  const id = String(f.get('i') ?? ''), t = String(f.get('t') ?? '')
  const name = String(f.get('name') ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
  const site = siteUrl(req)
  const back = (err?: string) => new Response(null, { status: 303, headers: { location: `${site}/.netlify/functions/pay?i=${encodeURIComponent(id)}&t=${encodeURIComponent(t)}${err ? `&err=${encodeURIComponent(err)}` : ''}` } })

  const { data: inv } = await admin.from('invites').select('*').eq('id', id).maybeSingle()
  if (!inv || inv.token !== t) return back() // pay shows "link not found"
  if (inv.signed_at || inv.status !== 'sent') return back()
  if (f.get('agree') !== 'on') return back('Please tick that you\'ve read and agree.')
  if (name.length < 3) return back('Please type your full name to sign.')

  const { data: pkg } = await admin.from('packages').select('name, agreement').eq('id', inv.package_id).maybeSingle()
  if (!pkg?.agreement) return back()
  const signedAt = new Date().toISOString()
  const share = f.get('share') === 'on'
  const ip = req.headers.get('x-nf-client-connection-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
  const { error } = await admin.from('invites').update({ signed_name: name, signed_at: signedAt, signed_ip: ip, agreement_text: pkg.agreement, share_consent: share }).eq('id', inv.id).is('signed_at', null)
  if (error) return back('Something went wrong saving your signature. Please try again.')

  const base = { first: String(inv.full_name).split(' ')[0], pkgName: pkg.name, agreement: pkg.agreement, name, signedAt, email: inv.email, shareConsent: share }
  await sendEmail(inv.email, `Your signed ${pkg.name} agreement`, signedCopyEmail({ ...base, forCoach: false })).catch((e) => console.error('client copy failed', e))
  const { data: coach } = await admin.from('profiles').select('email').eq('id', inv.coach_id).maybeSingle()
  const coachTo = process.env.REPLY_TO_EMAIL || coach?.email
  if (coachTo) await sendEmail(coachTo, `${name} signed the ${pkg.name} agreement`, signedCopyEmail({ ...base, forCoach: true })).catch((e) => console.error('coach copy failed', e))
  return back()
}
