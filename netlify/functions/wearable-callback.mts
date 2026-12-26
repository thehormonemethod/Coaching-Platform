import { finishSignIn, syncClient } from '../lib/wearables.mts'

/** Oura or WHOOP sends her back here after she says yes (or no). */
export default async (req: Request) => {
  const u = new URL(req.url)
  const back = (q: string) => Response.redirect(`${u.origin}/?wearable=${q}`, 302)
  const state = u.searchParams.get('state') || ''
  const code = u.searchParams.get('code') || ''
  if (u.searchParams.get('error') || !code || !state) return back('cancelled')
  try {
    const { clientId, provider } = await finishSignIn(state, code, u.origin)
    await syncClient(clientId, 30).catch(() => 0)
    return back(`connected-${provider}`)
  } catch (e) {
    console.error('wearable sign-in', (e as Error).message)
    return back('error')
  }
}
