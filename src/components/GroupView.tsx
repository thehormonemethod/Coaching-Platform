import { useEffect, useRef, useState } from 'react'
import { supabase, upload } from '../lib/supabase'
import { getClients, useLoad } from '../lib/data'
import { isoDay, nice, time } from '../lib/dates'
import { addDaysIso, daysBetween } from '../lib/schedule'
import { Avatar, Empty, Icon, Loading, useSigned } from './ui'

export interface Group { id: string; coach_id: string; name: string; kind: 'group' | 'community' | 'announcements'; colour: string; archived: boolean; created_at: string; description?: string | null }
export interface Post { id: string; group_id: string; author_id: string; kind: 'feed' | 'chat'; body: string; attachment_path: string | null; pinned: boolean; likes: string[]; created_at: string; poll?: string[] | null }
interface Comment { id: string; post_id: string; parent_id: string | null; author_id: string; body: string; likes: string[]; created_at: string }
interface Vote { post_id: string; voter_id: string; choice: number }
interface Challenge { id: string; group_id: string; title: string; description: string | null; start_date: string; end_date: string }
interface Tick { challenge_id: string; client_id: string; day: string }
type Person = { id: string; full_name: string; avatar_path: string | null }

export const GROUP_COLOURS: Record<string, string> = { plum: 'var(--plum)', chocolate: 'var(--berry)', pink: 'var(--pink)', camel: 'var(--camel)' }
const KIND_KICKER = { group: 'Group', community: 'Community', announcements: 'Announcements' }

