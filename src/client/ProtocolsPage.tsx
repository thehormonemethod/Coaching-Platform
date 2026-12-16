import { useState } from 'react'
import { supabase } from '../lib/supabase'
import ProtocolViewer from '../components/ProtocolViewer'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import type { Protocol } from '../lib/types'
import { nice } from '../lib/dates'
import { Empty, Loading } from '../components/ui'

export default function ProtocolsPage() {
  const { profile } = useAuth()
  const [view, setView] = useState<Protocol | null>(null)
  const open = (p: Protocol) => setView(p)
  const { data } = useLoad(async () => {
    const { data } = await supabase.from('protocols').select('*').eq('client_id', profile!.id).order('created_at', { ascending: false })
    return (data ?? []) as Protocol[]
  })
  if (!data) return <Loading />
  const [cur, ...past] = data
  return (
    <>
      <div><p className="kicker">Your plan</p><h1 style={{ fontSize: 30, marginTop: 6 }}>Protocols</h1></div>
      {!cur ? <div className="card"><Empty>Your first protocol will show up here.</Empty></div> : (
        <div style={{ background: 'var(--chocolate)', color: 'var(--cream)', borderRadius: 'var(--r)', padding: 18 }}>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.2em', textTransform: 'uppercase', color: 'var(--beige)' }}>Current</div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 22, margin: '6px 0', color: 'var(--cream)' }}>{cur.title}</div>
          <div className="small">From Sammie · {nice(cur.created_at, { day: 'numeric', month: 'long' })}{cur.ends_on ? ` · until ${nice(cur.ends_on, { day: 'numeric', month: 'long' })}` : ''}</div>
          {cur.notes && <p style={{ margin: '10px 0 0', whiteSpace: 'pre-wrap' }}>{cur.notes}</p>}
          {cur.file_path && <button className="btn" style={{ background: 'var(--cream)', color: 'var(--chocolate)', marginTop: 14 }} onClick={() => open(cur)}>Open</button>}
        </div>
      )}
      {past.length > 0 && (
        <div className="card tight">
          <h2 style={{ marginBottom: 6 }}>Past protocols</h2>
          {past.map((p) => (
            <button key={p.id} className="item" onClick={() => open(p)} disabled={!p.file_path}>
              <span style={{ flex: 1 }}>{p.title}</span><span className="small muted">{nice(p.created_at)}</span>
            </button>
          ))}
        </div>
      )}
      {view && <ProtocolViewer p={view} onClose={() => setView(null)} />}
    </>
  )
}
