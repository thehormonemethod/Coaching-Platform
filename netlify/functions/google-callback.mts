import { finishGoogle } from '../lib/google.mts'

/** Google sends the coach back here after she says yes (or no). */
export default async (req: Request) => {
  const u = new URL(req.url)
  const back = (q: string) => Response.redirect(`${u.origin}/calendar?google=${q}`, 302)
  const state = u.searchParams.get('state') || '', code = u.searchParams.get('code') || ''
  if (u.searchParams.get('error') || !code || !state) return back('cancelled')
  try { await finishGoogle(state, code, u.origin); return back('connected') } catch (e) {
    const m = (e as Error).message
    console.error('google sign-in', m)
    return back(m === 'boxes' || m === 'expired' ? m : 'error')
  }
}
