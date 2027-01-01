import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import ProtocolViewer from '../components/ProtocolViewer'
import { hasContent } from '../components/ProtocolDoc'
import { useAuth } from '../lib/auth'
import { viewAs } from '../lib/viewAs'
import { useLoad } from '../lib/data'
import type { Protocol } from '../lib/types'
import { isoDay, nice } from '../lib/dates'
import { blockInfo, dayOf, focusOf, todayItems, type PBlock } from '../lib/protocol'
import { Empty, Icon, Loading } from '../components/ui'
import { LearnRows } from '../components/Resources'
import LabsView from './LabsView'

export default function ProtocolsPage() {
  const { profile } = useAuth()
  const [view, setView] = useState<Protocol | null>(null)
  const [tab, setTab] = useState('Protocols')
  const { data } = useLoad(async () => {
    const { data } = await supabase.from('protocols').select('*').eq('client_id', profile!.id).order('created_at', { ascending: false })
    // Newest first, and never a draft (the database hides drafts too).
    return ((data ?? []) as Protocol[]).filter((p) => p.status !== 'draft').sort((a, b) => b.created_at.localeCompare(a.created_at))
  })
  if (!data) return <Loading />
  const [cur, ...past] = data
  const phaseNo = (p: Protocol) => data.length - data.indexOf(p)
  return (
    <>
      <div><p className="kicker">Your library</p><h1 style={{ fontSize: 30, marginTop: 6 }}>{tab === 'Labs' ? 'Your lab results' : tab}</h1></div>
      <div className="chips" role="tablist">{['Protocols', 'Labs', 'Learn'].map((t) => <button key={t} role="tab" aria-selected={tab === t} className={`chip ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === 'Labs' ? <LabsView clientId={profile!.id} /> : tab === 'Learn' ? <LearnRows /> : <>
        {!cur ? <div className="card"><Empty>Your first protocol will show up here.</Empty></div>
          : cur.blocks ? <BuiltProtocol p={cur} phase={phaseNo(cur)} clientId={profile!.id} onPdf={() => setView(cur)} />
          : (
            <div className="proto-hero">
              <div className="proto-k">Current</div>
              <div className="proto-title">{cur.title}</div>
              <div className="small">From Sammie · {nice(cur.created_at, { day: 'numeric', month: 'long' })}{cur.ends_on ? ` · until ${nice(cur.ends_on, { day: 'numeric', month: 'long' })}` : ''}</div>
              {cur.notes && <p style={{ margin: '10px 0 0', whiteSpace: 'pre-wrap' }}>{cur.notes}</p>}
              {cur.file_path && <button className="btn proto-btn" onClick={() => setView(cur)}>Open</button>}
            </div>
          )}
        {past.length > 0 && (
          <div className="card tight">
            <h2 style={{ marginBottom: 6 }}>Past phases</h2>
            {past.map((p) => p.blocks
              ? <Link key={p.id} className="item" to={`/protocol/${p.id}`}><span style={{ flex: 1 }}><b style={{ fontWeight: 600 }}>Phase {phaseNo(p)}: {p.title}</b>{p.length_label && <span className="small muted" style={{ display: 'block' }}>{p.length_label}</span>}</span><span className="small" style={{ color: 'var(--berry)', fontWeight: 600 }}>View</span></Link>
              : <button key={p.id} className="item" onClick={() => setView(p)} disabled={!p.file_path}><span style={{ flex: 1 }}>{p.title}</span><span className="small muted">{nice(p.created_at)}</span></button>)}
          </div>
        )}
      </>}
      {view && <ProtocolViewer p={view} onClose={() => setView(null)} />}
    </>
  )
}

function BuiltProtocol({ p, phase, clientId, onPdf }: { p: Protocol; phase: number; clientId: string; onPdf: () => void }) {
  const nav = useNavigate()
  const blocks = (p.blocks ?? []).filter(hasContent)
  const today = isoDay(new Date())
  const groups = todayItems(blocks)
  const total = groups.reduce((n, g) => n + g.items.length, 0)
  const targets = blocks.find((b) => b.k === 'targets')?.cards?.filter((x) => x.t || x.v) ?? []
  const dayKey = `daytype:${p.id}:${today}`
  const [dayType, setDayType] = useState(() => Number(localStorage.getItem(dayKey) ?? 0))
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const { data: ticks, reload } = useLoad(async () => {
    const { data } = await supabase.from('protocol_ticks').select('item').eq('protocol_id', p.id).eq('day', today)
    return new Set(((data ?? []) as { item: string }[]).map((x) => x.item))
  }, [p.id, today])
  const [busy, setBusy] = useState('')
  async function tick(key: string) {
    if (!ticks || busy) return
    setBusy(key)
    if (ticks.has(key)) await supabase.from('protocol_ticks').delete().match({ client_id: clientId, protocol_id: p.id, day: today, item: key })
    else await supabase.from('protocol_ticks').insert({ client_id: clientId, protocol_id: p.id, day: today, item: key })
    reload(); setBusy('')
  }
  const day = dayOf(p.starts_on, p.created_at)
  const span = p.ends_on ? dayOf(p.starts_on, p.created_at) + Math.round((new Date(p.ends_on + 'T00:00:00').getTime() - new Date(today + 'T00:00:00').getTime()) / 86400000) - 1 : 0
  const focus = focusOf(blocks)
  const more = blocks.filter((b) => !['focus', 'targets'].includes(b.k) && !(b.k === 'found' || b.k === 'habits'))
  const done = ticks ? groups.reduce((n, g) => n + g.items.filter((i) => ticks.has(i.key)).length, 0) : 0

  return (
    <>
      <div className="proto-hero">
        <div className="proto-k">Phase {phase} · current</div>
        <div className="proto-title">{p.title}</div>
        <div className="small">{day >= 1 ? `Day ${day}${span > 0 ? ` of ${span}` : ''}` : `Starts ${nice(p.starts_on!, { day: 'numeric', month: 'long' })}`}{p.length_label ? ` · ${p.length_label}` : ''} · from Sammie</div>
        {span > 0 && day >= 1 && <div className="proto-bar"><i style={{ width: `${Math.min(100, Math.round((day / span) * 100))}%` }} /></div>}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {p.file_path && <button className="btn proto-btn" onClick={onPdf}>Open your PDF</button>}
          <Link className="btn proto-btn" to={`/protocol/${p.id}`}>{p.file_path ? 'Phase summary' : 'Download PDF'}</Link>
        </div>
      </div>

      {(total > 0 || targets.length > 0) && (
        <div className="card tight stack" style={{ gap: 10 }}>
          <div className="between"><h2>Today</h2>{total > 0 && <span className="small muted">{done} of {total} done</span>}</div>
          {targets.length > 1 && <>
            <div className="small muted">What kind of day is it?</div>
            <div className="proto-days">{targets.map((t, i) => <button key={i} className={dayType === i ? 'on' : ''} onClick={() => { setDayType(i); if (!viewAs) localStorage.setItem(dayKey, String(i)) }}>{(t.t || `Day ${i + 1}`).split('·')[0].trim()}</button>)}</div>
          </>}
          {targets.length > 0 && <div className="small">{targets[Math.min(dayType, targets.length - 1)].v}</div>}
          {groups.map((g) => (
            <div key={g.when}>
              <div className="proto-when">{g.when}</div>
              {g.items.map((it) => {
                const on = !!ticks?.has(it.key)
                return (
                  <button key={it.key} className={`proto-tick ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => tick(it.key)} disabled={!ticks}>
                    <span className="box">{on && <Icon name="check" size={16} />}</span><span>{it.label}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}

      {focus.length > 0 && (
        <div className="card tight">
          <h2>Your focus this phase</h2>
          <ol className="proto-focus">{focus.map((f, i) => <li key={i}>{f}</li>)}</ol>
        </div>
      )}

      {more.length > 0 && (
        <div className="card tight" style={{ paddingTop: 4, paddingBottom: 4 }}>
          {more.map((b) => (
            <div key={b.id} className="proto-acc">
              <button onClick={() => setOpen({ ...open, [b.id]: !open[b.id] })} aria-expanded={!!open[b.id]}>{b.k === 'supps' ? 'Supplements and why' : blockInfo(b.k).label}<Icon name={open[b.id] ? 'up' : 'down'} size={18} /></button>
              {open[b.id] && <div className="stack" style={{ gap: 10, paddingBottom: 14 }}>{b.pdf && <div className="row" style={{ gap: 10, flexWrap: 'wrap', justifyContent: 'space-between' }}><span>Please see your PDF from Sammie for this.</span>{p.file_path && <button className="btn sm" onClick={onPdf}>Open your PDF</button>}</div>}<Detail b={b} />{b.k === 'meals' && <button className="btn" onClick={() => nav('/food/plan')}>Plan my meals in Food</button>}</div>}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Detail({ b }: { b: PBlock }) {
  if (b.k === 'supps') return <>{(b.supps ?? []).filter((s) => s.name.trim()).map((s, i) => (
    <div key={i}><b style={{ fontWeight: 600 }}>{s.name}</b><div className="small">{s.how}{s.link && /^https:\/\//i.test(s.link) && <> <a href={s.link} target="_blank" rel="noreferrer">View product</a></>}</div></div>
  ))}</>
  if (b.k === 'meals') return <>{(b.meals ?? []).filter((m) => m.o1.title || m.o2?.title).map((m, i) => (
    <div key={i}><b style={{ fontWeight: 600 }}>{i + 1}. {m.name}</b>
      <div className="small">{m.o1.title}{m.o2?.title ? `, or ${m.o2.title}` : ''}</div>
      {m.note && <div className="small muted">{m.note}</div>}
    </div>
  ))}</>
  return <>{(b.cards ?? []).filter((x) => x.t || x.v).map((x, i) => <div key={i}>{x.t && <b style={{ fontWeight: 600 }}>{x.t}</b>}<div className="small" style={{ whiteSpace: 'pre-wrap' }}>{x.v}</div></div>)}</>
}
