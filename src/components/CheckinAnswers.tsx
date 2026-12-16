import type { Checkin } from '../lib/types'
import { useSigned } from './ui'

export default function CheckinAnswers({ c }: { c: Checkin }) {
  const qs = c.form_snapshot ?? []
  const short = qs.filter((q) => ['number', 'scale', 'yesno'].includes(q.type) && c.answers[q.id] !== undefined && c.answers[q.id] !== '')
  const long = qs.filter((q) => ['text', 'long'].includes(q.type) && c.answers[q.id])
  return (
    <div className="stack">
      {short.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
          {short.map((q) => (
            <div key={q.id} className="soft">
              <div className="small">{q.label}</div>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 24 }}>
                {q.type === 'yesno' ? (c.answers[q.id] ? 'Yes' : 'No') : String(c.answers[q.id])}{q.type === 'scale' ? '/10' : q.unit ? ` ${q.unit}` : ''}
              </div>
            </div>
          ))}
        </div>
      )}
      {long.map((q) => (
        <div key={q.id}><div style={{ fontWeight: 600 }}>{q.label}</div><p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{String(c.answers[q.id])}</p></div>
      ))}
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
