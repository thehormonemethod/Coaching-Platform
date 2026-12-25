import { admin, caller, json } from '../lib/shared.mts'
import { inviteEmail, sendEmail, setUpClient, siteUrl, token, welcomeEmail, type Pkg } from '../lib/onboarding.mts'

/** Coach invites someone: saves the invite and emails them the package payment link. Also resends. */
export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)
  let me: Awaited<ReturnType<typeof caller>>
  try { me = await caller(req) } catch (e) { return json({ error: (e as Error).message }, 500) }
  if (!me) return json({ error: 'Your login has expired. Log out and back in, then try again.' }, 401)
  if (me.role !== 'coach') return json({ error: 'Only the coach can invite people' }, 403)
  const b = await req.json().catch(() => ({}))

  // Send (or resend) the welcome email and login link to a client who is already set up.
  if (b.welcome_client_id) {
    const { data: wi } = await admin.from('invites').select('*').eq('client_id', b.welcome_client_id).eq('coach_id', me.id).eq('status', 'set_up').order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (!wi) return json({ error: 'She was added without an invite, so there is no welcome email to send. Set her a password below instead.' }, 404)
    const loginToken = token()
    await admin.from('invites').update({ login_token: loginToken }).eq('id', wi.id)
    try {
      await sendEmail(String(wi.email), 'Your coaching app is ready 🤎', welcomeEmail(String(wi.full_name).split(' ')[0] || 'lovely', `${siteUrl(req)}/.netlify/functions/login?t=${loginToken}`, !!wi.stripe_customer_id))
    } catch (e) { return json({ error: (e as Error).message }, 500) }
    const sentAt = new Date().toISOString()
    await admin.from('invites').update({ welcome_sent_at: sentAt }).eq('id', wi.id)
    return json({ ok: true, sent_at: sentAt })
  }

  let inv: Record<string, unknown> | null = null
  if (b.resend_id) {
    inv = (await admin.from('invites').select('*').eq('id', b.resend_id).eq('coach_id', me.id).maybeSingle()).data
    if (!inv) return json({ error: 'Invite not found' }, 404)
    if (inv.status === 'set_up') return json({ error: 'They have already joined' }, 400)
  } else {
    const email = String(b.email || '').trim().toLowerCase()
    const full_name = String(b.full_name || '').trim()
    if (!full_name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Add their name and a valid email' }, 400)
    const { data: taken } = await admin.from('profiles').select('id, coach_id, status').eq('email', email).maybeSingle()
    if (taken && taken.status !== 'archived') return json({ error: 'Someone with that email already has a login' }, 400)
    const { data, error } = await admin.from('invites').insert({ coach_id: me.id, package_id: b.package_id, full_name, email, token: token() }).select().single()
    if (error) return json({ error: error.message }, 400)
    inv = data
  }

  const { data: pkg } = await admin.from('packages').select('*').eq('id', inv!.package_id).eq('coach_id', me.id).maybeSingle() as { data: Pkg | null }
  if (!pkg) return json({ error: 'Choose a package first' }, 400)
  // Already paying another way (e.g. moving from another app): set them up now and send their login.
  if (b.skip_payment && !b.resend_id) {
    try { await setUpClient(String(inv!.id), {}, siteUrl(req), { quiet: !!b.quiet }) } catch (e) {
      await admin.from('invites').update({ error: (e as Error).message }).eq('id', inv!.id)
      return json({ error: (e as Error).message }, 500)
    }
    return json({ id: inv!.id, set_up: true, quiet: !!b.quiet })
  }
  if (!pkg.stripe_price_id) return json({ error: `Add the Stripe Price ID to ${pkg.name} first` }, 400)
  const payUrl = `${siteUrl(req)}/.netlify/functions/pay?i=${inv!.id}&t=${inv!.token}`
  try {
    await sendEmail(String(inv!.email), `Welcome to ${pkg.name} 🤎`, inviteEmail(String(inv!.full_name).split(' ')[0], pkg, payUrl))
  } catch (e) {
    await admin.from('invites').update({ error: (e as Error).message }).eq('id', inv!.id)
    return json({ error: (e as Error).message }, 500)
  }
  await admin.from('invites').update({ status: 'sent', sent_at: new Date().toISOString(), error: null }).eq('id', inv!.id)
  return json({ id: inv!.id, pay_url: payUrl })
}
