import { admin } from '../lib/shared.mts'
import { siteUrl, stripe } from '../lib/onboarding.mts'

const page = (title: string, text: string) => new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#F4F1EE;font-family:Helvetica,Arial,sans-serif;color:#2B2B33"><div style="background:#fff;border-radius:18px;padding:28px;max-width:420px;margin:16px;border:1px solid #E8E3DF"><h1 style="font-family:Georgia,serif;font-weight:400;color:#1F2A3C">${title}</h1><p>${text}</p></div></body>`, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })

/** The link in the invite email. Makes a fresh Stripe checkout each time it's opened, so it never goes stale. */
export default async (req: Request) => {
  const u = new URL(req.url)
  const { data: inv } = await admin.from('invites').select('*').eq('id', u.searchParams.get('i') ?? '').maybeSingle()
  if (!inv || inv.token !== u.searchParams.get('t')) return page('Link not found', 'This payment link isn\'t right. Message Sammie and she\'ll send you a fresh one.')
  if (inv.status === 'set_up' || inv.status === 'paid') return page('You\'re already in 🤎', 'Your payment went through. Check your email for the link to open your app.')
  if (inv.status === 'cancelled') return page('This invite has closed', 'Message Sammie and she\'ll sort it out.')
  if (Date.now() - new Date(inv.sent_at).getTime() > 14 * 86400000) return page('This link has expired', 'Message Sammie and she\'ll send you a fresh one.')
  const { data: pkg } = await admin.from('packages').select('stripe_price_id, name').eq('id', inv.package_id).maybeSingle()
  if (!pkg?.stripe_price_id) return page('Almost ready', 'Payments for this package aren\'t switched on yet. Message Sammie.')
  const site = siteUrl(req)
  try {
    const s = await stripe('checkout/sessions', {
      mode: 'subscription',
      'line_items[0][price]': pkg.stripe_price_id,
      'line_items[0][quantity]': '1',
      customer_email: inv.email,
      client_reference_id: inv.id,
      'metadata[invite_id]': inv.id,
      'subscription_data[metadata][invite_id]': inv.id,
      success_url: `${site}/?joined=1`,
      cancel_url: `${site}/.netlify/functions/pay?i=${inv.id}&t=${inv.token}&back=1`,
    })
    return new Response(null, { status: 303, headers: { location: String(s.url) } })
  } catch (e) {
    // Keep the technical detail for the coach (shown under the invite), not the client.
    console.error('checkout failed', (e as Error).message)
    await admin.from('invites').update({ error: `Payment page didn't open: ${(e as Error).message}` }).eq('id', inv.id)
    return page('Something went wrong', 'We couldn\'t open the payment page just now. Please try again in a few minutes, or message Sammie and she\'ll sort it out.')
  }
}
