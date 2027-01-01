import VoicePlayer from './VoicePlayer'
import { useState } from 'react'
import { signedUrl, supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { forTags } from '../lib/viewAs'
import { useLoad } from '../lib/data'
import { CLIENT_TAGS } from '../lib/defaults'
import { youtubeId } from '../lib/workouts'
import { Empty, Icon, Loading, Modal } from './ui'

export interface Resource { id: string; coach_id: string; title: string; category: string; kind: 'video' | 'link' | 'pdf' | 'audio'; url: string | null; file_path: string | null; description: string | null; duration: string | null; audience_tag: string | null; position: number; created_at: string }
export const CATEGORIES = ['App tutorials', 'Hormones', 'Nutrition', 'Training', 'Mindset']
const CAT_COLOUR: Record<string, [string, string]> = {
  'App tutorials': ['var(--plum)', '#fff'], Hormones: ['var(--chocolate)', 'var(--cream)'], Nutrition: ['var(--petal)', 'var(--plum)'],
  Training: ['var(--beige)', 'var(--espresso)'], Mindset: ['var(--cream)', 'var(--chocolate)'],
}
const KIND_LABEL = { video: 'Video', link: 'Link', pdf: 'PDF guide', audio: 'Audio' }

export async function loadResources() {
  const { data } = await supabase.from('resources').select('*').order('position').order('created_at', { ascending: false })
  return (data ?? []) as Resource[]
}

/** Thumbnail card for a resource. */
export function ResourceCard({ r, onOpen, wide }: { r: Resource; onOpen: () => void; wide?: boolean }) {
  const yt = youtubeId(r.url ?? '')
  const [bg, ink] = CAT_COLOUR[r.category] ?? CAT_COLOUR['App tutorials']
  return (
    <button onClick={onOpen} className="card" style={{ padding: 0, overflow: 'hidden', textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit', display: 'flex', flexDirection: 'column', ...(wide ? { flex: '0 0 72%', scrollSnapAlign: 'start' } : {}) }}>
      <span style={{ position: 'relative', display: 'block', aspectRatio: '16 / 9', background: yt ? `center / cover url(https://i.ytimg.com/vi/${yt}/hqdefault.jpg)` : bg, color: ink }}>
        <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: yt ? '#fff' : ink }}><Icon name={r.kind === 'pdf' ? 'doc' : r.kind === 'link' ? 'expand' : 'play'} size={34} /></span>
        {r.duration && <span style={{ position: 'absolute', right: 8, bottom: 8, background: 'rgba(26,34,50,.75)', color: '#fff', fontSize: 12, fontWeight: 600, borderRadius: 6, padding: '1px 6px' }}>{r.duration}</span>}
      </span>
      <span style={{ padding: '10px 12px 12px', display: 'block' }}>
        <span style={{ display: 'block', fontSize: 11, fontWeight: 700, letterSpacing: '.18em', textTransform: 'uppercase', color: 'var(--berry)' }}>{r.category}</span>
        <span style={{ display: 'block', fontWeight: 600, marginTop: 2 }}>{r.title}</span>
        <span className="small muted">{KIND_LABEL[r.kind]}{r.audience_tag ? ` · ${r.audience_tag}` : ''}</span>
      </span>
    </button>
  )
}

/** Watch, listen or read a resource. */
export function ResourceViewer({ r, onClose, onEdit }: { r: Resource; onClose: () => void; onEdit?: () => void }) {
  const yt = youtubeId(r.url ?? '')
  const { data: fileUrl } = useLoad(async () => (r.file_path ? signedUrl('library', r.file_path) : ''), [r.file_path])
  const src = r.file_path ? fileUrl : r.url
  return (
    <Modal title={r.title} onClose={onClose}>
      {yt ? <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 14, overflow: 'hidden' }}><iframe src={`https://www.youtube-nocookie.com/embed/${yt}`} title={r.title} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} /></div>
        : r.kind === 'video' && src ? <video src={src} controls playsInline style={{ width: '100%', borderRadius: 14, background: 'var(--espresso)' }} />
        : r.kind === 'audio' && src ? <VoicePlayer src={src} style={{ width: '100%' }} />
        : src ? <a className="btn" href={src} target="_blank" rel="noreferrer"><Icon name={r.kind === 'pdf' ? 'doc' : 'expand'} />{r.kind === 'pdf' ? 'Open the guide' : 'Open link'}</a>
        : r.file_path ? <Loading /> : null}
      {r.description && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{r.description}</p>}
      {onEdit && <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={onEdit}>Edit</button>}
    </Modal>
  )
}

