import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { isoDay, nice, time } from '../lib/dates'
import { addDaysIso, daysBetween } from '../lib/schedule'
import { Avatar, Empty, Icon, Loading } from './ui'

export interface Group { id: string; coach_id: string; name: string; kind: 'group' | 'community' | 'announcements'; colour: string; archived: boolean; created_at: string }
export interface Post { id: string; group_id: string; author_id: string; kind: 'feed' | 'chat'; body: string; attachment_path: string | null; pinned: boolean; likes: string[]; created_at: string }
interface Challenge { id: string; group_id: string; title: string; description: string | null; start_date: string; end_date: string }
interface Tick { challenge_id: string; client_id: string; day: string }
type Person = { id: string; full_name: string; avatar_path: string | null }

export const GROUP_COLOURS: Record<string, string> = { plum: 'var(--plum)', chocolate: 'var(--berry)', pink: 'var(--pink)', camel: 'var(--camel)' }

/** One group: feed, chat and challenge. Used by the coach and by clients. */
export function GroupView({ g, meId, isCoach, compact }: { g: Group; meId: string; isCoach: boolean; compact?: boolean }) {
  const modes = g.kind === 'announcements' ? ['Feed'] : ['Feed', 'Chat', 'Challenge']
  const [mode, setMode] = useState(g.kind === 'group' ? 'Chat' : 'Feed')
  const { data: people } = useLoad(async () => {
    const { data } = await supabase.from('member_names').select('*')
    return Object.fromEntries(((data ?? []) as Person[]).map((p) => [p.id, p])) as Record<string, Person>
  }, [g.id])
  return (
    <div className="stack" style={{ gap: 12, minHeight: 0 }}>
      {modes.length > 1 && <div className="tabs" role="tablist">{modes.map((m) => <a key={m} href="#" role="tab" aria-selected={mode === m} className={mode === m ? 'active' : ''} onClick={(e) => { e.preventDefault(); setMode(m) }}>{m}</a>)}</div>}
      {!people ? <Loading /> : <>
        {mode === 'Feed' && <Feed g={g} meId={meId} isCoach={isCoach} people={people} />}
        {mode === 'Chat' && <GroupChat g={g} meId={meId} people={people} compact={compact} />}
        {mode === 'Challenge' && <Challenges g={g} meId={meId} isCoach={isCoach} people={people} />}
      </>}
    </div>
  )
}

