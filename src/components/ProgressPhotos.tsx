import { useEffect, useState } from 'react'
import { useLoad } from '../lib/data'
import { isoDay, nice } from '../lib/dates'
import { addPhoto, ANGLES, angleLabel, loadPhotos, removePhoto, type Angle, type ProgressPhoto } from '../lib/photos'
import { Empty, Loading, Modal } from './ui'

const LONG: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }
const SHORT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }

/** Compare, then every photo by date. The coach can also add and remove photos.
 * The coach's compare opens on her first and latest dates. A client's stays shut and empty until she picks both photos herself. */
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
      {days.length > 1 && (coach ? <Compare photos={data} card={card} /> : <ChooseCompare photos={data} card={card} />)}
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

/** The client's compare: nothing is chosen for her, so she only ever sees the two photos she picked. */
function ChooseCompare({ photos, card }: { photos: ProgressPhoto[]; card: string }) {
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<[string, string]>(['', ''])
  const [picking, setPicking] = useState<0 | 1 | null>(null)
  const shots = chosen.map((path) => photos.find((p) => p.path === path))
  const name = (p: ProgressPhoto) => `${nice(p.day, SHORT)}${p.angle === 'other' ? '' : `, ${p.angle}`}`
  const slot = (i: 0 | 1) => {
    const p = shots[i]
    const which = i ? 'second' : 'first'
    return (
      <div>
        {p
          ? <a href={p.url} target="_blank" rel="noreferrer"><img className="photo" src={p.url} alt={`${i ? 'Second' : 'First'} photo: ${name(p)}`} /></a>
          : <button type="button" className="photo-slot" onClick={() => setPicking(i)}><b>+ {i ? 'Second' : 'First'} photo</b><span className="small muted">Tap to choose</span></button>}
        {p && <div className="small" style={{ marginTop: 6 }}><b>{name(p)}</b><br /><button type="button" className="linkbtn" style={{ minHeight: 44 }} aria-label={`Change ${which} photo`} onClick={() => setPicking(i)}>Change</button></div>}
      </div>
    )
  }
  return (
    <div className={`${card} stack`}>
      <div className="between">
        <h2>Compare photos</h2>
        {open && <button type="button" className="linkbtn" style={{ minHeight: 44 }} onClick={() => { setOpen(false); setChosen(['', '']) }}>Close</button>}
      </div>
      {open
        ? <div className="photo-compare">{slot(0)}{slot(1)}</div>
        : <>
            <p className="small muted" style={{ margin: 0 }}>Choose any two photos to see them side by side.</p>
            <button type="button" className="btn" onClick={() => setOpen(true)}>Compare photos</button>
          </>}
      {picking !== null && (
        <PickPhoto title={picking ? 'Choose the second photo' : 'Choose the first photo'} photos={photos.filter((p) => p.path !== chosen[1 - picking])} start={(shots[picking] ?? shots[1 - picking])?.angle}
          onClose={() => setPicking(null)} onPick={(path) => { setChosen((c) => (picking ? [c[0], path] : [path, c[1]])); setPicking(null) }} />
      )}
    </div>
  )
}

/** Every photo of one side, by date. Opens on the side already chosen, so the two are easy to match. */
function PickPhoto({ title, photos, start, onPick, onClose }: { title: string; photos: ProgressPhoto[]; start?: Angle | 'other'; onPick: (path: string) => void; onClose: () => void }) {
  const sides = [...ANGLES, 'other' as const].filter((a) => photos.some((p) => p.angle === a))
  const [side, setSide] = useState(start && sides.includes(start) ? start : sides[0])
  return (
    <Modal title={title} onClose={onClose}>
      {sides.length > 1 && <div className="chips" role="group" aria-label="Which side">{sides.map((s) => <button key={s} type="button" className={'chip' + (s === side ? ' on' : '')} aria-pressed={s === side} onClick={() => setSide(s)}>{angleLabel(s)}</button>)}</div>}
      <div className="photo-grid">
        {photos.filter((p) => p.angle === side).map((p) => (
          <button key={p.path} type="button" className="photo-pick small" onClick={() => onPick(p.path)}>
            <img className="photo" loading="lazy" src={p.url} alt={`${angleLabel(p.angle)} photo`} />{nice(p.day, SHORT)}
          </button>
        ))}
      </div>
    </Modal>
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
