import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import Chat from '../components/Chat'
import { GroupView, type Group } from '../components/GroupView'

export default function ChatPage() {
  const { profile } = useAuth()
  const { data: groups } = useLoad(async () => {
    const { data } = await supabase.from('groups').select('*').eq('archived', false).order('created_at')
    return (data ?? []) as Group[]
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
      <h1 style={{ fontSize: 30 }}>{g ? g.name : 'Sammie'}</h1>
      {g ? <GroupView key={g.id} g={g} meId={profile!.id} isCoach={false} compact /> : <Chat clientId={profile!.id} meId={profile!.id} placeholder="Message Sammie" />}
    </>
  )
}