/** Coach: add or edit a resource. */
export function ResourceEditor({ r, onClose }: { r: Partial<Resource>; onClose: () => void }) {
  const { profile } = useAuth()
  const [f, setF] = useState({ title: r.title ?? '', category: r.category ?? 'App tutorials', kind: r.kind ?? 'video', url: r.url ?? '', file_path: r.file_path ?? '', description: r.description ?? '', duration: r.duration ?? '', audience_tag: r.audience_tag ?? '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function upload(file: File) {
    setBusy(true); setErr('')
    const path = `${profile!.id}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
    const { error } = await supabase.storage.from('library').upload(path, file, { contentType: file.type })
    if (error) setErr(error.message.includes('size') ? 'That file is too big for your storage plan. Try a YouTube, Loom or Vimeo link instead.' : error.message)
    else setF((x) => ({ ...x, file_path: path, title: x.title || file.name.replace(/\.[^.]+$/, '') }))
    setBusy(false)
  }
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const row = { ...f, url: f.url || null, file_path: f.file_path || null, description: f.description || null, duration: f.duration || null, audience_tag: f.audience_tag || null }
    const res = r.id ? await supabase.from('resources').update(row).eq('id', r.id) : await supabase.from('resources').insert(row)
    if (res.error) setErr(res.error.message); else onClose()
  }
  async function del() { if (r.id && confirm('Delete this resource?')) { await supabase.from('resources').delete().eq('id', r.id); onClose() } }
  const accept = { video: 'video/*', audio: 'audio/*', pdf: 'application/pdf', link: '' }[f.kind]
  return (
    <Modal title={r.id ? 'Edit resource' : 'Add a resource'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="chips">{(['video', 'link', 'pdf', 'audio'] as const).map((k) => <button type="button" key={k} className={`chip ${f.kind === k ? 'on' : ''}`} onClick={() => setF({ ...f, kind: k })}>{{ video: 'Video', link: 'YouTube, Loom or Vimeo link', pdf: 'PDF guide', audio: 'Audio' }[k]}</button>)}</div>
        {f.kind === 'link' || (f.kind === 'video' && !f.file_path) ? (
          <label className="field">{f.kind === 'video' ? 'YouTube, Loom or Vimeo link' : 'Link'}<input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></label>
        ) : null}
        {accept && (
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <label className="btn ghost sm" style={{ cursor: 'pointer' }}><Icon name="clip" size={16} />{busy ? 'Uploading…' : f.file_path ? 'Replace file' : f.kind === 'video' ? 'Or upload a video file' : 'Upload a file'}<input type="file" accept={accept} className="hide" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
            {f.file_path && <span className="small muted">File attached</span>}
          </div>
        )}
        <label className="field">Title<input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <div className="field" style={{ fontWeight: 600, fontSize: 15 }}>Category<div className="chips" style={{ marginTop: 6 }}>{CATEGORIES.map((c) => <button type="button" key={c} className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => setF({ ...f, category: c })}>{c}</button>)}</div></div>
        <div className="field" style={{ fontWeight: 600, fontSize: 15 }}>Who sees it<div className="chips" style={{ marginTop: 6 }}>{['', ...CLIENT_TAGS].map((t) => <button type="button" key={t} className={`chip ${f.audience_tag === t ? 'on' : ''}`} onClick={() => setF({ ...f, audience_tag: t })}>{t || 'Everyone'}</button>)}</div></div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: '0 1 140px' }}>Length (optional)<input value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} placeholder="e.g. 3:10" /></label>
        </div>
        <label className="field">Description (optional)<textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        {err && <div className="error">{err}</div>}
        <div className="row"><button className="btn" style={{ flex: 1 }} disabled={busy}>Save</button>{r.id && <button type="button" className="iconbtn" aria-label="Delete resource" onClick={del}><Icon name="trash" /></button>}</div>
      </form>
    </Modal>
  )
}

/** Client: the Learn section, in swipe-along rows by category. */
export function LearnRows() {
  const { profile } = useAuth()
  const { data } = useLoad(async () => forTags(await loadResources(), profile?.tags ?? []))
  const [open, setOpen] = useState<Resource | null>(null)
  if (!data) return <Loading />
  if (!data.length) return <div className="card tight"><Empty>Sammie's videos and guides will show up here.</Empty></div>
  return (
    <>
      {CATEGORIES.concat([...new Set(data.map((r) => r.category))].filter((c) => !CATEGORIES.includes(c))).map((cat) => {
        const items = data.filter((r) => r.category === cat)
        if (!items.length) return null
        return (
          <div key={cat}>
            <h2 style={{ marginBottom: 10 }}>{cat}</h2>
            <div style={{ display: 'flex', gap: 12, overflowX: 'auto', scrollSnapType: 'x mandatory', paddingBottom: 4, scrollbarWidth: 'none' }}>
              {items.map((r) => <ResourceCard key={r.id} r={r} wide onOpen={() => setOpen(r)} />)}
            </div>
          </div>
        )
      })}
      {open && <ResourceViewer r={open} onClose={() => setOpen(null)} />}
    </>
  )
}
