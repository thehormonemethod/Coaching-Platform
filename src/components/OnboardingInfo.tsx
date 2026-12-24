import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { nice } from '../lib/dates'
import type { Answer, Checkin, CheckinForm, Profile } from '../lib/types'
import CheckinAnswers from './CheckinAnswers'
import { isBlank } from './FormSteps'
import { Loading, Modal } from './ui'

/** The answers from her onboarding forms that matter most day to day, by question id. */
const KEY: [string, string][] = [
  ['concerns', 'Main health concerns'],
  ['treated', 'Being treated for'],
  ['meds', 'Medications'],
  ['supps', 'Supplements'],
  ['cycle_dx', 'Diagnosed or experiences'],
  ['pregnant', 'Pregnant'],
  ['breastfeeding', 'Breastfeeding'],
  ['intolerances', 'Food intolerances or allergies'],
  ['way_of_eating', 'Way of eating'],
  ['injuries', 'Injuries or limitations'],
  ['train_days', 'Can train'],
  ['train_where', 'Trains at'],
  ['goal1', 'Goal 1'],
  ['goal2', 'Goal 2'],
  ['goal3', 'Goal 3'],
]

function text(v: Answer) {
  if (Array.isArray(v)) return v.join(', ')
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  return String(v)
}

export async function loadOnboarding(c: Profile) {
  const [subs, forms] = await Promise.all([
    supabase.from('checkins').select('*').eq('client_id', c.id).eq('kind', 'intake').order('submitted_at', { ascending: false }),
    supabase.from('checkin_forms').select('id, title').eq('kind', 'intake'),
  ])
  const done = (subs.data ?? []) as Checkin[]
  const titles = new Map(((forms.data ?? []) as Pick<CheckinForm, 'id' | 'title'>[]).map((f) => [f.id, f.title]))
  const ids = [...new Set([...(c.intake_form_ids ?? []), ...done.map((d) => d.form_id).filter(Boolean) as string[]])]
  const rows = ids.map((id) => ({ id, title: titles.get(id) ?? 'Onboarding form', sub: done.find((d) => d.form_id === id) ?? null }))
  // Answers from every form, newest first wins
  const answers: Record<string, Answer> = {}
  for (const d of [...done].reverse()) for (const [k, v] of Object.entries(d.answers)) if (!isBlank(v)) answers[k] = v
  const key = KEY.filter(([k]) => !isBlank(answers[k]) && !(k === 'pregnant' || k === 'breastfeeding' ? answers[k] === 'No' || answers[k] === false : false))
    .map(([k, label]) => ({ k, label, value: text(answers[k]) }))
  return { rows, key }
}

/** Key facts from her onboarding forms, then each form with done or not yet. */
export default function OnboardingInfo({ c }: { c: Profile }) {
  const { data } = useLoad(() => loadOnboarding(c), [c.id, (c.intake_form_ids ?? []).join()])
  const [open, setOpen] = useState<Checkin | null>(null)
  if (!data) return <Loading />
  const first = c.full_name.split(' ')[0]
  return (
    <div className="stack" style={{ gap: 14 }}>
      {data.rows.length === 0
        ? <p className="small muted" style={{ margin: 0 }}>No onboarding forms set for {first}. Add them in her Settings.</p>
        : <div className="list">
            {data.rows.map((r) => (
              <div key={r.id} className="row" style={{ padding: '10px 0', gap: 10 }}>
                <span style={{ width: 22, height: 22, borderRadius: 99, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700,
                  background: r.sub ? 'var(--berry)' : 'transparent', color: '#fff', border: r.sub ? 0 : '1.5px solid var(--line)' }}>{r.sub ? '✓' : ''}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ display: 'block' }}>{r.title}</b>
                  <span className="small muted">{r.sub ? `Done ${nice(r.sub.submitted_at, { day: 'numeric', month: 'short' })}` : 'Not done yet'}</span>
                </span>
                {r.sub && <button className="btn ghost sm" onClick={() => setOpen(r.sub)}>View</button>}
              </div>
            ))}
          </div>}
      {data.key.length > 0 && (
        <div className="stack" style={{ gap: 10 }}>
          <p className="kicker">Key info</p>
          {data.key.map((x) => (
            <div key={x.k} className="small"><b>{x.label}</b><div style={{ whiteSpace: 'pre-wrap', marginTop: 2 }}>{x.value}</div></div>
          ))}
        </div>
      )}
      {open && <Modal title={data.rows.find((r) => r.sub?.id === open.id)?.title ?? 'Onboarding form'} onClose={() => setOpen(null)}><CheckinAnswers c={open} /></Modal>}
    </div>
  )
}
