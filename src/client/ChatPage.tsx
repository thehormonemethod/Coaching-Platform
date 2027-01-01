import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import Chat from '../components/Chat'
import { viewAs } from '../lib/viewAs'
import { GroupView, type Group } from '../components/GroupView'

export default function ChatPage() {
  const { profile } = useAuth()
  const { data: groups } = useLoad(async () => {
    const { data } = await supabase.from('groups').select('*').eq('archived', false).order('created_at')
    const all = (data ?? []) as Group[]
    if (!viewAs) return all
    // The coach can read all her groups; a client only sees the ones she's been added to.
    const { data: mine } = await supabase.from('group_members').select('group_id').eq('client_id', viewAs)
    const ids = new Set((mine ?? []).map((r) => r.group_id as string))
    return all.filter((x) => x.kind !== 'group' || ids.has(x.id))
  })
  const [sel, setSel] = useState('')
  const g = groups?.find((x) => x.id === sel)
  return (
    <>
      {groups && groups.length > 0 && (
        <div className="chips" role="tablist" aria-label="Chats" style={{ flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none' }}>
          <button role="tab" aria-selected={!g} className={`chip ${!g ? 'on' : ''}`} style={{ flex: 'none' }} onClick={() => setSel('')}>Sammie</button>
          {groups.map((x) => <button key={x.id} role="tab" aria-selected={sel === x.id} className={`chip ${sel === x.id ? 'on' : ''}`} style={{ flex: 'none' }} onClick={() => setSel(x.id)}>{x.name}</button>)}
        </div>
      )}
      {!g && <h1 style={{ fontSize: 30 }}>Sammie</h1>}
      {g ? <GroupView key={g.id} g={g} meId={profile!.id} isCoach={false} compact /> : <Chat clientId={profile!.id} meId={profile!.id} placeholder="Message Sammie" />}
    </>
  )
}
