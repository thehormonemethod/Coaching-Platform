import type { Config } from '@netlify/functions'
import { admin } from '../lib/shared.mts'
import { syncLink, type Link } from '../lib/wearables.mts'

/** Every 4 hours: pull the last 3 days from every connected Oura and WHOOP. */
export default async () => {
  const { data } = await admin.from('wearable_links').select('client_id, provider, access_token, refresh_token, expires_at').in('provider', ['oura', 'whoop']).not('access_token', 'is', null)
  let rows = 0, failed = 0
  for (const l of (data ?? []) as Link[]) {
    try { rows += await syncLink(l, 3) } catch { failed++ }
  }
  return new Response(JSON.stringify({ rows, failed }))
}

export const config: Config = { schedule: '0 */4 * * *' }
