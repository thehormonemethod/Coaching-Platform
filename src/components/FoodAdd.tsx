import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { lookupBarcode, MEALS, scale, searchFoods, type FoodLog, type Macros, type Product } from '../lib/food'
import { Icon, Modal } from './ui'

type Mode = 'scan' | 'search' | 'manual' | 'recent'

/** Add food to today's log: scan a barcode, search, re-add a recent food, or type it in. */
export function FoodAdd({ clientId, day, meal: startMeal, recent, onClose, onAdded }: { clientId: string; day: string; meal: string; recent: FoodLog[]; onClose: () => void; onAdded: () => void }) {
  const [mode, setMode] = useState<Mode>(recent.length ? 'recent' : 'scan')
  const [meal, setMeal] = useState(startMeal)
  const [product, setProduct] = useState<Product | null>(null)
  const [missing, setMissing] = useState('')

  async function save(row: Macros & { name: string; brand?: string | null; barcode?: string | null; amount?: string | null }) {
    const { error } = await supabase.from('food_logs').insert({ client_id: clientId, day, meal, ...row })
    if (error) { alert(error.message); return }
    onAdded(); onClose()
  }

  return (
    <Modal title="Add food" onClose={onClose}>
      <div className="chips" aria-label="Meal">{MEALS.map((m) => <button key={m} type="button" className={`chip ${meal === m ? 'on' : ''}`} onClick={() => setMeal(m)}>{m}</button>)}</div>
      {product ? <Amount p={product} onBack={() => setProduct(null)} onSave={save} /> : <>
        <div className="tabs" role="tablist">
          {(['recent', 'scan', 'search', 'manual'] as Mode[]).filter((m) => m !== 'recent' || recent.length).map((m) => (
            <a key={m} href="#" role="tab" aria-selected={mode === m} className={mode === m ? 'active' : ''} onClick={(e) => { e.preventDefault(); setMode(m); setMissing('') }}>
              {{ recent: 'Recent', scan: 'Scan', search: 'Search', manual: 'Type it in' }[m]}
            </a>
          ))}
        </div>
        {missing && <div className="notice small">We couldn't find barcode {missing}. Type it in from the label below and it's saved for next time.</div>}
        {mode === 'recent' && <div className="list">{recent.map((r) => (
          <button key={r.id} className="item" onClick={() => save({ name: r.name, brand: r.brand, barcode: r.barcode, amount: r.amount, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, fibre: r.fibre })}>
            <span style={{ flex: 1, minWidth: 0 }}><b>{r.name}</b><br /><span className="small muted">{[r.amount, `${Math.round(r.kcal)} kcal`, `${r.protein} g protein`].filter(Boolean).join(' · ')}</span></span>
            <Icon name="plus" />
          </button>
        ))}</div>}
        {mode === 'scan' && <Scanner onCode={async (code) => {
          const p = await lookupBarcode(code).catch(() => null)
          if (p) { setProduct(p); return }
          // Not in the database: use what they typed in last time for this barcode
          const { data: mine } = await supabase.from('food_logs').select('*').eq('client_id', clientId).eq('barcode', code).order('created_at', { ascending: false }).limit(1)
          const own = (mine ?? [])[0] as FoodLog | undefined
          if (own) save({ name: own.name, brand: own.brand, barcode: code, amount: own.amount, kcal: own.kcal, protein: own.protein, carbs: own.carbs, fat: own.fat, fibre: own.fibre })
          else { setMissing(code); setMode('manual') }
        }} />}
        {mode === 'search' && <Search onPick={setProduct} />}
        {mode === 'manual' && <Manual barcode={missing} onSave={save} />}
      </>}
    </Modal>
  )
}

function Amount({ p, onBack, onSave }: { p: Product; onBack: () => void; onSave: (row: Macros & { name: string; brand: string; barcode: string; amount: string }) => void }) {
  const [grams, setGrams] = useState(String(p.servingGrams ?? 100))
  const m = scale(p.per100, Number(grams) || 0)
  return (
    <div className="stack">
      <div><b style={{ fontSize: 18 }}>{p.name}</b>{p.brand && <div className="small muted">{p.brand}</div>}</div>
      <label className="field">How much? (grams or ml)<input inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} /></label>
      {p.servingGrams && <div className="chips">
        <button type="button" className="chip" onClick={() => setGrams(String(p.servingGrams))}>1 serve{p.servingLabel ? ` (${p.servingLabel})` : ''}</button>
        <button type="button" className="chip" onClick={() => setGrams('100')}>100 g</button>
      </div>}
      <MacroRow m={m} />
      <div className="row"><button className="btn ghost" onClick={onBack}>Back</button><button className="btn" style={{ flex: 1 }} disabled={!Number(grams)} onClick={() => onSave({ ...m, name: p.name, brand: p.brand, barcode: p.barcode, amount: `${grams} g` })}>Add</button></div>
    </div>
  )
}

