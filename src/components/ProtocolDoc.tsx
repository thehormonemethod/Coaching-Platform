import type { Protocol } from '../lib/types'
import { blockInfo, TIMES, type PBlock, type POpt } from '../lib/protocol'

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)

/** The branded protocol document. Used for the PDF (print) and the preview. */
export default function ProtocolDoc({ p, clientName, phase }: { p: Protocol; clientName: string; phase?: number }) {
  const blocks = (p.blocks ?? []).filter((b) => hasContent(b))
  const [first, ...rest] = p.title.split(' ')
  return (
    <article className="pdoc">
      <header className="pdoc-head">
        <div className="pdoc-brand">The Hormone Method</div>
        <div className="pdoc-title">{rest.length ? <>{first} {rest.join(' ')} </> : <>{first} </>}<em>Protocol</em></div>
        <div className="pdoc-meta">
          <div><span>Client name</span>{clientName}</div>
          <div><span>Protocol</span>{phase ? `Phase ${phase}` : p.title}</div>
          <div><span>Duration</span>{p.length_label || '–'}</div>
        </div>
      </header>
      {blocks.map((b) => <Section key={b.id} b={b} />)}
      <footer className="pdoc-foot">
        Client has read and agreed to contract disclaimer prior to use. The foods list is designed to be suggestions only and is not intended to treat, cure, or prevent any disease.
        <br />Please see your doctor or healthcare professional before making any dietary or lifestyle changes. · The Hormone Method · Sammie Marfell
      </footer>
    </article>
  )
}

export function hasContent(b: PBlock) {
  if (b.pdf) return true
  if (b.k === 'supps') return (b.supps ?? []).some((s) => s.name.trim())
  if (b.k === 'meals') return (b.meals ?? []).some((m) => m.o1.title.trim() || m.o2?.title.trim())
  return (b.cards ?? []).some((c) => c.t.trim() || c.v.trim())
}

function Section({ b }: { b: PBlock }) {
  const label = blockInfo(b.k).pdf
  return (
    <section className="pdoc-sec">
      <h2 className="pdoc-bar"><i />{label}</h2>
      <div className="pdoc-box">
        {b.pdf && <p style={{ margin: '0 0 8px', fontStyle: 'italic' }}>Please see your PDF from Sammie for this section.</p>}
        {b.k === 'supps' ? <Supps b={b} />
          : b.k === 'meals' ? <div className="pdoc-meals">{(b.meals ?? []).filter((m) => m.o1.title.trim() || m.o2?.title.trim()).map((m, i) => (
            <div className="pdoc-meal" key={i}>
              <div className="pdoc-meal-head"><b>{i + 1}</b><span><span className="pdoc-cap">{m.name}</span><em>{m.o1.title}</em></span>{m.o1.kcal ? <small>~{m.o1.kcal} cal</small> : null}</div>
              <div className={m.o2?.title ? 'pdoc-opts' : 'pdoc-opts one'}>
                <Opt n={1} o={m.o1} />
                {m.o2?.title ? <Opt n={2} o={m.o2} /> : null}
              </div>
              {m.note.trim() && <div className="pdoc-note"><div className="pdoc-k">Coach notes / customisation</div>{m.note}</div>}
            </div>
          ))}</div>
          : b.k === 'focus' ? <ul className="pdoc-list">{(b.cards ?? []).filter((c) => c.v.trim()).map((c, i) => <li key={i}>{c.v}</li>)}</ul>
          : <div className={b.k === 'why' ? 'pdoc-cards one' : 'pdoc-cards'}>{(b.cards ?? []).filter((c) => c.t.trim() || c.v.trim()).map((c, i) => (
            <div className="pdoc-card" key={i}>{c.t && <div className="pdoc-k">{c.t}</div>}<div style={{ whiteSpace: 'pre-wrap' }}>{c.v}</div></div>
          ))}</div>}
      </div>
    </section>
  )
}

function Opt({ n, o }: { n: number; o: POpt }) {
  return (
    <div>
      <div className="pdoc-k">Option {n}{o.title ? ` · ${o.title}` : ''}</div>
      <ul>{lines(o.ingredients).map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  )
}

function Supps({ b }: { b: PBlock }) {
  const list = (b.supps ?? []).filter((s) => s.name.trim())
  return (
    <>
      <table className="pdoc-table">
        <thead><tr><th>Supplement</th>{TIMES.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
        <tbody>{list.map((s, i) => <tr key={i}><td>{s.name}</td>{TIMES.map(([t]) => <td key={t}>{s.times.includes(t) ? '✓' : ''}</td>)}</tr>)}</tbody>
      </table>
      {list.some((s) => s.how?.trim() || s.link?.trim()) && <>
        <div className="pdoc-k" style={{ marginTop: 14 }}>Reasons &amp; notes</div>
        {list.map((s, i) => (
          <div className="pdoc-reason" key={i}>
            <b>{s.name}</b>
            <div>{s.how}{s.link && /^https:\/\//i.test(s.link) && <> <a href={s.link} target="_blank" rel="noreferrer">View product →</a></>}</div>
          </div>
        ))}
      </>}
    </>
  )
}
