import { useEffect, useRef, useState } from 'react'
import { callFn, supabase, upload, signedUrl } from '../lib/supabase'
import type { Message } from '../lib/types'
import { time } from '../lib/dates'
import { Icon } from './ui'

export default function Chat({ clientId, meId, placeholder = 'Write a message' }: { clientId: string; meId: string; placeholder?: string }) {
  const [msgs, setMsgs] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    supabase.from('messages').select('*').eq('client_id', clientId).order('created_at').limit(500)
      .then(({ data }) => { if (live) setMsgs((data as Message[]) ?? []) })
    const ch = supabase.channel(`msgs-${clientId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `client_id=eq.${clientId}` },
        (p) => setMsgs((m) => (m.some((x) => x.id === (p.new as Message).id) ? m : [...m, p.new as Message])))
      .subscribe()
    return () => { live = false; supabase.removeChannel(ch) }
  }, [clientId])

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
    const unread = msgs.filter((m) => m.sender_id !== meId && !m.read_at).map((m) => m.id)
    if (unread.length) supabase.from('messages').update({ read_at: new Date().toISOString() }).in('id', unread).then(() => {})
  }, [msgs, meId])

  async function send(attachment?: File) {
    const body = draft.trim()
    if (!body && !attachment) return
    setBusy(true); setErr('')
    try {
      const attachment_path = attachment ? await upload('attachments', clientId, attachment) : null
      const { data, error } = await supabase.from('messages').insert({ client_id: clientId, body, attachment_path }).select().single()
      if (error) throw new Error(error.message)
      setMsgs((m) => (m.some((x) => x.id === data.id) ? m : [...m, data as Message]))
      setDraft('')
      callFn('notify', { message_id: data.id }).catch(() => {})
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }

  return (
    <div className="stack">
      <div className="chat">
        {msgs.length === 0 && <div className="empty">No messages yet. Say hi 🤍</div>}
        {msgs.map((m) => (
          <div key={m.id} className={`bubble ${m.sender_id === meId ? 'me' : ''}`}>
            {m.body}
            {m.attachment_path && <Attachment path={m.attachment_path} />}
            <div className="time">{time(m.created_at)}{m.sender_id === meId && m.read_at ? ' · Seen' : ''}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {err && <div className="error">{err}</div>}
      <form className="row" onSubmit={(e) => { e.preventDefault(); send() }}>
        <button type="button" className="iconbtn" aria-label="Attach a photo or file" onClick={() => file.current?.click()}><Icon name="clip" /></button>
        <input ref={file} type="file" className="hide" accept="image/*,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) send(f); e.target.value = '' }} />
        <label className="hide" htmlFor={`m-${clientId}`}>Message</label>
        <textarea id={`m-${clientId}`} rows={1} style={{ minHeight: 46 }} placeholder={placeholder} value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 700) { e.preventDefault(); send() } }} />
        <button className="btn" disabled={busy} aria-label="Send"><Icon name="send" /></button>
      </form>
    </div>
  )
}

function Attachment({ path }: { path: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => { signedUrl('attachments', path).then(setUrl) }, [path])
  if (!url) return null
  const isImg = /\.(png|jpe?g|gif|webp|heic)$/i.test(path)
  return isImg
    ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Attachment" style={{ display: 'block', maxWidth: '100%', borderRadius: 14, marginTop: 6 }} /></a>
    : <div><a href={url} target="_blank" rel="noreferrer" style={{ color: 'inherit', fontWeight: 600 }}>Open attachment</a></div>
}
