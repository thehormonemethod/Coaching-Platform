import { useMemo, useState } from 'react'
import { supabase, signedUrl } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { PANELS, fmt, seriesOf, type LabNote, type LabResult, type LabTest } from '../lib/labs'
import { InRangeRing, MarkerCard, longDate, watchList } from '../components/Labs'
import { Empty, Icon, Loading } from '../components/ui'

/** Her lab results: Sammie's summary, how many are in range, and a card per marker. */
export default function LabsView({ clientId }: { clientId: string }) {
  const { data } = useLoad(async () => {
    const { data: t } = await supabase.from('lab_tests').select('*').eq('client_id', clientId).eq('shared', true).order('tested_on')
    const tests = (t ?? []) as LabTest[]
    const [{ data: r }, { data: n }] = await Promise.all([
      tests.length ? supabase.from('lab_results').select('*').in('test_id', tests.map((x) => x.id)) : Promise.resolve({ data: [] }),
      supabase.from('lab_notes').select('*').eq('client_id', clientId),
    ])
    return { tests, results: (r ?? []) as LabResult[], notes: (n ?? []) as LabNote[] }
  }, [clientId])
  const [panel, setPanel] = useState('All')
  const [open, setOpen] = useState<string | null>(null)
  const series = useMemo(() => (data ? seriesOf(data.tests, data.results) : []), [data])
  if (!data) return <Loading />
  if (!series.length) return <div className="card"><Empty>When Sammie adds your blood test results, they'll show here so you can see how they change over time.</Empty></div>
  const latest = data.tests[data.tests.length - 1]
  const watch = watchList(series)
  const panels = ['All', ...PANELS.filter((p) => series.some((s) => s.panel === p))]
  async function pdf(t: LabTest) { const u = await signedUrl('labs', t.pdf_path!); if (u) window.open(u, '_blank') }
  return (
    <div className="stack" style={{ gap: 14 }}>
      {latest.summary && <div className="card" style={{ background: 'var(--plum)', color: '#fff', border: 0 }}>
        <div className="kicker" style={{ color: 'var(--pink)' }}>From Sammie · {longDate(latest.tested_on)}</div>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 22, lineHeight: 1.25, marginTop: 8, whiteSpace: 'pre-wrap' }}>{latest.summary}</div>
      </div>}
      <div className="card tight row" style={{ gap: 14 }}>
        <InRangeRing series={series} />
        <div><b style={{ fontWeight: 600 }}>{series.length - watch.length} of {series.length} in range</b><div className="small muted">Tested {longDate(latest.tested_on)}. Tap any result to see how it's changed.</div></div>
      </div>
      <div className="chips" role="tablist" style={{ flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none' }}>{panels.map((p) => <button key={p} role="tab" aria-selected={panel === p} className={`chip ${panel === p ? 'on' : ''}`} style={{ flex: 'none' }} onClick={() => setPanel(p)}>{p}</button>)}</div>
      {series.filter((s) => panel === 'All' || s.panel === panel).map((s) => {
        const note = data.notes.find((n) => n.marker === s.marker)?.note
        return (
          <div key={s.marker}>
            <MarkerCard s={s} active={open === s.marker} onOpen={() => setOpen(open === s.marker ? null : s.marker)} />
            {open === s.marker && <div className="soft stack" style={{ gap: 8, marginTop: -8, borderTopLeftRadius: 0, borderTopRightRadius: 0 }}>
              {note && <div><b style={{ fontWeight: 600 }}>Sammie:</b> {note}</div>}
              <div className="row small" style={{ gap: 14, flexWrap: 'wrap' }}>{[...s.points].reverse().map((p) => <span key={p.day}><span className="muted">{longDate(p.day)}:</span> <b>{fmt(p.value)}</b> {s.unit}</span>)}</div>
            </div>}
          </div>
        )
      })}
      {data.tests.some((t) => t.pdf_path) && <div className="card tight list">
        {[...data.tests].reverse().filter((t) => t.pdf_path).map((t) => <button key={t.id} className="item" onClick={() => pdf(t)}><Icon name="doc" size={18} /><span style={{ flex: 1 }}>Report from {longDate(t.tested_on)}{t.lab ? ` · ${t.lab}` : ''}</span><span className="small muted">Open</span></button>)}
      </div>}
      <div className="small muted" style={{ textAlign: 'center' }}>Ranges are a guide and vary between labs. Talk to your GP about any result that worries you.</div>
    </div>
  )
}
