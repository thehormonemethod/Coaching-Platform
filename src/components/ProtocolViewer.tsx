import { useEffect, useState } from 'react'
import { signedUrl } from '../lib/supabase'
import type { Protocol } from '../lib/types'
import { nice } from '../lib/dates'
import { Icon } from './ui'

/** Shows a protocol file right inside the app (PDF or image). */
export default function ProtocolViewer({ p, onClose, extra }: { p: Protocol; onClose: () => void; extra?: React.ReactNode }) {
  const [url, setUrl] = useState('')
  useEffect(() => { if (p.file_path) signedUrl('protocols', p.file_path).then(setUrl) }, [p.file_path])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const isImg = /\.(png|jpe?g|gif|webp|heic)$/i.test(p.file_path ?? '')
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={p.title} style={{ width: 'min(900px, 100%)', height: 'min(92vh, 1100px)', padding: 0, gap: 0 }} onClick={(e) => e.stopPropagation()}>
        <div className="between" style={{ padding: '16px 20px', borderBottom: '1px solid var(--rose)' }}>
          <div style={{ minWidth: 0 }}>
            <h2>{p.title}</h2>
            <div className="small muted">Uploaded {nice(p.created_at, { day: 'numeric', month: 'short', year: 'numeric' })}{p.ends_on ? ` · ends ${nice(p.ends_on, { day: 'numeric', month: 'short' })}` : ''}</div>
          </div>
          <div className="row">
            {extra}
            {url && <a className="btn ghost sm" href={url} target="_blank" rel="noreferrer">Download</a>}
            <button className="iconbtn" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
          </div>
        </div>
        {p.notes && <div className="notice" style={{ margin: '12px 20px 0' }}>{p.notes}</div>}
        <div style={{ flex: 1, background: 'var(--cream)', padding: 12, minHeight: 0 }}>
          {!p.file_path ? <div className="empty">No file attached to this one.</div>
            : !url ? <div className="empty">Loading…</div>
            : isImg ? <img src={url} alt={p.title} style={{ maxWidth: '100%', display: 'block', margin: '0 auto', borderRadius: 12 }} />
            : <iframe title={p.title} src={url} style={{ width: '100%', height: '100%', border: 0, borderRadius: 12, background: '#fff' }} />}
        </div>
      </div>
    </div>
  )
}
