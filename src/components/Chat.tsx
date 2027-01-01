import VoicePlayer from './VoicePlayer'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { callFn, supabase, upload, signedUrl } from '../lib/supabase'
import { useLocation } from 'react-router-dom'
import { START_KEY, clearUnread, markUnread, unreadChanged, unreadMarks } from '../lib/unread'
import type { Message } from '../lib/types'
import { time } from '../lib/dates'
import { VoiceRecorder } from '../lib/recorder'
import { Icon } from './ui'
import { viewAs } from '../lib/viewAs'
import { CallInviteCard, useCallInvites } from './CallInviteCard'

const EMOJI = ['🤎', '😂', '🙌', '🔥', '😍']

const PAGE = 200 // newest messages loaded first; older ones load when asked for
const merge = (a: Message[], b: Message[]) => [...new Map([...a, ...b].map((m) => [m.id, m])).values()].sort((x, y) => x.created_at.localeCompare(y.created_at))

/** Something that happened, shown in the conversation by date: a check-in, weigh-in or finished workout. */
export interface ChatEvent { id: string; at: string; node: ReactNode }

export default function Chat({ clientId, meId, placeholder = 'Write a message', compact = false, events = [] }: { clientId: string; meId: string; placeholder?: string; compact?: boolean; events?: ChatEvent[] }) {
  const [msgs, setMsgs] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [picker, setPicker] = useState<string | null>(null)
  const [recording, setRecording] = useState(false)
  const [secs, setSecs] = useState(0)
  const [more, setMore] = useState(false) // there are older messages not loaded yet
  const [loadingMore, setLoadingMore] = useState(false)
  const [oldQuotes, setOldQuotes] = useState<Record<string, Message>>({}) // quoted messages older than the ones loaded
  const scroller = useRef<HTMLDivElement>(null)
  const hold = useRef<{ id: string; top: number } | null>(null)
  const jumpTo = useRef<string | null>(null)
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const [marked, setMarked] = useState<string | null>(null)
  const isCoach = meId !== clientId
  const reopened = useLocation().key === START_KEY // the app restarted on this chat, she didn't choose to open it
  const box = useRef<HTMLTextAreaElement>(null)
  const rec = useRef<VoiceRecorder | null>(null)
  const invites = useCallInvites(clientId, msgs.length)
  const end = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    supabase.from('messages').select('*').eq('client_id', clientId).order('created_at', { ascending: false }).limit(PAGE)
      .then(({ data }) => { if (!live) return; const got = (data as Message[]) ?? []; setMsgs((all) => merge(got, all)); setMore(got.length === PAGE) })
    const ch = supabase.channel(`msgs-${clientId}-${Math.random()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `client_id=eq.${clientId}` }, (p) => setMsgs((all) => merge(all, [p.new as Message])))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `client_id=eq.${clientId}` }, (p) => { const m = p.new as Message; setMsgs((all) => all.map((x) => (x.id === m.id ? m : x))) })
      .subscribe()
    return () => { live = false; supabase.removeChannel(ch) }
  }, [clientId])

  useEffect(() => {
    if (!viewAs && msgs.some((m) => m.sender_id !== meId && !m.read_at)) supabase.from('messages').update({ read_at: new Date().toISOString() }).eq('client_id', clientId).neq('sender_id', meId).is('read_at', null).then(() => { if (isCoach) unreadChanged() })
  }, [msgs.length, meId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Go to the newest message when one arrives, but not when older ones load above.
  const newest = msgs[msgs.length - 1]?.id
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [newest, events.length])

  /** Loads older messages: the next page, or everything back to one she tapped on. */
  async function loadOlder(backTo?: Message) {
    const first = msgs[0]
    if (!first || loadingMore) return
    setLoadingMore(true); setErr('')
    let q = supabase.from('messages').select('*').eq('client_id', clientId).lte('created_at', first.created_at).order('created_at', { ascending: false })
    q = backTo ? q.gte('created_at', backTo.created_at).limit(1000) : q.limit(PAGE + 1)
    const { data, error } = await q
    setLoadingMore(false)
    if (error) { setErr("Earlier messages didn't load. Please try again."); return }
    if (backTo) jumpTo.current = backTo.id
    else hold.current = { id: first.id, top: document.getElementById(`msg-${first.id}`)?.getBoundingClientRect().top ?? 0 }
    if (!backTo) setMore((data ?? []).length > PAGE)
    setMsgs((all) => merge((data as Message[]) ?? [], all))
  }
  // Keep her place when older messages appear above, or go to the one she tapped.
  useLayoutEffect(() => {
    if (jumpTo.current) { document.getElementById(`msg-${jumpTo.current}`)?.scrollIntoView({ block: 'center' }); jumpTo.current = null }
    const h = hold.current; if (!h) return
    hold.current = null
    const moved = (document.getElementById(`msg-${h.id}`)?.getBoundingClientRect().top ?? h.top) - h.top
    if (compact) scroller.current?.scrollBy(0, moved); else window.scrollBy(0, moved)
  }, [msgs]) // eslint-disable-line react-hooks/exhaustive-deps

  // A reply can quote a message older than the ones loaded, so fetch those to show in the quote.
  const missing = msgs.filter((m) => m.reply_to && !oldQuotes[m.reply_to] && !msgs.some((x) => x.id === m.reply_to)).map((m) => m.reply_to as string).join(',')
  useEffect(() => {
    if (!missing) return
    supabase.from('messages').select('*').in('id', [...new Set(missing.split(','))]).then(({ data }) => setOldQuotes((q) => ({ ...q, ...Object.fromEntries(((data ?? []) as Message[]).map((m) => [m.id, m])) })))
  }, [missing])
  function goTo(m: Message) {
    const el = document.getElementById(`msg-${m.id}`)
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); else loadOlder(m)
  }

  // Opening a chat clears her "mark as unread", but the app reloading on that chat doesn't.
  useEffect(() => {
    if (!isCoach) return
    if (!reopened) clearUnread(clientId).catch(() => {})
    const load = () => unreadMarks().then((m) => setMarked(m[clientId] ?? null))
    if (reopened) load()
    window.addEventListener('unread-changed', load)
    return () => window.removeEventListener('unread-changed', load)
  }, [clientId, isCoach]) // eslint-disable-line react-hooks/exhaustive-deps

  function toggleUnread(m: Message) {
    setErr('')
    const was = marked, on = marked !== m.id
    setMarked(on ? m.id : null)
    ;(on ? markUnread(clientId, m.id) : clearUnread(clientId)).catch(() => { setMarked(was); setErr("That didn't save. Please try again.") })
  }

  const nameOf = (m: Message) => (m.sender_id === meId ? 'You' : isCoach ? placeholder.startsWith('Message ') ? placeholder.slice(8) : 'Client' : 'Sammie')
  const preview = (m: Message) => m.body || (m.kind === 'voice' ? 'Voice note' : 'Attachment')
  function startReply(m: Message) { setReplyTo(m); setPicker(null); box.current?.focus() }

  useEffect(() => {
    if (!recording) return
    const t = setInterval(() => setSecs(Math.round((Date.now() - (rec.current?.startedAt ?? Date.now())) / 1000)), 500)
    return () => clearInterval(t)
  }, [recording])

  async function post(fields: { body?: string; attachment?: File; kind?: Message['kind'] }) {
    setBusy(true); setErr('')
    try {
      const attachment_path = fields.attachment ? await upload('attachments', clientId, fields.attachment) : null
      const { data, error } = await supabase.from('messages').insert({ client_id: clientId, body: fields.body ?? '', attachment_path, kind: fields.kind ?? 'text', ...(replyTo ? { reply_to: replyTo.id } : {}) }).select().single()
      if (error) throw new Error(error.message)
      setMsgs((m) => merge(m, [data as Message]))
      setReplyTo(null)
      callFn('notify', { message_id: data.id }).catch(() => {})
      return true
    } catch (e) { setErr((e as Error).message); return false } finally { setBusy(false) }
  }

  async function send() {
    const body = draft.trim(); if (!body) return
    if (await post({ body })) setDraft('')
  }

  async function startRec() {
    try { rec.current = new VoiceRecorder(); await rec.current.start(); setSecs(0); setRecording(true) }
    catch { setErr('Microphone access is off. Allow it in your browser or phone settings to send voice notes.') }
  }
  async function stopRec() {
    setRecording(false)
    const f = await rec.current?.stop(); rec.current = null
    if (f && f.size > 0) await post({ attachment: f, kind: 'voice' })
  }
  function cancelRec() { rec.current?.cancel(); rec.current = null; setRecording(false) }

  async function react(m: Message, e: string) {
    setPicker(null)
    const reactions = { ...m.reactions }
    if (reactions[meId] === e) delete reactions[meId]; else reactions[meId] = e
    setMsgs((all) => all.map((x) => (x.id === m.id ? { ...x, reactions } : x)))
    await supabase.from('messages').update({ reactions }).eq('id', m.id)
  }

  return (
    <div className="stack" style={compact ? { height: '100%', flex: 1, minHeight: 0, gap: 0 } : undefined}>
      <div ref={scroller} className="chat" style={compact ? { flex: 1, minHeight: 0, overflowY: 'auto', padding: 16 } : undefined}>
        {msgs.length === 0 && events.length === 0 && <div className="empty">No messages yet. Say hi 🤍</div>}
        {more && <button type="button" className="btn ghost sm" style={{ alignSelf: 'center', overflowAnchor: 'none' }} disabled={loadingMore} onClick={() => loadOlder()}>{loadingMore ? 'Loading…' : 'Show earlier messages'}</button>}
        {[...msgs.map((m) => ({ at: m.created_at, m })), ...events.filter((e) => !more || !msgs[0] || e.at >= msgs[0].created_at).map((e) => ({ at: e.at, e }))].sort((a, b) => a.at.localeCompare(b.at)).map((it) => {
          if ('e' in it) return <div key={'e' + it.e.id} className="chat-event">{it.e.node}</div>
          const m = it.m
          const mine = m.sender_id === meId
          const quoted = m.reply_to ? msgs.find((x) => x.id === m.reply_to) ?? oldQuotes[m.reply_to] : undefined
          const rx = Object.values(m.reactions ?? {})
          return (
            <div key={m.id} id={`msg-${m.id}`} style={{ display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexDirection: mine ? 'row-reverse' : 'row', maxWidth: '100%' }}>
                <div className={`bubble ${mine ? 'me' : ''}`}>
                  {quoted && <button type="button" className="quote" aria-label={`Go to the message this replies to: ${preview(quoted)}`} onClick={() => goTo(quoted)}><b>{nameOf(quoted)}</b><span>{preview(quoted)}</span></button>}
                  {m.body}
                  {invites[m.id] && <CallInviteCard state={invites[m.id]} mine={mine} />}
                  {m.attachment_path && <Attachment path={m.attachment_path} kind={m.kind} />}
                </div>
                <button className="iconbtn" style={{ width: 32, height: 32, color: 'var(--muted)' }} aria-label="React to this message" onClick={() => setPicker(picker === m.id ? null : m.id)}><Icon name="smile" size={18} /></button>
                {!isCoach && <button className="iconbtn" style={{ width: 32, height: 32, color: 'var(--muted)', flex: 'none', marginLeft: -4, marginRight: -4 }} aria-label="Reply to this message" onClick={() => startReply(m)}><Icon name="reply" size={18} /></button>}
              </div>
              {picker === m.id && (
                <div className="row" style={{ gap: 2, background: 'var(--paper)', border: '1px solid var(--rose)', borderRadius: 99, padding: '2px 6px' }}>
                  {EMOJI.map((e) => <button key={e} className="iconbtn" style={{ width: 36, height: 36, fontSize: 20 }} onClick={() => react(m, e)} aria-label={`React ${e}`}>{e}</button>)}
                </div>
              )}
              <div className="row small muted" style={{ gap: 6 }}>
                {rx.length > 0 && <span style={{ background: 'var(--paper)', border: '1px solid var(--rose)', borderRadius: 99, padding: '0 8px', fontSize: 14 }}>{rx.join(' ')}</span>}
                <span style={{ fontSize: 12 }}>{time(m.created_at)}{mine && m.read_at ? ' · Seen' : ''}</span>
                {isCoach && <button className="msg-act" onClick={() => startReply(m)}><Icon name="reply" size={15} /> Reply</button>}
                {isCoach && !mine && <button className={'msg-act' + (marked === m.id ? ' on' : '')} aria-pressed={marked === m.id} onClick={() => toggleUnread(m)}><Icon name="unread" size={15} /> {marked === m.id ? 'Marked as unread' : 'Mark as unread'}</button>}
              </div>
            </div>
          )
        })}
        <div ref={end} />
      </div>
      {err && <div className="error" style={compact ? { padding: '0 16px' } : undefined}>{err}</div>}
      <div style={compact ? { padding: 12, borderTop: '1px solid var(--rose)' } : undefined}>
        {replyTo && (
          <div className="replying">
            <span style={{ flex: 1, minWidth: 0 }}><b>Replying to {replyTo.sender_id === meId ? 'yourself' : nameOf(replyTo)}</b><span>{preview(replyTo)}</span></span>
            <button type="button" className="iconbtn" aria-label="Cancel reply" onClick={() => setReplyTo(null)}><Icon name="x" size={18} /></button>
          </div>
        )}
        {recording ? (
          <div className="row" style={{ background: 'var(--petal)', borderRadius: 99, padding: '6px 6px 6px 16px' }}>
            <span className="dot on" style={{ width: 10, height: 10 }} />
            <span style={{ flex: 1, fontWeight: 600, color: 'var(--plum)' }}>Recording {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>
            <button className="btn ghost sm" onClick={cancelRec}>Cancel</button>
            <button className="btn sm" onClick={stopRec}>Send</button>
          </div>
        ) : (
          <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); send() }}>
            <button type="button" className="iconbtn" aria-label="Attach a photo or file" onClick={() => file.current?.click()}><Icon name="plus" /></button>
            <input ref={file} type="file" className="hide" accept="image/*,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) post({ attachment: f, kind: 'file' }); e.target.value = '' }} />
            <label className="hide" htmlFor={`m-${clientId}-${compact}`}>Message</label>
            <textarea ref={box} id={`m-${clientId}-${compact}`} rows={1} style={{ minHeight: 46, borderRadius: 24 }} placeholder={placeholder} value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 700) { e.preventDefault(); send() } }} />
            {draft.trim()
              ? <button className="btn" disabled={busy} aria-label="Send"><Icon name="send" /></button>
              : <button type="button" className="iconbtn" aria-label="Record a voice note" onClick={startRec}><Icon name="mic" /></button>}
          </form>
        )}
      </div>
    </div>
  )
}

function Attachment({ path, kind }: { path: string; kind: Message['kind'] }) {
  const [url, setUrl] = useState('')
  useEffect(() => { signedUrl('attachments', path).then(setUrl) }, [path])
  if (!url) return null
  if (kind === 'voice') return <VoicePlayer src={url} style={{ maxWidth: 220 }} />
  const isImg = /\.(png|jpe?g|gif|webp|heic)$/i.test(path)
  return isImg
    ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Attachment" style={{ display: 'block', maxWidth: '100%', borderRadius: 14, marginTop: 6 }} /></a>
    : <div><a href={url} target="_blank" rel="noreferrer" style={{ color: 'inherit', fontWeight: 600 }}>Open attachment</a></div>
}
