import { useEffect, useMemo, useState } from 'react'
import type { Answer, Question } from '../lib/types'

export type FocusStatus = 'done' | 'partly' | 'not'
const FOCUS_LABEL: Record<FocusStatus, string> = { done: 'Done', partly: 'Partly', not: 'Not yet' }
const NONE = ['None of these', 'Nothing has changed']

type Page = { title: string; hint?: string; qs: Question[]; focus?: boolean }

/** Splits a form into pages at each 'section' question. Questions before the first section share a page. */
export function pagesOf(qs: Question[], firstTitle: string): Page[] {
  const pages: Page[] = []
  for (const q of qs) {
    if (q.type === 'section') { pages.push({ title: q.label, hint: q.hint, qs: [] }); continue }
    if (!pages.length) pages.push({ title: firstTitle, qs: [] })
    pages[pages.length - 1].qs.push(q)
  }
  return pages.filter((p) => p.qs.length)
}

export const isBlank = (v: Answer | undefined) => v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

/** False for a follow-up question whose trigger hasn't been answered that way. */
export function isShown(q: Question, answers: Record<string, Answer>) {
  if (!q.showIf) return true
  const v = answers[q.showIf.id]
  if (isBlank(v)) return false
  const not = q.showIf.not
  return Array.isArray(v) ? v.some((x) => !not.includes(x)) : !not.includes(String(v))
}

/** What's wrong with a typed number, or '' if it's fine. */
function numberProblem(q: Question, v: Answer | undefined) {
  if (q.type !== 'number' || isBlank(v)) return ''
  const n = Number(v)
  if (!Number.isFinite(n)) return `Please check the number for: ${q.label}`
  if (q.max !== undefined && (n < 0 || n > q.max)) return `Please enter a number from 0 to ${q.max} for: ${q.label}`
  return ''
}

/**
 * A check-in or weigh-in, one section per page, with a progress bar.
 * `focus` is the homework set at the last review: it becomes page 1, where she marks each one done, partly or not yet.
 */
export default function FormSteps(props: {
  kicker: string; firstTitle: string; questions: Question[]
  answers: Record<string, Answer>; onAnswer: (id: string, v: Answer) => void
  photos: File[]; onPhotos: (f: File[]) => void
  focus?: string[]; focusStatus?: Record<string, FocusStatus>; onFocus?: (i: number, s: FocusStatus) => void
  /** Small grey hints per question id, like last week's number */
  extraHints?: Record<string, string>
  before?: React.ReactNode
  submitLabel: string; busy: boolean; error: string; onSubmit: () => void
}) {
  const { answers, onAnswer } = props
  const pages = useMemo(() => {
    const p = pagesOf(props.questions, props.firstTitle)
    if (props.focus?.length) p.unshift({ title: 'Your focus', hint: 'What we set at your last review. How did you go?', qs: [], focus: true })
    return p
  }, [props.questions, props.firstTitle, props.focus])
  const [step, setStep] = useState(0)
  const [err, setErr] = useState('')
  useEffect(() => { setErr(''); window.scrollTo({ top: 0 }) }, [step])
  const page = pages[Math.min(step, pages.length - 1)]
  if (!page) return null
  const shown = page.qs.filter((q) => isShown(q, answers))
  const last = step >= pages.length - 1
  const [title, ...rest] = page.title.split(' ')
  const accent = rest.length ? rest.pop() : ''

  function next() {
    const missing = shown.find((q) => q.required && q.type !== 'photos' && isBlank(answers[q.id]))
    if (missing) { setErr(`Please answer: ${missing.label}`); return }
    const bad = shown.map((q) => numberProblem(q, answers[q.id])).find(Boolean)
    if (bad) { setErr(bad); return }
    if (last) props.onSubmit(); else setStep(step + 1)
  }

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between"><p className="kicker">{props.kicker}</p><span className="small muted">{step + 1} of {pages.length}</span></div>
      <div className="progress" aria-hidden="true"><span style={{ width: `${Math.round(((step + 1) / pages.length) * 100)}%` }} /></div>
      <h1 style={{ fontSize: 28 }}>{[title, ...rest].join(' ')} {accent && <em className="accent">{accent}</em>}</h1>
      {page.hint && <p className="small muted" style={{ margin: '-6px 0 0' }}>{page.hint}</p>}
      {step === 0 && props.before}

      {page.focus && props.focus!.map((f, i) => (
        <div key={i} className="card tight stack" style={{ gap: 10 }}>
          <b>{f}</b>
          <div className="choices">
            {(['done', 'partly', 'not'] as FocusStatus[]).map((s) => (
              <button type="button" key={s} className={'choice' + (props.focusStatus?.[i] === s ? ' on' : '')} aria-pressed={props.focusStatus?.[i] === s} onClick={() => props.onFocus?.(i, s)}>
                <span className="dot round">{props.focusStatus?.[i] === s ? '✓' : ''}</span>{FOCUS_LABEL[s]}
              </button>
            ))}
          </div>
        </div>
      ))}
      {page.focus && (
        <div className="card tight stack" style={{ gap: 8 }}>
          <label htmlFor="q-focus_note" style={{ fontWeight: 600 }}>Anything that got in the way? <span className="muted small" style={{ fontWeight: 400 }}>optional</span></label>
          <textarea id="q-focus_note" rows={3} value={String(answers.focus_note ?? '')} onChange={(e) => onAnswer('focus_note', e.target.value)} />
        </div>
      )}

      {shown.map((q) => <QuestionCard key={q.id} q={q} v={answers[q.id]} set={(v) => onAnswer(q.id, v)} photos={props.photos} onPhotos={props.onPhotos} extra={props.extraHints?.[q.id]} />)}

      {(err || props.error) && <div className="error">{err || props.error}</div>}
      <div className="row">
        {step > 0 && <button type="button" className="btn quiet" onClick={() => setStep(step - 1)}>Back</button>}
        <button type="button" className="btn" style={{ flex: 1 }} disabled={props.busy} onClick={next}>{last ? (props.busy ? 'Sending…' : props.submitLabel) : 'Next'}</button>
      </div>
      <p className="small muted" style={{ margin: 0, textAlign: 'center' }}>Your answers stay on this phone until you send, so you can finish later.</p>
    </div>
  )
}

