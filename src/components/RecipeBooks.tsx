import { useState } from 'react'
import { signedUrl, supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { BOOK_COLOURS, type Recipe, type RecipeBook } from '../lib/food'
import { Empty, Icon, Loading, Modal, useSigned } from './ui'
import { MacroRow } from './FoodAdd'

export function BookCover({ b, onClick, small }: { b: RecipeBook; onClick?: () => void; small?: boolean }) {
  const [bg, ink] = BOOK_COLOURS[b.colour] ?? BOOK_COLOURS.petal
  return (
    <button onClick={onClick} style={{ border: 0, cursor: onClick ? 'pointer' : 'default', background: bg, color: ink, borderRadius: 16, padding: small ? 14 : 18, minHeight: small ? 120 : 150, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'left', font: 'inherit', width: '100%' }}>
      <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.2em', textTransform: 'uppercase', opacity: .85 }}>{b.audience_tag ?? 'Recipe book'}</span>
      <span style={{ fontFamily: 'var(--serif)', fontSize: small ? 19 : 22, lineHeight: 1.15 }}>{b.title}</span>
    </button>
  )
}

/** A recipe book opened by a client (read only): its PDF and/or recipes. */
export function BookView({ b, onClose }: { b: RecipeBook; onClose: () => void }) {
  const { data } = useLoad(async () => {
    const { data } = await supabase.from('recipes').select('*').eq('book_id', b.id).order('position').order('created_at')
    return (data ?? []) as Recipe[]
  }, [b.id])
  const [open, setOpen] = useState<Recipe | null>(null)
  async function pdf() { const u = await signedUrl('library', b.file_path!); if (u) window.open(u, '_blank') }
  return (
    <Modal title={open ? open.title : b.title} onClose={onClose}>
      {open ? <RecipeView r={open} onBack={() => setOpen(null)} /> : <>
        {b.description && <p style={{ margin: 0 }}>{b.description}</p>}
        {b.file_path && <button className="btn" onClick={pdf}><Icon name="doc" />Open the book</button>}
        {!data ? <Loading /> : data.length === 0 ? (!b.file_path && <Empty>Recipes are on their way 🤎</Empty>) : (
          <div className="list">{data.map((r) => (
            <button key={r.id} className="item" onClick={() => setOpen(r)}>
              <span style={{ flex: 1 }}><b>{r.title}</b><br /><span className="small muted">{[r.kcal ? `${r.kcal} kcal` : '', r.protein ? `${r.protein} g protein` : '', r.fibre ? `${r.fibre} g fibre` : ''].filter(Boolean).join(' · ') || 'Open recipe'}</span></span>
            </button>
          ))}</div>
        )}
      </>}
    </Modal>
  )
}

export function RecipeView({ r, onBack }: { r: Recipe; onBack?: () => void }) {
  const photo = useSigned('library', r.photo_path)
  const has = r.kcal || r.protein || r.carbs || r.fat || r.fibre
  return (
    <div className="stack">
      {photo && <img src={photo} alt="" style={{ width: '100%', borderRadius: 16, aspectRatio: '4 / 3', objectFit: 'cover' }} />}
      {r.serves && <div className="small muted">Serves {r.serves}{has ? ' · per serve:' : ''}</div>}
      {has ? <MacroRow m={{ kcal: r.kcal ?? 0, protein: r.protein ?? 0, carbs: r.carbs ?? 0, fat: r.fat ?? 0, fibre: r.fibre ?? 0 }} /> : null}
      {r.ingredients && <div><h3 style={{ marginBottom: 6 }}>Ingredients</h3><div style={{ whiteSpace: 'pre-wrap' }}>{r.ingredients}</div></div>}
      {r.method && <div><h3 style={{ marginBottom: 6 }}>Method</h3><div style={{ whiteSpace: 'pre-wrap' }}>{r.method}</div></div>}
      {onBack && <button className="btn ghost" onClick={onBack}>Back to the book</button>}
    </div>
  )
}