function usePosts(groupId: string, kind: 'feed' | 'chat') {
  const [posts, setPosts] = useState<Post[] | null>(null)
  useEffect(() => {
    let live = true
    supabase.from('group_posts').select('*').eq('group_id', groupId).eq('kind', kind).order('created_at', { ascending: kind === 'chat' }).limit(200)
      .then(({ data }) => live && setPosts((data ?? []) as Post[]))
    const up = (p: Post) => p.kind === kind && setPosts((cur) => {
      const list = cur ?? []
      const has = list.some((x) => x.id === p.id)
      const next = has ? list.map((x) => (x.id === p.id ? p : x)) : kind === 'chat' ? [...list, p] : [p, ...list]
      return next
    })
    const ch = supabase.channel(`group-${groupId}-${kind}-${Math.random()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_posts', filter: `group_id=eq.${groupId}` }, (e) => up(e.new as Post))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'group_posts', filter: `group_id=eq.${groupId}` }, (e) => up(e.new as Post))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'group_posts' }, (e) => setPosts((cur) => (cur ?? []).filter((x) => x.id !== (e.old as Post).id)))
      .subscribe()
    return () => { live = false; supabase.removeChannel(ch) }
  }, [groupId, kind])
  return [posts, setPosts] as const
}

function Feed({ g, meId, isCoach, people }: { g: Group; meId: string; isCoach: boolean; people: Record<string, Person> }) {
  const [posts, setPosts] = usePosts(g.id, 'feed')
  const [draft, setDraft] = useState('')
  const [pin, setPin] = useState(false)
  const canPost = isCoach || g.kind !== 'announcements'
  async function post(e: React.FormEvent) {
    e.preventDefault(); if (!draft.trim()) return
    const { data } = await supabase.from('group_posts').insert({ group_id: g.id, kind: 'feed', body: draft.trim(), pinned: pin && isCoach }).select().single()
    if (data) setPosts((cur) => [data as Post, ...(cur ?? []).filter((x) => x.id !== data.id)])
    setDraft(''); setPin(false)
  }
  async function like(p: Post) {
    const likes = p.likes.includes(meId) ? p.likes.filter((x) => x !== meId) : [...p.likes, meId]
    setPosts((cur) => (cur ?? []).map((x) => (x.id === p.id ? { ...x, likes } : x)))
    await supabase.from('group_posts').update({ likes }).eq('id', p.id)
  }
  async function togglePin(p: Post) { await supabase.from('group_posts').update({ pinned: !p.pinned }).eq('id', p.id); setPosts((cur) => (cur ?? []).map((x) => (x.id === p.id ? { ...x, pinned: !p.pinned } : x))) }
  async function del(p: Post) { if (confirm('Delete this post?')) { await supabase.from('group_posts').delete().eq('id', p.id); setPosts((cur) => (cur ?? []).filter((x) => x.id !== p.id)) } }
  if (!posts) return <Loading />
  const sorted = [...posts].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at))
  return (
    <div className="stack" style={{ gap: 12 }}>
      {canPost && (
        <form className="card tight stack" style={{ gap: 8 }} onSubmit={post}>
          <textarea rows={2} aria-label="Write a post" placeholder={isCoach ? 'Share something with the group…' : 'Share a win or ask a question…'} value={draft} onChange={(e) => setDraft(e.target.value)} style={{ minHeight: 0 }} />
          <div className="between">
            {isCoach ? <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} />Pin to the top</label> : <span />}
            <button className="btn sm" disabled={!draft.trim()}>Post</button>
          </div>
        </form>
      )}
      {sorted.length === 0 ? <Empty>No posts yet{canPost ? '. Start the conversation 🤎' : ''}</Empty> : sorted.map((p) => {
        const who = people[p.author_id]
        const liked = p.likes.includes(meId)
        return (
          <div key={p.id} className="card tight stack" style={{ gap: 8, ...(p.pinned ? { border: '1.5px solid var(--pink)' } : {}) }}>
            <div className="row" style={{ gap: 10 }}>
              <Avatar name={who?.full_name ?? '?'} path={who?.avatar_path} />
              <span style={{ flex: 1, minWidth: 0 }}><b>{who?.full_name ?? 'Member'}</b><br /><span className="small muted">{nice(p.created_at, { day: 'numeric', month: 'short' })} · {time(p.created_at)}{p.pinned ? ' · Pinned' : ''}</span></span>
              {isCoach && <button className="iconbtn" aria-label={p.pinned ? 'Unpin' : 'Pin'} onClick={() => togglePin(p)} title={p.pinned ? 'Unpin' : 'Pin'} style={{ color: p.pinned ? 'var(--berry)' : undefined }}><Icon name="up" size={18} /></button>}
              {(isCoach || p.author_id === meId) && <button className="iconbtn" aria-label="Delete post" onClick={() => del(p)}><Icon name="trash" size={18} /></button>}
            </div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{p.body}</div>
            <button onClick={() => like(p)} aria-pressed={liked} style={{ alignSelf: 'flex-start', border: 0, background: liked ? 'var(--petal)' : 'transparent', color: liked ? 'var(--plum)' : 'var(--muted)', borderRadius: 99, padding: '4px 12px', font: '600 14px var(--sans)', cursor: 'pointer' }}>{liked ? '🤎' : '🤍'} {p.likes.length || ''}</button>
          </div>
        )
      })}
    </div>
  )
}

function GroupChat({ g, meId, people, compact }: { g: Group; meId: string; people: Record<string, Person>; compact?: boolean }) {
  const [posts, setPosts] = usePosts(g.id, 'chat')
  const [draft, setDraft] = useState('')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [posts?.length])
  async function send(e: React.FormEvent) {
    e.preventDefault(); const body = draft.trim(); if (!body) return
    setDraft('')
    const { data } = await supabase.from('group_posts').insert({ group_id: g.id, kind: 'chat', body }).select().single()
    if (data) setPosts((cur) => (cur ?? []).some((x) => x.id === data.id) ? cur : [...(cur ?? []), data as Post])
  }
  if (!posts) return <Loading />
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="chat" style={{ maxHeight: compact ? undefined : 520, overflowY: compact ? undefined : 'auto', paddingRight: 4 }}>
        {posts.length === 0 && <Empty>Say hi to the group 👋</Empty>}
        {posts.map((p, i) => {
          const me = p.author_id === meId
          const showName = !me && posts[i - 1]?.author_id !== p.author_id
          return (
            <div key={p.id} style={{ display: 'flex', flexDirection: 'column', alignItems: me ? 'flex-end' : 'flex-start' }}>
              {showName && <span className="small muted" style={{ margin: '6px 0 2px 6px' }}>{people[p.author_id]?.full_name.split(' ')[0] ?? 'Member'}</span>}
              <div className={`bubble ${me ? 'me' : ''}`}>{p.body}<div className="time">{time(p.created_at)}</div></div>
            </div>
          )
        })}
        <div ref={end} />
      </div>
      <form className="row" onSubmit={send} style={compact ? { position: 'sticky', bottom: 96, background: '#F7F5F2', padding: '8px 0' } : undefined}>
        <input aria-label="Message the group" placeholder={`Message ${g.name}`} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="iconbtn" aria-label="Send" style={{ background: 'var(--berry)', color: '#fff', flex: 'none' }}><Icon name="send" size={18} /></button>
      </form>
    </div>
  )
}

function Challenges({ g, meId, isCoach, people }: { g: Group; meId: string; isCoach: boolean; people: Record<string, Person> }) {
  const today = isoDay()
  const { data, reload } = useLoad(async () => {
    const { data: cs } = await supabase.from('challenges').select('*').eq('group_id', g.id).order('start_date', { ascending: false })
    const list = (cs ?? []) as Challenge[]
    const { data: ticks } = list.length ? await supabase.from('challenge_ticks').select('*').in('challenge_id', list.map((c) => c.id)) : { data: [] }
    return { list, ticks: (ticks ?? []) as Tick[] }
  }, [g.id])
  const [making, setMaking] = useState(false)
  const [f, setF] = useState({ title: '', description: '', start_date: today, end_date: addDaysIso(today, 29) })
  if (!data) return <Loading />
  const current = data.list.find((c) => c.start_date <= today && c.end_date >= today) ?? data.list[0]

  async function create(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('challenges').insert({ group_id: g.id, ...f, description: f.description || null })
    if (!error) { setMaking(false); reload() } else alert(error.message)
  }
  async function tick(c: Challenge, on: boolean) {
    if (on) await supabase.from('challenge_ticks').delete().eq('challenge_id', c.id).eq('client_id', meId).eq('day', today)
    else await supabase.from('challenge_ticks').insert({ challenge_id: c.id, day: today })
    reload()
  }
  async function del(c: Challenge) { if (confirm(`Delete ${c.title}?`)) { await supabase.from('challenges').delete().eq('id', c.id); reload() } }

  const form = (
    <form className="card tight stack" onSubmit={create}>
      <h3>New challenge</h3>
      <label className="field">Name<input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. 8k steps a day" /></label>
      <label className="field">What to do (optional)<textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <label className="field" style={{ flex: '1 1 140px' }}>Starts<input type="date" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></label>
        <label className="field" style={{ flex: '1 1 140px' }}>Ends<input type="date" value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></label>
      </div>
      <div className="row"><button type="button" className="btn ghost" onClick={() => setMaking(false)}>Cancel</button><button className="btn">Start challenge</button></div>
    </form>
  )

  if (!current) return isCoach ? (making ? form : <div className="card tight"><Empty>No challenge yet</Empty><button className="btn sm" onClick={() => setMaking(true)}>+ New challenge</button></div>) : <div className="card tight"><Empty>No challenge running right now</Empty></div>

  const ticks = data.ticks.filter((t) => t.challenge_id === current.id)
  const totalDays = daysBetween(current.start_date, current.end_date) + 1
  const dayNo = Math.min(totalDays, Math.max(0, daysBetween(current.start_date, today) + 1))
  const counts = Object.entries(ticks.reduce<Record<string, number>>((a, t) => ({ ...a, [t.client_id]: (a[t.client_id] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1])
  const mine = ticks.some((t) => t.client_id === meId && t.day === today)
  const live = current.start_date <= today && current.end_date >= today
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div style={{ background: GROUP_COLOURS[g.colour] ?? 'var(--plum)', color: g.colour === 'pink' || g.colour === 'camel' ? 'var(--espresso)' : '#fff', borderRadius: 'var(--r)', padding: 18 }} className="stack">
        <div className="between"><span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.2em', textTransform: 'uppercase', opacity: .9 }}>{live ? `Day ${dayNo} of ${totalDays}` : current.start_date > today ? `Starts ${nice(current.start_date + 'T12:00:00')}` : 'Finished'}</span>{isCoach && <button className="iconbtn" aria-label="Delete challenge" style={{ color: '#fff' }} onClick={() => del(current)}><Icon name="trash" size={18} /></button>}</div>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 24 }}>{current.title}</div>
        {current.description && <div style={{ whiteSpace: 'pre-wrap' }}>{current.description}</div>}
        {!isCoach && live && <button className="btn" style={{ background: '#fff', color: 'var(--plum)', alignSelf: 'flex-start' }} onClick={() => tick(current, mine)}>{mine ? '✓ Done today' : 'I did it today'}</button>}
      </div>
      <div className="card tight">
        <h3 style={{ marginBottom: 6 }}>Leaderboard</h3>
        {counts.length === 0 ? <div className="small muted">No ticks yet. Be the first!</div> : counts.map(([id, n], i) => (
          <div key={id} className="row" style={{ padding: '8px 0', borderTop: i ? '1px solid var(--line)' : 0 }}>
            <span style={{ width: 22, fontWeight: 700, color: 'var(--berry)' }}>{i + 1}</span>
            <span style={{ flex: 1 }}>{id === meId ? 'You' : people[id]?.full_name ?? 'Member'}</span>
            <span className="small"><b>{n}</b> / {dayNo || totalDays} days</span>
          </div>
        ))}
      </div>
      {isCoach && (making ? form : <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMaking(true)}>+ New challenge</button>)}
    </div>
  )
}
