import { admin, caller, json } from '../lib/shared.mts'
import { setUpClient, siteUrl, stripe } from '../lib/onboarding.mts'

/** Coach backup for when Stripe's webhook didn't reach the app: looks up the invite's payment in Stripe and, if it's paid, sets the client up. */
export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)
  let me: Awaited<ReturnType<typeof caller>>
  try { me = await caller(req) } catch (e) { return json({ error: (e as Error).message }, 500) }
  if (!me) return json({ error: 'Your login has expired. Log out and back in, then try again.' }, 401)
  if (me.role !== 'coach') return json({ error: 'Only the coach can do this' }, 403)
  const b = await req.json().catch(() => ({}))
  const { data: inv } = await admin.from('invites').select('*').eq('id', String(b.id || '')).eq('coach_id', me.id).maybeSingle()
  if (!inv) return json({ error: 'Invite not found' }, 404)
  if (inv.status === 'set_up') return json({ ok: true, already: true })

  let found: Record<string, unknown> | undefined
  try {
    const list = await stripe('checkout/sessions', { 'customer_details[email]': inv.email, limit: '50' }, 'GET') as { data?: Record<string, unknown>[] }
    found = (list.data ?? []).find((s) => s.client_reference_id === inv.id && s.status === 'complete' && (s.payment_status === 'paid' || s.payment_status === 'no_payment_required'))
  } catch (e) { return json({ error: `Couldn't check Stripe: ${(e as Error).message}` }, 502) }
  if (!found) return json({ error: `Stripe doesn't show a payment for ${inv.full_name} yet` }, 404)

  try {
    await setUpClient(inv.id, { customer: found.customer as string, subscription: found.subscription as string }, siteUrl(req))
  } catch (e) {
    await admin.from('invites').update({ status: 'failed', error: (e as Error).message }).eq('id', inv.id)
    return json({ error: (e as Error).message }, 500)
  }
  return json({ ok: true })
}
