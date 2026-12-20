import { admin, caller, json } from '../lib/shared.mts'

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)
  let me: Awaited<ReturnType<typeof caller>>
  try { me = await caller(req) } catch (e) { return json({ error: (e as Error).message }, 500) }
  if (!me) return json({ error: 'Your login has expired. Log out and back in, then try again.' }, 401)
  if (me.role !== 'coach') return json({ error: 'Only the coach can add clients' }, 403)
  const b = await req.json().catch(() => ({}))
  const email = String(b.email || '').trim().toLowerCase()
  const full_name = String(b.full_name || '').trim()
  const password = String(b.password || '')
  if (!email || !full_name) return json({ error: 'Name and email are needed' }, 400)
  if (password.length < 8) return json({ error: 'Password needs at least 8 characters' }, 400)

  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { full_name },
    app_metadata: { coach_id: me.id },
  })
  if (error) return json({ error: error.message.includes('already') ? 'Someone already has a login with that email' : error.message }, 400)

  const { data: form } = await admin.from('checkin_forms').select('id').eq('coach_id', me.id).eq('is_default', true).limit(1).maybeSingle()
  await admin.from('profiles').update({
    role: 'client', coach_id: me.id, full_name,
    plan_name: b.plan_name || null,
    checkin_day: Number.isInteger(b.checkin_day) ? b.checkin_day : 0,
    checkin_every: [1, 2, 4].includes(b.checkin_every) ? b.checkin_every : 1,
    checkin_anchor: /^\d{4}-\d{2}-\d{2}$/.test(b.checkin_anchor ?? '') ? b.checkin_anchor : null,
    checkin_form_id: form?.id ?? null,
    tags: Array.isArray(b.tags) ? b.tags.filter((t: unknown) => typeof t === 'string').slice(0, 10) : [],
  }).eq('id', data.user.id)
  return json({ id: data.user.id })
}