export function MacroRow({ m }: { m: Macros }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, textAlign: 'center' }}>
      {([['kcal', 'kcal'], ['protein', 'protein'], ['carbs', 'carbs'], ['fat', 'fat'], ['fibre', 'fibre']] as [keyof Macros, string][]).map(([k, l]) => (
        <div key={k} className="soft" style={{ padding: '8px 4px' }}><b>{k === 'kcal' ? Math.round(m[k]) : m[k]}</b><div className="small muted" style={{ fontSize: 12 }}>{l}</div></div>
      ))}
    </div>
  )
}

function Search({ onPick }: { onPick: (p: Product) => void }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<Product[] | null>(null)
  const [busy, setBusy] = useState(false)
  async function go(e: React.FormEvent) {
    e.preventDefault(); if (!q.trim()) return
    setBusy(true); try { setRes(await searchFoods(q.trim())) } catch { setRes([]) } setBusy(false)
  }
  return (
    <div className="stack">
      <form className="row" onSubmit={go}><input aria-label="Search foods" autoFocus placeholder="e.g. Chobani Fit yoghurt" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn" disabled={busy}>{busy ? '…' : 'Search'}</button></form>
      {res && res.length === 0 && <div className="small muted">Nothing found. Try fewer words, or type it in.</div>}
      {res && <div className="list">{res.map((p, i) => (
        <button key={p.barcode + i} className="item" onClick={() => onPick(p)}>
          <span style={{ flex: 1, minWidth: 0 }}><b>{p.name}</b><br /><span className="small muted">{[p.brand, `${Math.round(p.per100.kcal)} kcal per 100 g`].filter(Boolean).join(' · ')}</span></span>
        </button>
      ))}</div>}
    </div>
  )
}

function Manual({ barcode, onSave }: { barcode: string; onSave: (row: Macros & { name: string; barcode: string | null; amount: string | null }) => void }) {
  const [f, setF] = useState({ name: '', amount: '', kcal: '', protein: '', carbs: '', fat: '', fibre: '' })
  const n = (k: keyof typeof f) => Number(f[k]) || 0
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); onSave({ name: f.name, amount: f.amount || null, barcode: barcode || null, kcal: n('kcal'), protein: n('protein'), carbs: n('carbs'), fat: n('fat'), fibre: n('fibre') }) }}>
      <label className="field">Food<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Banana" /></label>
      <label className="field">Amount (optional)<input value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="e.g. 1 medium" /></label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))', gap: 8 }}>
        {(['kcal', 'protein', 'carbs', 'fat', 'fibre'] as const).map((k) => <label key={k} className="field small">{k === 'kcal' ? 'Calories' : `${k[0].toUpperCase() + k.slice(1)} (g)`}<input inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
      </div>
      <button className="btn">Add</button>
    </form>
  )
}

/** Camera barcode scanner. Works on iPhone and Android. */
function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState('')
  const [typed, setTyped] = useState('')
  const [found, setFound] = useState('')
  useEffect(() => {
    let stream: MediaStream | null = null
    let stop = false
    ;(async () => {
      try {
        const { BarcodeDetector } = await import('barcode-detector/ponyfill')
        const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] })
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (stop || !video.current) return
        video.current.srcObject = stream
        await video.current.play()
        while (!stop) {
          const codes = await detector.detect(video.current).catch(() => [])
          if (codes.length) { setFound(codes[0].rawValue); onCode(codes[0].rawValue); break }
          await new Promise((r) => setTimeout(r, 250))
        }
      } catch {
        setErr("We couldn't open your camera. Allow camera access for this app, or type the barcode numbers below.")
      }
    })()
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="stack">
      {!err && <div style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', background: 'var(--espresso)', aspectRatio: '4 / 3' }}>
        <video ref={video} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        <div style={{ position: 'absolute', left: '12%', right: '12%', top: '38%', height: '24%', border: '2px solid #fff', borderRadius: 12 }} />
        <div className="small" style={{ position: 'absolute', bottom: 10, left: 0, right: 0, textAlign: 'center', color: '#fff' }}>{found ? 'Got it, looking it up…' : 'Point at the barcode'}</div>
      </div>}
      {err && <div className="notice small">{err}</div>}
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) onCode(typed.trim()) }}>
        <input inputMode="numeric" aria-label="Barcode number" placeholder="Or type the barcode number" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <button className="btn ghost">Look up</button>
      </form>
    </div>
  )
}
