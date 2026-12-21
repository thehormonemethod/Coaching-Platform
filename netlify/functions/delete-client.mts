import { admin, caller, json } from '../lib/shared.mts'

/** Permanently deletes an archived client: their login and everything linked to them. */
export default async (req: Request) => {
  let me: Awaited<ReturnType<typeof caller>>
  try { me = await caller(req) } catch (e) { return json({ error: (e as Error).message }, 500) }
  if (!me) return json({ error: 'Your login has expired. Log out and back in, then try again.' }, 401)
  if (me.role !== 'coach') return json({ error: 'Only the coach can do this' }, 403)
  const { client_id } = await req.json().catch(() => ({}))
  const { data: c } = await admin.from('profiles').select('coach_id, status, role').eq('id', client_id).single()
  if (!c || c.coach_id !== me.id || c.role !== 'client') return json({ error: 'Not your client' }, 403)
  if (c.status !== 'archived') return json({ error: 'Archive this client first, then you can delete them.' }, 400)
  const { error } = await admin.auth.admin.deleteUser(client_id)
  return error ? json({ error: error.message }, 400) : json({ ok: true })
}
