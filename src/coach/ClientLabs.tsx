import { useMemo, useState } from 'react'
import { supabase, signedUrl, upload } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { isoDay } from '../lib/dates'
import type { Profile } from '../lib/types'
import { DUTCH_PANELS, MARKERS, PANELS, STANDARD_PANELS, fmt, isDutchPanel, markerDef, type LabKind, seriesOf, type LabNote, type LabResult, type LabTest } from '../lib/labs'
import { InRangeRing, MarkerCard, MarkerChart, longDate, shortDate, watchList } from '../components/Labs'
import { Empty, Icon, Loading } from '../components/ui'

async function loadLabs(clientId: string) {
  const { data: t } = await supabase.from('lab_tests').select('*').eq('client_id', clientId).order('tested_on')
  const tests = (t ?? []) as LabTest[]
  const [{ data: r }, { data: n }] = await Promise.all([
    tests.length ? supabase.from('lab_results').select('*').in('test_id', tests.map((x) => x.id)) : Promise.resolve({ data: [] }),
    supabase.from('lab_notes').select('*').eq('client_id', clientId),
  ])
  return { tests, results: (r ?? []) as LabResult[], notes: (n ?? []) as LabNote[] }
}

export default function ClientLabs({ c }: { c: Profile }) {
  const { data, reload } = useLoad(() => loadLabs(c.id), [c.id])
  const [panel, setPanel] = useState('All')
  const [sel, setSel] = useState<string | null>(null)
  const [editing, setEditing] = useState<LabTest | 'new' | null>(null)
  const [showTests, setShowTests] = useState(false)
  const series = useMemo(() => (data ? seriesOf(data.tests, data.results) : []), [data])
  if (!data) return <Loading />
  const latest = data.tests[data.tests.length - 1]
  const panels = ['All', ...PANELS.filter((p) => series.some((s) => s.panel === p))]
  const shown = series.filter((s) => panel === 'All' || s.panel === panel)
  const watch = watchList(series)
  const selS = series.find((s) => s.marker === sel)
  const movers = series.filter((s) => s.points.length > 1).map((s) => {
    const a = s.points[s.points.length - 2].value, b = s.points[s.points.length - 1].value
    return { s, ch: b - a, rel: Math.abs(b - a) / (Math.abs(a) || 1) }
  }).sort((x, y) => y.rel - x.rel).slice(0, 4)
  const prevDay = data.tests.length > 1 ? data.tests[data.tests.length - 2].tested_on : null

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div><h2>Lab results</h2><div className="small muted">{data.tests.length ? `${data.tests.length} test${data.tests.length === 1 ? '' : 's'} · last tested ${longDate(latest.tested_on)}${latest.shared ? ` · shared with ${c.full_name.split(' ')[0]}` : ' · not shared yet'}` : 'No results yet'}</div></div>
        <div className="row" style={{ gap: 8 }}>
          {data.tests.length > 0 && <button className="btn ghost sm" onClick={() => setShowTests(!showTests)}>{showTests ? 'Hide tests' : `Tests and PDFs (${data.tests.length})`}</button>}
          <button className="btn sm" onClick={() => setEditing('new')}>+ Add results</button>
        </div>
      </div>

      {showTests && <TestList tests={data.tests} results={data.results} onEdit={setEditing} onChanged={reload} />}

      {series.length === 0 ? <div className="card"><Empty>Drop in her first lab report with + Add results. You'll see each marker, whether it's in range and how it changes over time.</Empty></div> : <>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 16 }}>
          <div className="card" style={{ background: 'var(--plum)', color: '#fff', border: 0 }}>
            <div className="kicker" style={{ color: 'var(--pink)' }}>Your summary for her</div>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 22, lineHeight: 1.25, marginTop: 10, whiteSpace: 'pre-wrap' }}>{latest.summary || 'No summary yet.'}</div>
            <button className="linkbtn small" style={{ color: 'var(--pink)', marginTop: 10, alignSelf: 'flex-start', padding: 0 }} onClick={() => setEditing(latest)}>{latest.summary ? 'Edit' : 'Write one'}</button>
          </div>
          <div className="card row" style={{ gap: 14 }}>
            <InRangeRing series={series} />
            <div><b style={{ fontWeight: 600 }}>Markers in range</b><div className="small muted">{series.length - watch.length} of {series.length}{watch.length ? `. To watch: ${watch.map((s) => s.marker).join(', ')}` : '. All looking good'}</div></div>
          </div>
          {movers.length > 0 && <div className="card tight">
            <b style={{ fontWeight: 600 }}>Since {shortDate(prevDay!)}</b>
            {movers.map(({ s, ch }) => <div key={s.marker} className="between small" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}><span className="muted">{s.marker}</span><b>{ch > 0 ? '+' : ''}{fmt(ch)} {s.unit}</b></div>)}
          </div>}
        </div>

        <div className="chips" role="tablist">{panels.map((p) => <button key={p} role="tab" aria-selected={panel === p} className={`chip ${panel === p ? 'on' : ''}`} onClick={() => setPanel(p)}>{p}</button>)}</div>

        {selS && <MarkerDetail key={selS.marker} s={selS} clientId={c.id} note={data.notes.find((n) => n.marker === selS.marker)?.note ?? ''} onClose={() => setSel(null)} onSaved={reload} />}

        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))', gap: 14 }}>
          {shown.map((s) => <MarkerCard key={s.marker} s={s} active={sel === s.marker} onOpen={() => setSel(sel === s.marker ? null : s.marker)} />)}
        </div>
      </>}

      {editing && <AddResults c={c} test={editing === 'new' ? null : editing} results={editing === 'new' ? [] : data.results.filter((r) => r.test_id === editing.id)} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
    </div>
  )
}

