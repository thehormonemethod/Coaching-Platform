import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import type { Protocol } from '../lib/types'
import { viewAs } from '../lib/viewAs'
import ProtocolDoc from '../components/ProtocolDoc'
import { Loading } from '../components/ui'

/** A clean page for one protocol. "Save as PDF" uses the browser's print, so it keeps the exact branded look. */
export default function ProtocolPrint() {
  const { id } = useParams()
  const nav = useNavigate()
  const { data } = useLoad(async () => {
    const { data: p } = await supabase.from('protocols').select('*').eq('id', id!).maybeSingle()
    if (!p) return { p: null as Protocol | null, name: '', phase: 0 }
    const proto = p as Protocol
    const [{ data: who }, { data: all }] = await Promise.all([
      supabase.from('profiles').select('full_name').eq('id', proto.client_id).maybeSingle(),
      supabase.from('protocols').select('id').eq('client_id', proto.client_id).in('status', viewAs ? ['live'] : ['live', 'draft']).order('created_at', { ascending: true }),
    ])
    return { p: proto as Protocol | null, name: (who?.full_name as string) ?? '', phase: ((all ?? []) as { id: string }[]).findIndex((x) => x.id === proto.id) + 1 }
  }, [id])
  useEffect(() => { if (data?.p) document.title = `${data.p.title} Protocol · The Hormone Method` }, [data])
  if (data === null) return <div className="center-page"><Loading /></div>
  if (!data.p || !data.p.blocks) return <div className="center-page"><div className="card stack" style={{ maxWidth: 420 }}><h2>We couldn't find that protocol</h2><button className="btn" onClick={() => nav('/')}>Back to the app</button></div></div>
  return (
    <div className="print-page">
      <div className="print-bar">
        <button className="btn ghost" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))}>Back</button>
        <button className="btn" onClick={() => window.print()}>Save as PDF</button>
      </div>
      <ProtocolDoc p={data.p!} clientName={data.name} phase={data.phase || undefined} />
    </div>
  )
}
