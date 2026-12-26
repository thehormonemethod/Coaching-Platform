import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { getClients, useLoad } from '../lib/data'
import { CLIENT_TAGS } from '../lib/defaults'
import { GroupView, GROUP_COLOURS, type Group } from '../components/GroupView'
import { Avatar, Loading, Modal } from '../components/ui'

const KIND_LABEL = { group: 'Members you choose', community: 'All your clients', announcements: 'All your clients · only you post' }

export default function GroupPage() {
  const { id } = useParams()
  const { profile } = useAuth()
  const nav = useNavigate()
  const { data: g, reload } = useLoad(async () => {
    const { data } = await supabase.from('groups').select('*').eq('id', id!).single()
    return data as Group
  }, [id])
  const [members, setMembers] = useState(false)
  const [settings, setSettings] = useState(false)
  if (!g) return <Loading />
  return (
    <div className="wrap" style={{ maxWidth: 1100 }}>
      <GroupView key={g.id + (g.description ?? '')} g={g} meId={profile!.id} isCoach actions={<>
        <button className="btn ghost sm" onClick={() => setSettings(true)}>Group settings</button>
        {g.kind === 'group' && <button className="btn sm" onClick={() => setMembers(true)}>Manage members</button>}
      </>} />
      {members && <Members g={g} onClose={() => setMembers(false)} />}
      {settings && <GroupSettings g={g} onClose={() => setSettings(false)} onSaved={() => { reload(); window.dispatchEvent(new Event('groups-changed')) }} onArchived={() => { window.dispatchEvent(new Event('groups-changed')); nav('/') }} />}
    </div>
  )
}

function Members({ g, onClose }: { g: Group; onClose: () => void }) {
  const { data, reload } = useLoad(async () => {
    const [clients, m] = await Promise.all([getClients(), supabase.from('group_members').select('client_id').eq('group_id', g.id)])
    return { clients: clients.filter((c) => c.status === 'active'), ids: new Set((m.data ?? []).map((r) => r.client_id as string)) }
  }, [g.id])
  async function toggle(id: string, on: boolean) {
    if (on) await supabase.from('group_members').delete().eq('group_id', g.id).eq('client_id', id)
    else await supabase.from('group_members').insert({ group_id: g.id, client_id: id })
    reload()
  }
  async function addTag(tag: string) {
    const rows = data!.clients.filter((c) => c.tags.includes(tag) && !data!.ids.has(c.id)).map((c) => ({ group_id: g.id, client_id: c.id }))
    if (rows.length) await supabase.from('group_members').insert(rows)
    reload()
  }
  return (
    <Modal title={`${g.name} members`} onClose={onClose}>
      {!data ? <Loading /> : <>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}><span className="small muted">Add everyone tagged</span>{CLIENT_TAGS.map((t) => <button key={t} className="chip" onClick={() => addTag(t)}>{t}</button>)}</div>
        <div className="list">{data.clients.map((c) => {
          const on = data.ids.has(c.id)
          return (
            <label key={c.id} className="item" style={{ cursor: 'pointer' }}>
              <Avatar name={c.full_name} path={c.avatar_path} />
              <span style={{ flex: 1 }}>{c.full_name}<br /><span className="small muted">{c.tags.join(', ')}</span></span>
              <input type="checkbox" checked={on} onChange={() => toggle(c.id, on)} />
            </label>
          )
        })}</div>
        <div className="small muted">{data.ids.size} member{data.ids.size === 1 ? '' : 's'}</div>
      </>}
    </Modal>
  )
}

function GroupSettings({ g, onClose, onSaved, onArchived }: { g: Group; onClose: () => void; onSaved: () => void; onArchived: () => void }) {
  const [name, setName] = useState(g.name)
  const [colour, setColour] = useState(g.colour)
  const [description, setDescription] = useState(g.description ?? '')
  async function save(e: React.FormEvent) { e.preventDefault(); await supabase.from('groups').update({ name, colour, description: description.trim() || null }).eq('id', g.id); onSaved(); onClose() }
  async function archive() { if (confirm(`Archive ${g.name}? Members won't see it any more.`)) { await supabase.from('groups').update({ archived: true }).eq('id', g.id); onArchived() } }
  return (
    <Modal title="Group settings" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field">Name<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">About this group<textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What it's for, and how you'd like members to use it" /></label>
        <ColourPick value={colour} onChange={setColour} />
        <div className="small muted">{KIND_LABEL[g.kind]}</div>
        <button className="btn">Save</button>
        <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={archive}>Archive group</button>
      </form>
    </Modal>
  )
}

function ColourPick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="field" style={{ fontWeight: 600, fontSize: 15 }}>Colour
      <div className="row" style={{ gap: 8, marginTop: 6 }}>{Object.entries(GROUP_COLOURS).map(([k, c]) => <button type="button" key={k} aria-label={k} aria-pressed={value === k} onClick={() => onChange(k)} style={{ width: 32, height: 32, borderRadius: 10, border: 0, background: c, cursor: 'pointer', outline: value === k ? '2px solid var(--ink)' : 'none', outlineOffset: 2 }} />)}</div>
    </div>
  )
}

export function NewGroup({ onClose }: { onClose: () => void }) {
  const nav = useNavigate()
  const [f, setF] = useState({ name: '', kind: 'group' as Group['kind'], colour: 'plum' })
  const [err, setErr] = useState('')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const { data, error } = await supabase.from('groups').insert(f).select().single()
    if (error) { setErr(error.message); return }
    window.dispatchEvent(new Event('groups-changed')); onClose(); nav(`/groups/${data.id}`)
  }
  return (
    <Modal title="New group" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field">Name<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. 30 Day Reset · January" /></label>
        <div className="field" style={{ fontWeight: 600, fontSize: 15 }}>Who's in it
          <div className="stack" style={{ gap: 6, marginTop: 6, fontWeight: 400 }}>
            {(Object.keys(KIND_LABEL) as Group['kind'][]).map((k) => (
              <label key={k} className="row" style={{ gap: 10 }}><input type="radio" name="kind" checked={f.kind === k} onChange={() => setF({ ...f, kind: k })} style={{ width: 18, height: 18 }} />
                <span><b>{{ group: 'A group', community: 'Community', announcements: 'Announcements' }[k]}</b><span className="small muted"> · {KIND_LABEL[k]}</span></span></label>
            ))}
          </div>
        </div>
        <ColourPick value={f.colour} onChange={(colour) => setF({ ...f, colour })} />
        {err && <div className="error">{err}</div>}
        <button className="btn">Create group</button>
      </form>
    </Modal>
  )
}
