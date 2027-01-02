import { admin, caller, json, pushTo, tellClient } from '../lib/shared.mts'

/** Called by the app right after something happens that the other person should hear about. */
export default async (req: Request) => {
  let me: Awaited<ReturnType<typeof caller>>
  try { me = await caller(req) } catch (e) { return json({ error: (e as Error).message }, 500) }
  if (!me) return json({ error: 'Not logged in' }, 401)
  const b = await req.json().catch(() => ({}))
  const first = (n: string) => (n || '').split(' ')[0] || 'Your client'

  // A new chat message
  if (b.message_id) {
    const { data: m } = await admin.from('messages').select('*').eq('id', b.message_id).single()
    if (!m || m.sender_id !== me.id) return json({ ok: false })
    if (me.role === 'coach') await tellClient(m.client_id, { title: 'Sammie', body: m.body || (m.kind === 'voice' ? 'Sent you a voice note' : 'Sent you something'), url: '/chat' }, 'Message from Sammie')
    else if (me.coach_id) await pushTo(me.coach_id, { title: first(me.full_name), body: m.body || 'Sent you something', url: `/messages/${me.id}` })
  }
  // Coach reviewed a check-in
  if (b.checkin_id && me.role === 'coach') {
    const { data: c } = await admin.from('checkins').select('id, client_id, review, review_audio_path').eq('id', b.checkin_id).single()
    const { data: p } = c ? await admin.from('profiles').select('coach_id').eq('id', c.client_id).single() : { data: null }
    if (c && p?.coach_id === me.id) {
      const text = (c.review || '').replace(/\s+/g, ' ').trim()
      const hasLink = /https?:\/\//.test(text)
      const body = text ? (text.length > 120 ? text.slice(0, 117) + '…' : text) : c.review_audio_path ? 'Sammie sent you a voice note' : 'Tap to read what Sammie said'
      await tellClient(c.client_id, { title: hasLink ? 'Your check-in review is in 🤎 (with a video)' : 'Your check-in review is in 🤎', body, url: `/checkin?c=${c.id}` })
    }
  }
  // Client sent a check-in
  if (b.new_checkin_id && me.role === 'client' && me.coach_id) {
    const { data: c } = await admin.from('checkins').select('id, client_id, kind, form_snapshot').eq('id', b.new_checkin_id).single()
    if (c?.client_id === me.id) await pushTo(me.coach_id, c.kind === 'intake'
      ? { title: 'Onboarding form done', body: `${first(me.full_name)} finished an onboarding form`, url: `/clients/${me.id}` }
      : { title: 'New check-in', body: `${first(me.full_name)} just checked in`, url: `/clients/${me.id}/checkins?c=${c.id}` })
  }
  if (b.new_weighin_id && me.role === 'client' && me.coach_id) {
    const { data: c } = await admin.from('checkins').select('id, client_id').eq('id', b.new_weighin_id).single()
    if (c?.client_id === me.id) await pushTo(me.coach_id, { title: 'New weigh-in', body: `${first(me.full_name)} logged her weekly weigh-in`, url: `/clients/${me.id}/progress` })
  }
  // Client finished her health appraisal
  if (b.new_appraisal_id && me.role === 'client' && me.coach_id) {
    const { data: a } = await admin.from('appraisals').select('client_id, submitted_at').eq('id', b.new_appraisal_id).single()
    if (a?.client_id === me.id && a.submitted_at) await pushTo(me.coach_id, { title: 'Health appraisal done', body: `${first(me.full_name)}'s results are ready`, url: `/clients/${me.id}/appraisal` })
  }
  // Coach sent her a health appraisal
  if (b.appraisal_client_id && me.role === 'coach') {
    const { data: p } = await admin.from('profiles').select('coach_id').eq('id', b.appraisal_client_id).single()
    if (p?.coach_id === me.id) await tellClient(b.appraisal_client_id, { title: 'Your health appraisal is ready', body: 'Do it a part at a time if you like. It saves as you go 🤎', url: '/appraisal' })
  }
  // Coach uploaded a new protocol
  if (b.protocol_client_id && me.role === 'coach') {
    const { data: p } = await admin.from('profiles').select('coach_id').eq('id', b.protocol_client_id).single()
    if (p?.coach_id === me.id) await tellClient(b.protocol_client_id, { title: 'New protocol from Sammie', body: 'Your updated plan is ready', url: '/protocols' })
  }
  // Coach gave her a new training program
  if (b.program_id && me.role === 'coach') {
    const { data: pr } = await admin.from('programs').select('id, client_id, title, start_date').eq('id', b.program_id).single()
    const { data: p } = pr?.client_id ? await admin.from('profiles').select('coach_id').eq('id', pr.client_id).single() : { data: null }
    if (pr && p?.coach_id === me.id) await tellClient(pr.client_id, { title: 'New training program 💪', body: `${pr.title} is ready in Train`, url: '/train' })
  }
  return json({ ok: true })
}