function since(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m`
  if (m < 60 * 24) return `${Math.round(m / 60)}h`
  if (m < 60 * 24 * 7) return `${Math.round(m / 1440)}d`
  return nice(iso, { day: 'numeric', month: 'short' })
}

/** One group: discussion feed, pinned posts, chat, challenge and (for you) members. Used by the coach and by clients. */
export function GroupView({ g, meId, isCoach, compact, actions }: { g: Group; meId: string; isCoach: boolean; compact?: boolean; actions?: React.ReactNode }) {
  const modes = [...(['Discussion', 'Pinned'] as string[]), ...(g.kind === 'announcements' ? [] : ['Chat', 'Challenge']), ...(isCoach ? ['Members'] : [])]
  const [mode, setMode] = useState(g.kind === 'group' && compact ? 'Chat' : 'Discussion')
  const [q, setQ] = useState('')
  const { data: people } = useLoad(async () => {
    const { data } = await supabase.from('member_names').select('*')
    return Object.fromEntries(((data ?? []) as Person[]).map((p) => [p.id, p])) as Record<string, Person>
  }, [g.id])
  // Only you see who's in the group and how many.
  const { data: members } = useLoad(async () => {
    if (!isCoach) return null
    if (g.kind === 'group') {
      const { data } = await supabase.from('group_members').select('client_id').eq('group_id', g.id)
      const ids = new Set((data ?? []).map((r) => r.client_id as string))
      const clients = await getClients()
      return clients.filter((c) => ids.has(c.id))
    }
    return (await getClients()).filter((c) => c.status === 'active')
  }, [g.id, isCoach])
  const faces = isCoach ? (members ?? []).map((m) => ({ id: m.id, full_name: m.full_name, avatar_path: m.avatar_path })) : Object.values(people ?? {}).filter((p) => p.id !== g.coach_id)
  const showSearch = mode === 'Discussion' || mode === 'Pinned'
  const about = (
    <div className="card tight stack" style={{ gap: 10 }}>
      <b style={{ fontWeight: 600 }}>About</b>
      <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{g.description || (isCoach ? 'Add a description in Group settings so members know what this group is for.' : `A space for ${g.name}.`)}</div>
      {isCoach && members && <div className="small muted">{members.length} member{members.length === 1 ? '' : 's'}</div>}
      <div className="small muted">Created {nice(g.created_at, { day: 'numeric', month: 'long', year: 'numeric' })}</div>
    </div>
  )
  return (
    <div className="stack" style={{ gap: 14, minHeight: 0 }}>
      <div className="card tight" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
          <div className="kicker">{KIND_KICKER[g.kind]}</div>
          <h1 style={{ fontSize: compact ? 26 : 32, marginTop: 4 }}>{g.name}</h1>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <Faces list={faces} />
            {isCoach && members && <span className="small muted">{members.length} member{members.length === 1 ? '' : 's'}</span>}
          </div>
        </div>
        {actions && <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
      </div>
      <div className="between" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div className="tabs" role="tablist" style={{ flex: '1 1 auto', borderBottom: 0, flexWrap: compact ? 'nowrap' : 'wrap', overflowX: compact ? 'auto' : undefined }}>
          {modes.map((m) => <a key={m} href="#" role="tab" aria-selected={mode === m} className={mode === m ? 'active' : ''} onClick={(e) => { e.preventDefault(); setMode(m) }} style={{ flex: 'none' }}>{m}</a>)}
        </div>
        {showSearch && !compact && <input aria-label="Search posts" placeholder="Search posts" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 220, minHeight: 38 }} />}
      </div>
      {!people ? <Loading /> : (
        <div style={compact ? undefined : { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(220px, 280px)', gap: 18, alignItems: 'start' }} className={compact ? undefined : 'group-cols'}>
          <div className="stack" style={{ gap: 12, minWidth: 0 }}>
            {(mode === 'Discussion' || mode === 'Pinned') && <Feed key={mode} g={g} meId={meId} isCoach={isCoach} people={people} pinnedOnly={mode === 'Pinned'} q={q} />}
            {mode === 'Chat' && <GroupChat g={g} meId={meId} people={people} compact={compact} />}
            {mode === 'Challenge' && <Challenges g={g} meId={meId} isCoach={isCoach} people={people} />}
            {mode === 'Members' && <MemberGrid list={members ?? []} />}
          </div>
          {!compact && about}
        </div>
      )}
    </div>
  )
}

function Faces({ list }: { list: Person[] }) {
  if (!list.length) return null
  const show = list.slice(0, 6)
  return (
    <span className="row" style={{ gap: 0 }} aria-label={list.map((p) => p.full_name).join(', ')}>
      {show.map((p, i) => <span key={p.id} style={{ marginLeft: i ? -10 : 0, borderRadius: 99, border: '2px solid #fff', display: 'inline-flex' }} title={p.full_name}><Avatar name={p.full_name} path={p.avatar_path} /></span>)}
      {list.length > show.length && <span className="small muted" style={{ marginLeft: 6 }}>+{list.length - show.length}</span>}
    </span>
  )
}

function MemberGrid({ list }: { list: { id: string; full_name: string; avatar_path: string | null; tags?: string[] }[] }) {
  if (!list.length) return <div className="card tight"><Empty>No members yet</Empty></div>
  return (
    <div className="card tight" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
      {list.map((m) => <div key={m.id} className="row" style={{ gap: 10 }}><Avatar name={m.full_name} path={m.avatar_path} /><span style={{ minWidth: 0 }}><b style={{ fontWeight: 600 }}>{m.full_name}</b>{m.tags?.length ? <><br /><span className="small muted">{m.tags.join(', ')}</span></> : null}</span></div>)}
    </div>
  )
}

function usePosts(groupId: string, kind: 'feed' | 'chat') {
  const [posts, setPosts] = useState<Post[] | null>(null)
  useEffect(() => {
    let live = true
    supabase.from('group_posts').select('*').eq('group_id', groupId).eq('kind', kind).order('created_at', { ascending: false }).limit(200)
      .then(({ data }) => { const got = (data ?? []) as Post[]; if (live) setPosts(kind === 'chat' ? got.reverse() : got) })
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

/** Comments and poll votes for every post in the feed, kept live. */
function useThreads(posts: Post[] | null) {
  const ids = (posts ?? []).map((p) => p.id).join(',')
  const [comments, setComments] = useState<Comment[]>([])
  const [votes, setVotes] = useState<Vote[]>([])
  useEffect(() => {
    if (!ids) { setComments([]); setVotes([]); return }
    const list = ids.split(',')
    let live = true
    supabase.from('post_comments').select('*').in('post_id', list).order('created_at').then(({ data }) => live && setComments((data ?? []) as Comment[]))
    supabase.from('poll_votes').select('*').in('post_id', list).then(({ data }) => live && setVotes((data ?? []) as Vote[]))
    const set = new Set(list)
    const ch = supabase.channel(`comments-${Math.random()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'post_comments' }, (e) => {
        if (e.eventType === 'DELETE') { setComments((cur) => cur.filter((c) => c.id !== (e.old as Comment).id)); return }
        const c = e.new as Comment
        if (!set.has(c.post_id)) return
        setComments((cur) => (cur.some((x) => x.id === c.id) ? cur.map((x) => (x.id === c.id ? c : x)) : [...cur, c]))
      })
      .subscribe()
    return () => { live = false; supabase.removeChannel(ch) }
  }, [ids])
  return { comments, setComments, votes, setVotes }
}

