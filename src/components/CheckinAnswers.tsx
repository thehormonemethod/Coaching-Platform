import type { Answer, Checkin, Question } from '../lib/types'
import { isBlank, pagesOf } from './FormSteps'
import { nice } from '../lib/dates'
import { useSigned } from './ui'

const SHORT = ['number', 'scale', 'rating', 'yesno', 'date', 'one']

function show(q: Question, v: Answer) {
  if (q.type === 'yesno') return v ? 'Yes' : 'No'
  if (q.type === 'date') return nice(String(v) + 'T12:00:00', { day: 'numeric', month: 'short' })
  return String(v) + (q.type === 'scale' ? '/10' : q.type === 'rating' ? '/5' : q.unit ? ` ${q.unit}` : '')
}

/** A sent check-in, section by section. Only answered questions show. */
export default function CheckinAnswers({ c }: { c: Checkin }) {
  const pages = pagesOf(c.form_snapshot ?? [], '').map((p) => ({ ...p, qs: p.qs.filter((q) => q.type !== 'photos' && !isBlank(c.answers[q.id])) })).filter((p) => p.qs.length)
  return (
    <div className="stack">
      {!isBlank(c.answers.focus_note) && <div><div style={{ fontWeight: 600 }}>What got in the way of her focus</div><p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{String(c.answers.focus_note)}</p></div>}
      {pages.map((p, i) => {
        const short = p.qs.filter((q) => SHORT.includes(q.type))
        const rest = p.qs.filter((q) => !SHORT.includes(q.type))
        return (
          <div key={i} className="stack" style={{ gap: 10 }}>
            {p.title && <p className="kicker">{p.title}</p>}
            {short.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                {short.map((q) => (
                  <div key={q.id} className="soft">
                    <div className="small">{q.label}</div>
                    <div style={{ fontFamily: q.type === 'one' ? 'var(--sans)' : 'var(--serif)', fontSize: q.type === 'one' ? 15 : 24, fontWeight: q.type === 'one' ? 600 : 400, marginTop: 2 }}>{show(q, c.answers[q.id])}</div>
                  </div>
                ))}
              </div>
            )}
            {rest.map((q) => (
              <div key={q.id}>
                <div style={{ fontWeight: 600 }}>{q.label}</div>
                {q.type === 'multi'
                  ? <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 6 }}>{(c.answers[q.id] as string[]).map((o) => <span key={o} className="pill">{o}</span>)}</div>
                  : <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{String(c.answers[q.id])}</p>}
              </div>
            ))}
          </div>
        )
      })}
      {c.photo_paths.length > 0 && (
        <div className="row" style={{ flexWrap: 'wrap' }}>{c.photo_paths.map((p) => <Photo key={p} path={p} />)}</div>
      )}
    </div>
  )
}

function Photo({ path }: { path: string }) {
  const url = useSigned('photos', path)
  return url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Progress photo" style={{ width: 140, height: 180, objectFit: 'cover', borderRadius: 16 }} /></a> : null
}
