import { admin } from '../lib/shared.mts'
import { coachTask, setUpClient, siteUrl, stripeSignatureProblem } from '../lib/onboarding.mts'

/** Stripe tells us about payments here. */
export default async (req: Request) => {
  const raw = await req.text()
  const problem = stripeSignatureProblem(raw, req.headers.get('stripe-signature'))
  if (problem) { console.error('stripe webhook rejected:', problem); return new Response(problem, { status: 400 }) }
  const ev = JSON.parse(raw) as { type: string; data?: { object?: Record<string, unknown> } }
  if (!ev.data?.object) return new Response(`Got a thin event (${ev.type}). In Stripe, set this destination's payload style to Snapshot.`, { status: 400 })
  const o = ev.data.object

  if (ev.type === 'checkout.session.completed') {
    const inviteId = String(o.client_reference_id || (o.metadata as Record<string, string> | undefined)?.invite_id || '')
    if (!inviteId) return new Response('ok')
    try {
      await setUpClient(inviteId, { customer: o.customer as string, subscription: o.subscription as string }, siteUrl(req))
    } catch (e) {
      const msg = (e as Error).message
      const { data: inv } = await admin.from('invites').update({ status: 'failed', error: msg }).eq('id', inviteId).select().maybeSingle()
      if (inv) await coachTask(inv.coach_id, null, `${inv.full_name} paid, but setting up their app didn't finish: ${msg}`)
      return new Response('Setup failed: ' + msg, { status: 500 }) // Stripe retries
    }
  }

  if (ev.type === 'invoice.payment_failed' || ev.type === 'customer.subscription.deleted') {
    const sub = String(ev.type === 'invoice.payment_failed' ? ((o.parent as { subscription_details?: { subscription?: string } } | undefined)?.subscription_details?.subscription ?? o.subscription ?? '') : o.id)
    const { data: inv, error } = await admin.from('invites').select('*').eq('stripe_subscription_id', sub).limit(1).maybeSingle()
    if (error) return new Response(`Couldn't look up the invite: ${error.message}`, { status: 500 })
    if (!inv) return new Response(`ok, but no invite has subscription ${sub}, so no task was added`)
    try {
      await coachTask(inv.coach_id, inv.client_id, ev.type === 'invoice.payment_failed' ? `${inv.full_name}'s payment didn't go through` : `${inv.full_name}'s payments have stopped (subscription cancelled)`)
    } catch (e) { return new Response((e as Error).message, { status: 500 }) }
    return new Response(`ok, task added for ${inv.full_name}`)
  }
  return new Response('ok')
}