function QuestionCard({ q, v, set, photos, onPhotos, extra }: { q: Question; v: Answer | undefined; set: (v: Answer) => void; photos: File[]; onPhotos: (f: File[]) => void; extra?: string }) {
  const id = `q-${q.id}`
  const hint = [q.hint, extra].filter(Boolean).join(' · ')
  return (
    <div className="card tight stack" style={{ gap: 10 }}>
      <label htmlFor={id} style={{ fontWeight: 600, lineHeight: 1.4 }}>{q.label}{q.required ? '' : <span className="muted small" style={{ fontWeight: 400 }}> optional</span>}</label>
      {hint && <div className="small muted" style={{ marginTop: -6 }}>{hint}</div>}
      {q.type === 'text' && <input id={id} value={String(v ?? '')} onChange={(e) => set(e.target.value)} />}
      {q.type === 'long' && <textarea id={id} rows={3} value={String(v ?? '')} onChange={(e) => set(e.target.value)} />}
      {q.type === 'number' && (
        <div className="row"><input id={id} inputMode="decimal" style={{ width: 140, fontSize: 20, fontWeight: 600 }} placeholder="Type here" value={String(v ?? '')} onChange={(e) => set(e.target.value.replace(',', '.'))} />{q.unit && <span className="muted">{q.unit}</span>}</div>
      )}
      {q.type === 'date' && <input id={id} type="date" value={String(v ?? '')} onChange={(e) => set(e.target.value)} />}
      {q.type === 'scale' && <div className="scale" id={id} role="group">{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <button type="button" key={n} className={v === n ? 'on' : ''} aria-pressed={v === n} onClick={() => set(n)}>{n}</button>)}</div>}
      {q.type === 'rating' && (
        <div id={id} role="group">
          <div className="scale">{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} style={{ width: 52, height: 52 }} className={v === n ? 'on' : ''} aria-pressed={v === n} onClick={() => set(n)}>{n}</button>)}</div>
          {(q.lo || q.hi) && <div className="between small muted" style={{ maxWidth: 292, marginTop: 6 }}><span>{q.lo}</span><span>{q.hi}</span></div>}
        </div>
      )}
      {q.type === 'yesno' && <div className="choices row" id={id}>{['Yes', 'No'].map((o) => { const on = v === (o === 'Yes'); return <button type="button" key={o} style={{ flex: 1 }} className={'choice' + (on ? ' on' : '')} aria-pressed={on} onClick={() => set(o === 'Yes')}><span className="dot round">{on ? '✓' : ''}</span>{o}</button> })}</div>}
      {(q.type === 'one' || q.type === 'multi') && (
        <div className="choices" id={id} role="group">
          {(q.options ?? []).map((o) => {
            const multi = q.type === 'multi'
            const sel = multi ? (Array.isArray(v) ? v : []) : v
            const on = multi ? (sel as string[]).includes(o) : sel === o
            const pick = () => {
              if (!multi) return set(o)
              const cur = sel as string[]
              if (NONE.includes(o)) return set(on ? [] : [o])
              set(on ? cur.filter((x) => x !== o) : [...cur.filter((x) => !NONE.includes(x)), o])
            }
            return <button type="button" key={o} className={'choice' + (on ? ' on' : '')} aria-pressed={on} onClick={pick}><span className={'dot' + (multi ? '' : ' round')}>{on ? '✓' : ''}</span>{o}</button>
          })}
        </div>
      )}
      {q.type === 'photos' && <>
        <input id={id} type="file" accept="image/*" multiple onChange={(e) => onPhotos([...photos, ...Array.from(e.target.files ?? [])])} />
        {photos.length > 0 && <div className="small">{photos.length} photo{photos.length > 1 ? 's' : ''} ready <button type="button" className="linkbtn" onClick={() => onPhotos([])}>Clear</button></div>}
      </>}
    </div>
  )
}