function MarkerDetail({ s, clientId, note, onClose, onSaved }: { s: ReturnType<typeof seriesOf>[number]; clientId: string; note: string; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState(note)
  const [saved, setSaved] = useState(false)
  async function save() {
    if (text.trim()) await supabase.from('lab_notes').upsert({ client_id: clientId, marker: s.marker, note: text.trim(), updated_at: new Date().toISOString() })
    else await supabase.from('lab_notes').delete().eq('client_id', clientId).eq('marker', s.marker)
    setSaved(true); onSaved()
  }
  return (
    <div className="card">
      <div className="between"><div><div className="kicker">{s.panel}</div><h2 style={{ fontSize: 28, marginTop: 4 }}>{s.marker}</h2></div><button className="btn ghost sm" onClick={onClose}>Close</button></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', marginTop: 12 }}>
        <div style={{ gridColumn: 'span 2', minWidth: 0 }}><MarkerChart s={s} /></div>
        <div className="stack" style={{ gap: 8 }}>
          {[...s.points].reverse().map((p) => <div key={p.day} className="between small" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 6 }}><span className="muted">{longDate(p.day)}</span><b>{fmt(p.value)} {s.unit}</b></div>)}
          <div className="small muted">Green band: {s.lo != null && s.hi != null ? `usual ${fmt(s.lo)} to ${fmt(s.hi)} ${s.unit}` : 'usual range'}</div>
          <label className="field small">Your note for her
            <textarea rows={3} value={text} onChange={(e) => { setText(e.target.value); setSaved(false) }} placeholder="e.g. Still on the low side. Aim for 70 plus." />
          </label>
          <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={save} disabled={text === note && !saved}>{saved ? 'Saved' : 'Save note'}</button>
        </div>
      </div>
    </div>
  )
}

function TestList({ tests, results, onEdit, onChanged }: { tests: LabTest[]; results: LabResult[]; onEdit: (t: LabTest) => void; onChanged: () => void }) {
  async function open(t: LabTest) { const u = await signedUrl('labs', t.pdf_path!); if (u) window.open(u, '_blank') }
  async function del(t: LabTest) {
    if (!confirm(`Delete the ${longDate(t.tested_on)} results? This can't be undone.`)) return
    if (t.pdf_path) await supabase.storage.from('labs').remove([t.pdf_path])
    await supabase.from('lab_tests').delete().eq('id', t.id)
    onChanged()
  }
  async function share(t: LabTest) { await supabase.from('lab_tests').update({ shared: !t.shared }).eq('id', t.id); onChanged() }
  return (
    <div className="card tight list">
      {[...tests].reverse().map((t) => (
        <div key={t.id} className="item" style={{ gap: 10, flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 180 }}><b style={{ fontWeight: 600 }}>{longDate(t.tested_on)}</b>{t.lab ? ` · ${t.lab}` : ''}<br /><span className="small muted">{results.filter((r) => r.test_id === t.id).length} markers · {t.shared ? 'She can see these' : 'Only you can see these'}</span></span>
          {t.pdf_path && <button className="btn ghost sm" onClick={() => open(t)}><Icon name="doc" size={16} /> PDF</button>}
          <button className="btn ghost sm" onClick={() => share(t)}>{t.shared ? 'Hide from her' : 'Share with her'}</button>
          <button className="btn ghost sm" onClick={() => onEdit(t)}>Edit</button>
          <button className="iconbtn" aria-label="Delete these results" onClick={() => del(t)}><Icon name="trash" size={18} /></button>
        </div>
      ))}
    </div>
  )
}

