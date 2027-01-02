import { useEffect, useState } from 'react'
import { useLoad } from '../lib/data'
import { isoDay, nice } from '../lib/dates'
import { addPhoto, ANGLES, angleLabel, loadPhotos, removePhoto, type Angle, type ProgressPhoto } from '../lib/photos'
import { Empty, Loading, Modal } from './ui'

const LONG: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }
const SHORT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }

/** Compare two dates, then every photo by date. The coach can also add and remove photos. */
export default function ProgressPhotos({ clientId, coach }: { clientId: string; coach?: boolean }) {
  const { data, error, reload } = useLoad(() => loadPhotos(clientId), [clientId])
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState('')
  const [msg, setMsg] = useState('')
  const card = coach ? 'card' : 'card tight'

  async function remove(path: string) {
    setMsg('')
    try { await removePhoto(path); reload() } catch (e) { setMsg((e as Error).message) }
    setRemoving('')
  }
  if (error) return <div className={card}><h2>Progress photos</h2><p className="error" style={{ margin: '8px 0 0' }}>The photos couldn't load. {error}</p></div>
  if (!data) return <Loading />
  const days = [...new Set(data.map((p) => p.day))]
  return (
    <>
      {days.length > 1 && <Compare photos={data} card={card} />}
      <div className={`${card} stack`}>
        <div className="between">
          <div><h2>{coach ? 'Progress photos' : 'All photos'}</h2>{coach && <div className="small muted">She can see and compare these in her app too.</div>}</div>
          {coach && <button className="btn" onClick={() => setAdding(true)}>+ Add photos</button>}
        </div>
        {msg && <p className="error" style={{ margin: 0 }}>{msg}</p>}
        {!days.length && <Empty>{coach ? 'No photos yet. They show up here from check-ins and weigh-ins, or you can add them.' : 'Your photos show up here after your first weigh-in.'}</Empty>}
        {days.map((day) => {
          const shots = data.filter((p) => p.day === day)
          return (
            <section key={day} className="photo-day">
              <div style={{ marginBottom: 10 }}><b>{nice(day, LONG)}</b>{coach && <span className="small muted"> · {[...new Set(shots.map((p) => p.from))].join(', ')}</span>}</div>
              <div className={'photo-grid' + (coach ? ' wide' : '')}>
                {shots.map((p) => (
                  <div key={p.path}>
                    <a href={p.url} target="_blank" rel="noreferrer"><img className="photo" loading="lazy" src={p.url} alt={`${angleLabel(p.angle)}, ${nice(day, LONG)}`} /></a>
                    <div className="between small muted" style={{ marginTop: 4 }}>
                      <span>{p.angle === 'other' ? 'Photo' : angleLabel(p.angle)}</span>
                      {coach && p.added && (removing === p.path
                        ? <span><button className="linkbtn" onClick={() => remove(p.path)}>Delete</button> · <button className="linkbtn" onClick={() => setRemoving('')}>Keep</button></span>
                        : <button className="linkbtn" aria-label={`Remove ${p.angle} photo from ${nice(day, LONG)}`} onClick={() => setRemoving(p.path)}>Remove</button>)}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )
        })}
      </div>
      {adding && <AddPhotos clientId={clientId} onClose={() => setAdding(false)} onSaved={reload} />}
    </>
  )
}

function Compare({ photos, card }: { photos: ProgressPhoto[]; card: string }) {
  // A side is worth offering once it has two dates to compare.
  const daysOf = (a: string) => [...new Set(photos.filter((p) => p.angle === a).map((p) => p.day))]
  const sides = [...ANGLES, 'other' as const].filter((a) => daysOf(a).length > 1)
  const [side, setSide] = useState<Angle | 'other'>('front')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  if (!sides.length) return null
  const a = sides.includes(side) ? side : sides[0]
  const days = daysOf(a)
  const before = days.includes(from) ? from : days[days.length - 1]
  const after = days.includes(to) ? to : days[0]
  const pick = (label: string, day: string, set: (d: string) => void) => {
    const p = photos.find((x) => x.angle === a && x.day === day)!
    return (
      <div>
        <label className="field">{label}
          <select value={day} onChange={(e) => set(e.target.value)}>{days.map((d) => <option key={d} value={d}>{nice(d, SHORT)}</option>)}</select>
        </label>
        <a href={p.url} target="_blank" rel="noreferrer"><img className="photo" style={{ marginTop: 10 }} src={p.url} alt={`${label}: ${angleLabel(a)}, ${nice(day, LONG)}`} /></a>
      </div>
    )
  }
  return (
    <div className={`${card} stack`}>
      <div className="between">
        <h2>Compare photos</h2>
        <div className="chips" role="group" aria-label="Which side">{sides.map((s) => <button key={s} className={'chip' + (s === a ? ' on' : '')} aria-pressed={s === a} onClick={() => setSide(s)}>{angleLabel(s)}</button>)}</div>
      </div>
      <div className="photo-compare">{pick('Before', before, setFrom)}{pick('After', after, setTo)}</div>
    </div>
  )
}

function AddPhotos({ clientId, onClose, onSaved }: { clientId: string; onClose: () => void; onSaved: () => void }) {
  const [day, setDay] = useState(isoDay())
  const [files, setFiles] = useState<Partial<Record<Angle, File>>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function save() {
    setBusy(true); setErr('')
    const left = { ...files }
    try {
      for (const a of ANGLES) { const f = left[a]; if (f) { await addPhoto(clientId, day, a, f); delete left[a] } }
      onSaved(); onClose()
    } catch (e) { setFiles(left); setErr((e as Error).message); setBusy(false); onSaved() }
  }
  return (
    <Modal title="Add progress photos" onClose={onClose}>
      <label className="field">Date they were taken<input type="date" required max={isoDay()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
      <div className="photo-grid">{ANGLES.map((a) => <PhotoSlot key={a} angle={a} file={files[a]} onPick={(f) => setFiles((cur) => ({ ...cur, [a]: f }))} />)}</div>
      <div className="small muted">You don't need all three. She isn't notified.</div>
      {err && <p className="error" style={{ margin: 0 }}>{err}</p>}
      <button className="btn" disabled={busy || !day || !Object.values(files).some(Boolean)} onClick={save}>{busy ? 'Saving…' : 'Save photos'}</button>
    </Modal>
  )
}

/** One box for the front, side or back photo. Shows the photo once it's picked. */
export function PhotoSlot({ angle, file, onPick }: { angle: Angle; file?: File; onPick: (f: File | undefined) => void }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file) { setUrl(''); return }
    const u = URL.createObjectURL(file); setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return (
    <div>
      <label className="photo-slot">
        {url ? <img src={url} alt={`${angleLabel(angle)} photo chosen`} /> : <><b>+ {angleLabel(angle)}</b><span className="small muted">Choose photo</span></>}
        <input type="file" accept="image/*" className="hide" aria-label={`${angleLabel(angle)} photo`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f) }} />
      </label>
      {file && <button type="button" className="linkbtn small" onClick={() => onPick(undefined)}>Clear {angle}</button>}
    </div>
  )
}

/** The photo question in a form. Each photo is named after its side, so Progress knows what it shows. */
export function PhotoSlots({ photos, onPhotos }: { photos: File[]; onPhotos: (f: File[]) => void }) {
  const is = (a: Angle) => (f: File) => f.name.startsWith(a + '.')
  return (
    <div className="photo-grid">
      {ANGLES.map((a) => (
        <PhotoSlot key={a} angle={a} file={photos.find(is(a))} onPick={(f) => {
          const rest = photos.filter((x) => !is(a)(x))
          if (!f) return onPhotos(rest)
          const ext = (f.name.split('.').pop() ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
          onPhotos([...rest, new File([f], `${a}.${ext}`, { type: f.type })])
        }} />
      ))}
    </div>
  )
}