const EMOJI = ['🤎', '🙌', '💪', '🎉', '😂', '🥹']

function Feed({ g, meId, isCoach, people, pinnedOnly, q }: { g: Group; meId: string; isCoach: boolean; people: Record<string, Person>; pinnedOnly: boolean; q: string }) {
  const [posts, setPosts] = usePosts(g.id, 'feed')
  const threads = useThreads(posts)
  const canPost = isCoach || g.kind !== 'announcements'
  if (!posts) return <Loading />
  const needle = q.trim().toLowerCase()
  const sorted = [...posts]
    .filter((p) => !pinnedOnly || p.pinned)
    .filter((p) => !needle || p.body.toLowerCase().includes(needle) || (people[p.author_id]?.full_name ?? '').toLowerCase().includes(needle))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at))
  return (
    <div className="stack" style={{ gap: 12 }}>
      {canPost && !pinnedOnly && <Composer g={g} meId={meId} isCoach={isCoach} people={people} onPosted={(p) => setPosts((cur) => [p, ...(cur ?? []).filter((x) => x.id !== p.id)])} />}
      {sorted.length === 0
        ? <div className="card tight"><Empty>{needle ? 'No posts match that search' : pinnedOnly ? 'Nothing pinned yet' : `No posts yet${canPost ? '. Start the conversation 🤎' : ''}`}</Empty></div>
        : sorted.map((p) => <PostCard key={p.id} p={p} g={g} meId={meId} isCoach={isCoach} people={people} threads={threads}
            onChange={(np) => setPosts((cur) => (cur ?? []).map((x) => (x.id === np.id ? np : x)))}
            onDelete={() => setPosts((cur) => (cur ?? []).filter((x) => x.id !== p.id))} />)}
    </div>
  )
}