type Row = { marker: string; panel: string; unit: string; value: string; lo: string; hi: string }
const toRow = (r: LabResult): Row => ({ marker: r.marker, panel: r.panel, unit: r.unit ?? '', value: String(r.value), lo: r.lo == null ? '' : String(r.lo), hi: r.hi == null ? '' : String(r.hi) })
const blank = (): Row => ({ marker: '', panel: 'Other', unit: '', value: '', lo: '', hi: '' })
const s0 = (n: number | null) => (n == null ? '' : String(n))
const defRow = (d: { name: string; panel: string; unit: string; lo: number | null; hi: number | null }): Row => ({ marker: d.name, panel: d.panel, unit: d.unit, value: '', lo: s0(d.lo), hi: s0(d.hi) })
const short = (p: string) => p.replace('DUTCH · ', '')
/** A number from a result box. "<DL" (below detection) counts as 0, and "<0.05" as 0.05. */
const num = (raw: string) => {
  const s = raw.trim().replace(',', '.')
  if (/^<\s*dl$/i.test(s)) return 0
  const t = s.replace(/^[<>]\s*/, '')
  return t === '' || isNaN(Number(t)) ? null : Number(t)
}

function AddResults({ c, test, results, onClose, onSaved }: { c: Profile; test: LabTest | null; results: LabResult[]; onClose: () => void; onSaved: () => void }) {
  const [day, setDay] = useState(test?.tested_on ?? isoDay())
  const [lab, setLab] = useState(test?.lab ?? '')
  const [summary, setSummary] = useState(test?.summary ?? '')
  const [shared, setShared] = useState(test?.shared ?? true)
  const [file, setFile] = useState<File | null>(null)
  const [rows, setRows] = useState<Row[]>(results.length ? results.map(toRow) : [blank(), blank(), blank()])
  const [kind, setKind] = useState<LabKind>(results.some((r) => isDutchPanel(r.panel)) ? 'dutch' : 'standard')
  const kindMarkers = MARKERS.filter((m) => isDutchPanel(m.panel) === (kind === 'dutch'))
  function pickKind(k: LabKind) {
    setKind(k)
    // A fresh DUTCH test starts with every marker listed, ready to fill in.
    if (k === 'dutch' && !rows.some((r) => r.marker.trim() || r.value.trim())) setRows(MARKERS.filter((m) => isDutchPanel(m.panel)).map(defRow))
    if (k === 'standard' && !rows.some((r) => r.value.trim())) setRows([blank(), blank(), blank()])
  }
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (i: number, p: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)))
  function pickMarker(i: number, name: string) {
    const d = markerDef(name)
    set(i, d ? { ...defRow(d), value: rows[i].value } : { marker: name })
  }
  function addPanel(p: string) {
    const have = new Set(rows.map((r) => r.marker.toLowerCase()))
    const add = MARKERS.filter((m) => m.panel === p && !have.has(m.name.toLowerCase())).map(defRow)
    setRows((rs) => [...rs.filter((r) => r.marker || r.value), ...add])
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    const filled = rows.filter((r) => r.marker.trim() && num(r.value) != null)
    const half = rows.filter((r) => (r.marker.trim() && num(r.value) == null && r.value.trim()) || (!r.marker.trim() && r.value.trim()))
    if (half.length) { setErr('Some rows need both a marker name and a number.'); return }
    if (!filled.length) { setErr('Add at least one result.'); return }
    const names = filled.map((r) => r.marker.trim().toLowerCase())
    if (new Set(names).size !== names.length) { setErr('A marker is listed twice. Keep one of each.'); return }
    setBusy(true)
    try {
      let pdf_path = test?.pdf_path ?? null
      if (file) {
        const newPath = await upload('labs', c.id, file)
        if (pdf_path) await supabase.storage.from('labs').remove([pdf_path])
        pdf_path = newPath
      }
      const row = { client_id: c.id, tested_on: day, lab: lab.trim() || null, summary: summary.trim() || null, shared, pdf_path }
      let id = test?.id
      if (id) { const { error } = await supabase.from('lab_tests').update(row).eq('id', id); if (error) throw error }
      else { const { data, error } = await supabase.from('lab_tests').insert(row).select().single(); if (error) throw error; id = data.id }
      await supabase.from('lab_results').delete().eq('test_id', id!)
      const { error } = await supabase.from('lab_results').insert(filled.map((r) => ({ test_id: id, marker: r.marker.trim(), panel: r.panel || 'Other', unit: r.unit.trim() || null, value: num(r.value), lo: num(r.lo), hi: num(r.hi) })))
      if (error) throw error
      onSaved()
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  return (
    <div className="panel-back" onClick={onClose}>
      <form className="panel" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} onSubmit={save} aria-label="Add lab results" style={{ width: 'min(760px, 100%)' }}>
        <div className="between"><h1 style={{ fontSize: 30 }}>{test ? 'Edit lab results' : 'Add lab results'}</h1><button type="button" className="iconbtn" aria-label="Close" onClick={onClose}><Icon name="x" /></button></div>
        <div className="panel-body stack" style={{ gap: 16 }}>
          <label className="soft" style={{ display: 'block', border: '1.5px dashed var(--pink)', textAlign: 'center', cursor: 'pointer', padding: 18 }}>
            <input type="file" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} style={{ display: 'none' }} />
            <b style={{ fontWeight: 600 }}>{file ? file.name : test?.pdf_path ? 'Replace the PDF' : 'Drop in the lab PDF'}</b>
            <div className="small muted">{file ? 'Ready to save' : 'Kept with these results so you can open the original any time'}</div>
          </label>
          <div className="field">Type of test
            <div className="chips" role="radiogroup" aria-label="Type of test">
              <button type="button" role="radio" aria-checked={kind === 'standard'} className={`chip ${kind === 'standard' ? 'on' : ''}`} onClick={() => pickKind('standard')}>Standard labs (blood)</button>
              <button type="button" role="radio" aria-checked={kind === 'dutch'} className={`chip ${kind === 'dutch' ? 'on' : ''}`} onClick={() => pickKind('dutch')}>DUTCH / dried urine</button>
            </div>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <label className="field" style={{ flex: '1 1 160px' }}>Test date<input type="date" required value={day} onChange={(e) => setDay(e.target.value)} /></label>
            <label className="field" style={{ flex: '2 1 220px' }}>Lab (optional)<input value={lab} onChange={(e) => setLab(e.target.value)} placeholder={kind === 'dutch' ? 'e.g. DUTCH Complete, EndoSTAT' : 'e.g. Laverty, QML, Sonic'} /></label>
          </div>
          <div>
            <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}><b style={{ fontWeight: 600 }}>Results</b><span className="row small" style={{ gap: 6, flexWrap: 'wrap' }}><span className="muted">Add a panel:</span>{(kind === 'dutch' ? DUTCH_PANELS : STANDARD_PANELS).map((p) => <button type="button" key={p} className="chip" onClick={() => addPanel(p)}>{short(p)}</button>)}</span></div>
            <div className="small muted" style={{ marginTop: 4 }}>{kind === 'dutch'
              ? 'Every DUTCH marker is listed with its usual range. Fill in the ones on her report and leave the rest empty (empty rows are skipped). If a result says <DL (too low to measure), type <DL or 0.'
              : 'Pick a marker and the unit and usual range fill in. Change the range to match her report if it differs.'}</div>
            <datalist id="lab-markers">{kindMarkers.map((m) => <option key={m.name} value={m.name} />)}</datalist>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8, fontSize: 14 }}>
                <thead><tr className="small muted" style={{ textAlign: 'left' }}><th style={{ fontWeight: 600, padding: 4 }}>Marker</th><th style={{ fontWeight: 600, padding: 4 }}>Result</th><th style={{ fontWeight: 600, padding: 4 }}>Unit</th><th style={{ fontWeight: 600, padding: 4 }}>Low</th><th style={{ fontWeight: 600, padding: 4 }}>High</th><th /></tr></thead>
                <tbody>{rows.map((r, i) => (
                  <tr key={i}>
                    <td style={{ padding: 4, minWidth: 170 }}><input list="lab-markers" aria-label="Marker" value={r.marker} onChange={(e) => pickMarker(i, e.target.value)} placeholder="Start typing…" /></td>
                    <td style={{ padding: 4, width: 90 }}><input inputMode="decimal" aria-label={`${r.marker || 'Marker'} result`} value={r.value} onChange={(e) => set(i, { value: e.target.value })} /></td>
                    <td style={{ padding: 4, width: 104 }}><input aria-label="Unit" value={r.unit} onChange={(e) => set(i, { unit: e.target.value })} /></td>
                    <td style={{ padding: 4, width: 70 }}><input inputMode="decimal" aria-label="Usual low" value={r.lo} onChange={(e) => set(i, { lo: e.target.value })} /></td>
                    <td style={{ padding: 4, width: 70 }}><input inputMode="decimal" aria-label="Usual high" value={r.hi} onChange={(e) => set(i, { hi: e.target.value })} /></td>
                    <td style={{ padding: 4, width: 36 }}><button type="button" className="iconbtn" aria-label="Remove row" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}><Icon name="x" size={16} /></button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <button type="button" className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setRows((rs) => [...rs, blank()])}>+ Add a marker</button>
          </div>
          <label className="field">Your summary for her (optional)<textarea rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="e.g. Your iron is on its way back up." /></label>
          <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />Share these results with {c.full_name.split(' ')[0]}</label>
          {err && <div className="error">{err}</div>}
        </div>
        <div className="panel-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save results'}</button></div>
      </form>
    </div>
  )
}
