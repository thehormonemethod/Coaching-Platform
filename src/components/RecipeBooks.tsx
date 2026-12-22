import { useState } from 'react'
import { signedUrl, supabase } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { BOOK_COLOURS, MEALS, recipeMacros, videoLabel, type Recipe, type RecipeBook } from '../lib/food'
import { isoDay } from '../lib/dates'
import { useAuth } from '../lib/auth'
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
  const { profile } = useAuth()
  const { data } = useLoad(async () => {
    const { data } = await supabase.from('recipes').select('*').eq('book_id', b.id).order('position').order('created_at')
    return (data ?? []) as Recipe[]
  }, [b.id])
  const [open, setOpen] = useState<Recipe | null>(null)
  async function pdf() { const u = await signedUrl('library', b.file_path!); if (u) window.open(u, '_blank') }
  return (
    <Modal title={open ? open.title : b.title} onClose={onClose}>
      {open ? <RecipeView r={open} onBack={() => setOpen(null)} clientId={profile?.role === 'client' ? profile.id : undefined} /> : <>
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

/** A recipe for a client: photo, macros, ingredients, numbered steps and a video link, with Log it. */
export function RecipeView({ r, onBack, clientId, onLogged }: { r: Recipe; onBack?: () => void; clientId?: string; onLogged?: () => void }) {
  const photo = useSigned('library', r.photo_path)
  const has = r.kcal || r.protein || r.carbs || r.fat || r.fibre
  const [logMeal, setLogMeal] = useState<string | null>(null)
  const [done, setDone] = useState('')
  const steps = (r.method ?? '').split('\n').map((x) => x.trim()).filter(Boolean)
  async function log(meal: string) {
    const m = recipeMacros(r, 1)
    const { error } = await supabase.from('food_logs').insert({ client_id: clientId, day: isoDay(), meal, name: r.title, amount: '1 serve', ...m })
    setLogMeal(null); setDone(error ? error.message : `Logged to ${meal.toLowerCase()} 🤎`); if (!error) onLogged?.()
  }
  return (
    <div className="stack">
      {photo && <img src={photo} alt="" style={{ width: '100%', borderRadius: 16, aspectRatio: '4 / 3', objectFit: 'cover' }} />}
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {r.minutes ? <span className="pill">{r.minutes} min</span> : null}
        {r.serves ? <span className="pill">Serves {r.serves}</span> : null}
        {(r.tags ?? []).map((t) => <span key={t} className="pill brown">{t}</span>)}
      </div>
      {has ? <><div className="small muted">Per serve</div><MacroRow m={{ kcal: r.kcal ?? 0, protein: r.protein ?? 0, carbs: r.carbs ?? 0, fat: r.fat ?? 0, fibre: r.fibre ?? 0 }} /></> : null}
      {r.video_url && /^https:\/\//i.test(r.video_url) && <a className="btn ghost" href={r.video_url} target="_blank" rel="noreferrer"><Icon name="play" size={18} />{videoLabel(r.video_url)}</a>}
      {r.ingredients && <div><h3 style={{ marginBottom: 6 }}>Ingredients</h3><ul style={{ margin: 0, paddingLeft: 20 }}>{r.ingredients.split('\n').map((x) => x.trim()).filter(Boolean).map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {steps.length > 0 && <div><h3 style={{ marginBottom: 6 }}>Method</h3><ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>{steps.map((x, i) => <li key={i}>{x}</li>)}</ol></div>}
      {clientId && (logMeal !== null
        ? <div className="soft stack" style={{ gap: 8 }}><b>Log 1 serve to</b><div className="chips">{MEALS.map((m) => <button key={m} className="chip" onClick={() => log(m)}>{m}</button>)}</div><button className="btn quiet sm" onClick={() => setLogMeal(null)}>Cancel</button></div>
        : <button className="btn" onClick={() => { setDone(''); setLogMeal('') }}><Icon name="plus" size={18} />Log it</button>)}
      {done && <div className="small" style={{ color: 'var(--plum)', fontWeight: 600 }}>{done}</div>}
      {onBack && <button className="btn ghost" onClick={onBack}>Back to the book</button>}
    </div>
  )
}
