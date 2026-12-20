import { admin, caller, json } from '../lib/shared.mts'

export default async (req: Request) => {
  let me: Awaited<ReturnType<typeof caller>>
  try { me = await caller(req) } catch (e) { return json({ error: (e as Error).message }, 500) }
  if (!me) return json({ error: 'Your login has expired. Log out and back in, then try again.' }, 401)
  if (me.role !== 'coach') return json({ error: 'Only the coach can do this' }, 403)
  const { client_id, password } = await req.json().catch(() => ({}))
  if (!password || String(password).length < 8) return json({ error: 'Password needs at least 8 characters' }, 400)
  const { data: c } = await admin.from('profiles').select('coach_id').eq('id', client_id).single()
  if (!c || c.coach_id !== me.id) return json({ error: 'Not your client' }, 403)
  const { error } = await admin.auth.admin.updateUserById(client_id, { password: String(password) })
  return error ? json({ error: error.message }, 400) : json({ ok: true })
}
