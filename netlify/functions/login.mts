import { admin } from '../lib/shared.mts'
import { siteUrl } from '../lib/onboarding.mts'

/** The "Open my app" link in the welcome email. Makes a fresh one-time login link each time, so it doesn't expire. */
export default async (req: Request) => {
  const site = siteUrl(req)
  const t = new URL(req.url).searchParams.get('t') ?? ''
  const { data: inv } = t ? await admin.from('invites').select('email, paid_at, status').eq('login_token', t).maybeSingle() : { data: null }
  const fresh = inv && inv.status === 'set_up' && Date.now() - new Date(inv.paid_at).getTime() < 30 * 86400000
  if (!fresh) return Response.redirect(site, 302)
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: inv.email, options: { redirectTo: site } })
  if (error || !data.properties?.action_link) return Response.redirect(site, 302)
  return Response.redirect(data.properties.action_link, 302)
}
