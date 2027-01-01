import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { Profile } from '../lib/types'
import { Icon } from '../components/ui'

/** Pops up a phone showing exactly what this client sees in her app. Look only. */
export default function ClientAppView({ client, onClose }: { client: Profile; onClose: () => void }) {
  const title = `${client.full_name || client.email}'s app`
  const close = useRef<HTMLButtonElement>(null)
  const latest = useRef(onClose)
  latest.current = onClose
  const key = useRef((e: KeyboardEvent) => { if (e.key === 'Escape') latest.current() })
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const k = key.current
    close.current?.focus()
    window.addEventListener('keydown', k)
    return () => { window.removeEventListener('keydown', k); before?.focus?.() }
  }, [])
  return createPortal(
    <div className="appview" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="appview-in" role="dialog" aria-modal="true" aria-label={title}>
        <div className="appview-bar">
          <b>{title}</b><span>View only</span>
          <button ref={close} aria-label="Close" onClick={onClose}><Icon name="x" size={18} /></button>
        </div>
        <iframe className="appview-phone" title={title} src={`/view-as/${client.id}`} onLoad={(e) => e.currentTarget.contentWindow?.addEventListener('keydown', key.current)} />
      </div>
    </div>, document.body)
}