function Composer({ g, meId, isCoach, people, onPosted }: { g: Group; meId: string; isCoach: boolean; people: Record<string, Person>; onPosted: (p: Post) => void }) {
  const [draft, setDraft] = useState('')
  const [pin, setPin] = useState(false)
  const [photo, setPhoto] = useState<File | null>(null)
  const [poll, setPoll] = useState<string[] | null>(null)
  const [emoji, setEmoji] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const me = people[meId]
  const pollOk = !poll || poll.filter((o) => o.trim()).length >= 2
  async function post(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (!draft.trim() && !photo) return
    if (!pollOk) { setErr('A poll needs at least two options.'); return }
    setBusy(true)
    try {
      const attachment_path = photo ? await upload('groups', g.id, photo) : null
      const { data, error } = await supabase.from('group_posts').insert({ group_id: g.id, kind: 'feed', body: draft.trim(), pinned: pin && isCoach, attachment_path, poll: poll ? poll.map((o) => o.trim()).filter(Boolean) : null }).select().single()
      if (error) throw error
      onPosted(data as Post)
      setDraft(''); setPin(false); setPhoto(null); setPoll(null); setEmoji(false)
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }
  const tool = { border: 0, background: 'var(--blush)', color: 'var(--ink)', borderRadius: 99, padding: '6px 12px', font: '500 14px var(--sans)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 } as const
  return (
    <form className="card tight stack" style={{ gap: 10 }} onSubmit={post}>
      <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
        <Avatar name={me?.full_name ?? 'Me'} path={me?.avatar_path} />
        <textarea rows={2} aria-label="Write a post" placeholder={isCoach ? 'Share something with the group' : 'Share a win or ask a question'} value={draft} onChange={(e) => setDraft(e.target.value)} style={{ minHeight: 0, borderRadius: 18, flex: 1 }} />
      </div>
      {photo && <div className="row small" style={{ gap: 8 }}><span className="pill beige">📷 {photo.name}</span><button type="button" className="linkbtn small" onClick={() => setPhoto(null)}>Remove</button></div>}
      {poll && <div className="stack" style={{ gap: 6 }}>
        {poll.map((o, i) => <div key={i} className="row" style={{ gap: 6 }}><input aria-label={`Option ${i + 1}`} placeholder={`Option ${i + 1}`} value={o} onChange={(e) => setPoll(poll.map((x, j) => (j === i ? e.target.value : x)))} />{poll.length > 2 && <button type="button" className="iconbtn sm" aria-label="Remove option" onClick={() => setPoll(poll.filter((_, j) => j !== i))}><Icon name="x" size={16} /></button>}</div>)}
        <div className="row small" style={{ gap: 10 }}>{poll.length < 4 && <button type="button" className="linkbtn small" onClick={() => setPoll([...poll, ''])}>+ Add option</button>}<button type="button" className="linkbtn small" onClick={() => setPoll(null)}>Remove poll</button></div>
      </div>}
      {emoji && <div className="row" style={{ gap: 4 }}>{EMOJI.map((em) => <button type="button" key={em} onClick={() => setDraft(draft + em)} style={{ ...tool, fontSize: 18, padding: '4px 10px' }} aria-label={`Add ${em}`}>{em}</button>)}</div>}
      <div className="between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <label style={tool}><input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />Photo</label>
          {!poll && <button type="button" style={tool} onClick={() => setPoll(['', ''])}>Poll</button>}
          <button type="button" style={tool} aria-pressed={emoji} onClick={() => setEmoji(!emoji)}>🙂</button>
          {isCoach && <label className="row small" style={{ gap: 6, marginLeft: 4 }}><input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} />Pin as announcement</label>}
        </div>
        <button className="btn sm" disabled={busy || (!draft.trim() && !photo)}>{busy ? 'Posting…' : 'Publish'}</button>
      </div>
      {err && <div className="error">{err}</div>}
    </form>
  )
}

function PostPhoto({ path }: { path: string }) {
  const url = useSigned('groups', path)
  return url ? <img src={url} alt="" style={{ width: '100%', maxHeight: 420, objectFit: 'cover', borderRadius: 14, display: 'block' }} /> : <div className="soft" style={{ height: 160 }} />
}

function Poll({ p, meId, votes, setVotes }: { p: Post; meId: string; votes: Vote[]; setVotes: React.Dispatch<React.SetStateAction<Vote[]>> }) {
  const mine = votes.find((v) => v.post_id === p.id && v.voter_id === meId)
  const all = votes.filter((v) => v.post_id === p.id)
  async function vote(i: number) {
    if (mine?.choice === i) {
      setVotes((cur) => cur.filter((v) => !(v.post_id === p.id && v.voter_id === meId)))
      await supabase.from('poll_votes').delete().eq('post_id', p.id).eq('voter_id', meId)
      return
    }
    setVotes((cur) => [...cur.filter((v) => !(v.post_id === p.id && v.voter_id === meId)), { post_id: p.id, voter_id: meId, choice: i }])
    await supabase.from('poll_votes').upsert({ post_id: p.id, voter_id: meId, choice: i })
  }
  return (
    <div className="stack" style={{ gap: 6 }}>
      {(p.poll ?? []).map((o, i) => {
        const n = all.filter((v) => v.choice === i).length
        const pct = all.length ? Math.round((n / all.length) * 100) : 0
        return (
          <button key={i} type="button" onClick={() => vote(i)} aria-pressed={mine?.choice === i}
            style={{ position: 'relative', overflow: 'hidden', textAlign: 'left', border: `1.5px solid ${mine?.choice === i ? 'var(--berry)' : 'var(--line)'}`, borderRadius: 12, background: '#fff', padding: '9px 12px', font: '500 15px var(--sans)', color: 'var(--ink)', cursor: 'pointer' }}>
            {mine && <span aria-hidden style={{ position: 'absolute', inset: 0, width: pct + '%', background: 'var(--petal)' }} />}
            <span style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{o}</span>{mine && <b>{pct}%</b>}</span>
          </button>
        )
      })}
      <div className="small muted">{all.length} vote{all.length === 1 ? '' : 's'}{mine ? ' · tap your answer again to undo' : ''}</div>
    </div>
  )
}

const actBtn = (on: boolean) => ({ border: 0, background: 'transparent', color: on ? 'var(--berry)' : 'var(--muted)', font: '600 14px var(--sans)', cursor: 'pointer', padding: '6px 4px' } as const)

function PostCard({ p, g, meId, isCoach, people, threads, onChange, onDelete }: {
  p: Post; g: Group; meId: string; isCoach: boolean; people: Record<string, Person>; threads: ReturnType<typeof useThreads>
  onChange: (p: Post) => void; onDelete: () => void
}) {
  const [showAll, setShowAll] = useState(false)
  const [writing, setWriting] = useState(false)
  const [replyTo, setReplyTo] = useState<Comment | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const who = people[p.author_id]
  const liked = p.likes.includes(meId)
  const cs = threads.comments.filter((c) => c.post_id === p.id)
  const tops = cs.filter((c) => !c.parent_id)
  const visible = showAll ? tops : tops.slice(-1)
  async function like() {
    const likes = liked ? p.likes.filter((x) => x !== meId) : [...p.likes, meId]
    onChange({ ...p, likes })
    await supabase.from('group_posts').update({ likes }).eq('id', p.id)
  }
  async function togglePin() { await supabase.from('group_posts').update({ pinned: !p.pinned }).eq('id', p.id); onChange({ ...p, pinned: !p.pinned }) }
  async function del() { if (confirm('Delete this post?')) { await supabase.from('group_posts').delete().eq('id', p.id); onDelete() } }
  function startComment(c: Comment | null) { setReplyTo(c); setWriting(true); setShowAll(true); setTimeout(() => inputRef.current?.focus(), 0) }
  return (
    <div className="card tight stack" style={{ gap: 10, ...(p.pinned ? { border: '1.5px solid var(--pink)' } : {}) }}>
      <div className="row" style={{ gap: 10 }}>
        <Avatar name={who?.full_name ?? '?'} path={who?.avatar_path} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <b style={{ fontWeight: 600 }}>{who?.full_name ?? 'Member'}</b>{p.author_id === g.coach_id && <span className="pill" style={{ marginLeft: 8, fontSize: 11, padding: '1px 8px' }}>✦ Coach</span>}
          <br /><span className="small muted">{since(p.created_at)}{p.pinned ? ' · Pinned' : ''}</span>
        </span>
        {isCoach && <button className="iconbtn sm" aria-label={p.pinned ? 'Unpin' : 'Pin'} onClick={togglePin} title={p.pinned ? 'Unpin' : 'Pin'} style={{ color: p.pinned ? 'var(--berry)' : undefined }}><Icon name="up" size={18} /></button>}
        {(isCoach || p.author_id === meId) && <button className="iconbtn sm" aria-label="Delete post" onClick={del}><Icon name="trash" size={18} /></button>}
      </div>
      {p.body && <div style={{ whiteSpace: 'pre-wrap' }}>{p.body}</div>}
      {p.attachment_path && <PostPhoto path={p.attachment_path} />}
      {p.poll && p.poll.length > 0 && <Poll p={p} meId={meId} votes={threads.votes} setVotes={threads.setVotes} />}
      {(p.likes.length > 0 || cs.length > 0) && <div className="between small muted"><span>{p.likes.length > 0 ? `🤎 ${p.likes.length}` : ''}</span><span>{cs.length > 0 ? `${cs.length} comment${cs.length === 1 ? '' : 's'}` : ''}</span></div>}
      <div className="row" style={{ gap: 18, borderTop: '1px solid var(--line)', borderBottom: tops.length || writing ? '1px solid var(--line)' : 0, padding: '2px 0' }}>
        <button onClick={like} aria-pressed={liked} style={actBtn(liked)}>{liked ? '🤎 Liked' : '🤍 Like'}</button>
        <button onClick={() => startComment(null)} style={actBtn(false)}>💬 Comment</button>
      </div>
      {tops.length > visible.length && <button className="linkbtn small" style={{ alignSelf: 'flex-start', padding: 0 }} onClick={() => setShowAll(true)}>View {tops.length - visible.length} more comment{tops.length - visible.length === 1 ? '' : 's'}</button>}
      {visible.map((c) => (
        <div key={c.id} className="stack" style={{ gap: 8 }}>
          <CommentRow c={c} g={g} meId={meId} isCoach={isCoach} people={people} threads={threads} onReply={() => startComment(c)} />
          {cs.filter((r) => r.parent_id === c.id).map((r) => <div key={r.id} style={{ marginLeft: 44 }}><CommentRow c={r} g={g} meId={meId} isCoach={isCoach} people={people} threads={threads} onReply={() => startComment(c)} /></div>)}
        </div>
      ))}
      {(writing || tops.length > 0) && <CommentBox p={p} meId={meId} people={people} replyTo={replyTo} inputRef={inputRef} onClearReply={() => setReplyTo(null)}
        onSent={(c) => threads.setComments((cur) => (cur.some((x) => x.id === c.id) ? cur : [...cur, c]))} />}
    </div>
  )
}

function CommentRow({ c, g, meId, isCoach, people, threads, onReply }: { c: Comment; g: Group; meId: string; isCoach: boolean; people: Record<string, Person>; threads: ReturnType<typeof useThreads>; onReply: () => void }) {
  const who = people[c.author_id]
  const liked = c.likes.includes(meId)
  async function like() {
    const likes = liked ? c.likes.filter((x) => x !== meId) : [...c.likes, meId]
    threads.setComments((cur) => cur.map((x) => (x.id === c.id ? { ...x, likes } : x)))
    await supabase.from('post_comments').update({ likes }).eq('id', c.id)
  }
  async function del() { if (confirm('Delete this comment?')) { threads.setComments((cur) => cur.filter((x) => x.id !== c.id && x.parent_id !== c.id)); await supabase.from('post_comments').delete().eq('id', c.id) } }
  return (
    <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
      <Avatar name={who?.full_name ?? '?'} path={who?.avatar_path} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ background: 'var(--blush)', borderRadius: 14, padding: '8px 12px' }}>
          <b style={{ fontWeight: 600, fontSize: 14 }}>{who?.full_name ?? 'Member'}</b>{c.author_id === g.coach_id && <span className="pill" style={{ marginLeft: 6, fontSize: 11, padding: '0 7px' }}>✦ Coach</span>}
          <div style={{ whiteSpace: 'pre-wrap', fontSize: 15 }}>{c.body}</div>
        </div>
        <div className="row small" style={{ gap: 12, padding: '2px 8px' }}>
          <button onClick={like} aria-pressed={liked} style={{ ...actBtn(liked), padding: 0, fontSize: 13 }}>{liked ? 'Liked' : 'Like'}{c.likes.length ? ` · ${c.likes.length}` : ''}</button>
          <button onClick={onReply} style={{ ...actBtn(false), padding: 0, fontSize: 13 }}>Reply</button>
          <span className="muted" style={{ fontSize: 13 }}>{since(c.created_at)}</span>
          {(isCoach || c.author_id === meId) && <button onClick={del} style={{ ...actBtn(false), padding: 0, fontSize: 13 }}>Delete</button>}
        </div>
      </div>
    </div>
  )
}

