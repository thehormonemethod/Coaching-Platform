import { admin } from '../lib/shared.mts'
import { siteUrl, stripe } from '../lib/onboarding.mts'
import { agreementHtml } from '../../src/lib/agreement.ts'

const page = (title: string, text: string) => new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#F4F1EE;font-family:Helvetica,Arial,sans-serif;color:#2B2B33"><div style="background:#fff;border-radius:18px;padding:28px;max-width:420px;margin:16px;border:1px solid #E8E3DF"><h1 style="font-family:Georgia,serif;font-weight:400;color:#1F2A3C">${title}</h1><p>${text}</p></div></body>`, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })

const escH = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Step 1 for packages with an agreement: read it, tick, type your name. Posts to the sign function. */
function signPage(inv: { id: string; token: string; full_name: string }, pkgName: string, agreement: string, err: string | null) {
  const html = `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Your coaching agreement</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,600&family=Fraunces:ital,opsz,wght@0,9..144,400;1,9..144,300&display=swap" rel="stylesheet">
<style>
body{margin:0;background:#F4F1EE;font-family:'DM Sans',Helvetica,Arial,sans-serif;color:#2B2B33;font-size:16px;line-height:1.6}
.wrap{max-width:640px;margin:0 auto;padding:28px 16px 48px}
.kick{font-size:12px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:#7E6478;margin:0}
h1{font-family:Fraunces,Georgia,serif;font-weight:400;font-size:34px;line-height:1.1;color:#1F2A3C;margin:8px 0 6px}
h1 em{font-weight:300;color:#7E6478}
.doc{background:#fff;border:1px solid #E8E3DF;border-radius:18px;padding:6px 20px 12px;margin:18px 0;max-height:60vh;overflow:auto}
.card{background:#fff;border:1px solid #E8E3DF;border-radius:18px;padding:18px 20px}
label.tick{display:flex;gap:10px;align-items:flex-start;margin:0 0 12px;cursor:pointer}
label.tick input{width:20px;height:20px;margin-top:3px;accent-color:#7E6478;flex:none}
.name{display:block;font-weight:600;margin:6px 0 6px}
input[type=text]{width:100%;box-sizing:border-box;font:inherit;font-size:18px;padding:12px 14px;border:1px solid #C8B6C2;border-radius:12px;background:#FAF8F6}
button{margin-top:16px;width:100%;border:0;border-radius:99px;background:#7E6478;color:#fff;font:inherit;font-weight:600;font-size:17px;padding:14px}
button:active{transform:scale(.98)}button:disabled{background:#B8A9B4;cursor:wait}
.muted{color:#6E6670;font-size:14px}
.err{background:#EAE2E7;border-radius:12px;padding:10px 14px;margin-bottom:12px;color:#1F2A3C}
</style></head><body><div class="wrap">
<p class="kick">Before you join</p>
<h1>Your coaching <em>agreement</em></h1>
<p class="muted" style="margin:0">${escH(pkgName)} with Sammie. Read it through, then sign below. You'll be emailed a copy.</p>
<div class="doc">${agreementHtml(agreement)}</div>
<form class="card" method="post" action="/.netlify/functions/sign">
${err ? `<div class="err">${escH(err)}</div>` : ''}
<input type="hidden" name="i" value="${escH(inv.id)}"><input type="hidden" name="t" value="${escH(inv.token)}">
<label class="tick"><input type="checkbox" name="agree" required><span>I've read and agree to this coaching agreement</span></label>
<label class="tick"><input type="checkbox" name="share"><span>Optional: I'm happy for Sammie to share my results, progress and feedback (first name only or no name)</span></label>
<label class="name" for="nm">Type your full name to sign</label>
<input id="nm" type="text" name="name" required autocomplete="name" placeholder="${escH(inv.full_name)}">
<button type="submit">Sign and continue to payment</button>
<p class="muted" style="margin:10px 0 0;text-align:center">Next you'll pay securely with Stripe.</p>
</form></div><script>document.querySelector('form').addEventListener('submit',function(){var b=this.querySelector('button');b.disabled=true;b.textContent='Signing, taking you to payment…'})</script></body></html>`
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
}

/** The link in the invite email. Makes a fresh Stripe checkout each time it's opened, so it never goes stale. */
export default async (req: Request) => {
  const u = new URL(req.url)
  const { data: inv } = await admin.from('invites').select('*').eq('id', u.searchParams.get('i') ?? '').maybeSingle()
  if (!inv || inv.token !== u.searchParams.get('t')) return page('Link not found', 'This payment link isn\'t right. Message Sammie and she\'ll send you a fresh one.')
  if (inv.status === 'set_up' || inv.status === 'paid') return page('You\'re already in 🤎', 'Your payment went through. Check your email for the link to open your app.')
  if (inv.status === 'cancelled') return page('This invite has closed', 'Message Sammie and she\'ll sort it out.')
  if (Date.now() - new Date(inv.sent_at).getTime() > 14 * 86400000) return page('This link has expired', 'Message Sammie and she\'ll send you a fresh one.')
  const { data: pkg } = await admin.from('packages').select('stripe_price_id, name, agreement').eq('id', inv.package_id).maybeSingle()
  if (!pkg?.stripe_price_id) return page('Almost ready', 'Payments for this package aren\'t switched on yet. Message Sammie.')
  if (pkg.agreement && !inv.signed_at) return signPage(inv, pkg.name, pkg.agreement, u.searchParams.get('err'))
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
      // Lets a client type a Stripe promotion code (e.g. one Sammie uses to test on herself).
      allow_promotion_codes: 'true',
      // With a 100% off code there is nothing to pay, so don't ask for a card.
      payment_method_collection: 'if_required',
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
