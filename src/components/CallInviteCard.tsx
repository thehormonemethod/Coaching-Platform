import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { callTime, type Call, type CallInvite } from '../lib/booking'

export interface InviteState { invite: CallInvite; call: Call | null }

/** Call invites in this chat, by the message each one was sent with. */
export function useCallInvites(clientId: string, messages: number) {
  const [map, setMap] = useState<Record<string, InviteState>>({})
  useEffect(() => {
    let live = true
    const load = async () => {
      const [{ data: invites }, { data: calls }] = await Promise.all([
        supabase.from('call_invites').select('id, client_id, message_id, status, created_at').eq('client_id', clientId),
        supabase.from('calls').select('*').eq('client_id', clientId).eq('status', 'booked'),
      ])
      if (live && invites) setMap(Object.fromEntries((invites as CallInvite[]).filter((i) => i.message_id).map((i) => [i.message_id!, { invite: i, call: ((calls ?? []) as Call[]).find((c) => c.invite_id === i.id) ?? null }])))
    }
    load()
    const t = setTimeout(load, 2500) // a new invite is linked to its message a moment after the message lands
    const seen = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', seen)
    return () => { live = false; clearTimeout(t); document.removeEventListener('visibilitychange', seen) }
  }, [clientId, messages])
  return map
}

/** What sits under the words of an invite: a button for her, and how it's going for Sammie. */
export function CallInviteCard({ state: { invite, call }, mine }: { state: InviteState; mine: boolean }) {
  if (call) return <Link className="call-card" to={mine ? '/calendar' : `/call/${invite.id}`}><span>Booked in</span><b>{callTime(call.starts_at)}</b></Link>
  if (invite.status === 'closed') return <div className="call-card"><span>This invite has closed</span></div>
  return mine ? <div className="call-card"><span>Waiting for her to pick a time</span></div> : <Link className="btn block" style={{ marginTop: 12 }} to={`/call/${invite.id}`}>Pick a time</Link>
}