function CommentBox({ p, meId, people, replyTo, inputRef, onClearReply, onSent }: { p: Post; meId: string; people: Record<string, Person>; replyTo: Comment | null; inputRef: React.RefObject<HTMLInputElement | null>; onClearReply: () => void; onSent: (c: Comment) => void }) {
  const [text, setText] = useState('')
  const me = people[meId]
  async function send(e: React.FormEvent) {
    e.preventDefault(); const body = text.trim(); if (!body) return
    setText('')
    const { data } = await supabase.from('post_comments').insert({ post_id: p.id, parent_id: replyTo ? (replyTo.parent_id ?? replyTo.id) : null, body }).select().single()
    if (data) onSent(data as Comment)
    onClearReply()
  }
  return (
    <form className="row" style={{ gap: 10 }} onSubmit={send}>
      <Avatar name={me?.full_name ?? 'Me'} path={me?.avatar_path} />
      <div style={{ flex: 1, minWidth: 0 }}>
        {replyTo && <div className="small muted" style={{ marginBottom: 2 }}>Replying to {people[replyTo.author_id]?.full_name.split(' ')[0] ?? 'them'} · <button type="button" className="linkbtn small" style={{ padding: 0 }} onClick={onClearReply}>Cancel</button></div>}
        <input ref={inputRef} aria-label="Write a comment" placeholder={replyTo ? 'Write a reply' : 'Write a comment'} value={text} onChange={(e) => setText(e.target.value)} style={{ borderRadius: 99, minHeight: 38 }} />
      </div>
      <button className="iconbtn sm" aria-label="Send comment" disabled={!text.trim()} style={{ background: 'var(--berry)', color: '#fff', flex: 'none' }}><Icon name="send" size={16} /></button>
    </form>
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
