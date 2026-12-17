import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import { CLIENT_TAGS } from '../lib/defaults'
import { BOOK_COLOURS, type Recipe, type RecipeBook } from '../lib/food'
import { Empty, Icon, Loading, Modal } from '../components/ui'
import { BookCover } from '../components/RecipeBooks'

async function uploadLibrary(coachId: string, file: File) {
  const path = `${coachId}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
  const { error } = await supabase.storage.from('library').upload(path, file, { contentType: file.type })
  if (error) throw new Error(error.message)
  return path
}

/** Recipe books: make them, upload a PDF, or add recipes one by one. Choose who sees each. */
export default function Nutrition() {
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('recipe_books').select('*').order('position').order('created_at')
    return (data ?? []) as RecipeBook[]
  })
  const [edit, setEdit] = useState<RecipeBook | 'new' | null>(null)
  if (!data) return <Loading />
  return (
    <div className="wrap">
      <div className="between">
        <div><p className="kicker">Nutrition</p><h1 style={{ marginTop: 6 }}>Recipe <em className="accent">books</em></h1></div>
        <button className="btn" onClick={() => setEdit('new')}>+ New recipe book</button>
      </div>
      <div className="small muted" style={{ marginTop: -8 }}>Macro and fibre targets are set per client, on their Nutrition tab.</div>
      {data.length === 0 ? <div className="card"><Empty>Make your first recipe book. Upload a PDF you've already made, or add recipes one at a time.</Empty></div> : (
        <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
          {data.map((b) => <BookCover key={b.id} b={b} onClick={() => setEdit(b)} />)}
        </div>
      )}
      {edit && <BookEditor book={edit === 'new' ? null : edit} onClose={() => { setEdit(null); reload() }} />}
    </div>
  )
}

function BookEditor({ book, onClose }: { book: RecipeBook | null; onClose: () => void }) {
  const { profile } = useAuth()
  const [b, setB] = useState({ title: book?.title ?? '', description: book?.description ?? '', colour: book?.colour ?? 'petal', audience_tag: book?.audience_tag ?? '', file_path: book?.file_path ?? '' })
  const [id, setId] = useState(book?.id ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const { data: recipes, reload } = useLoad(async () => {
    if (!id) return [] as Recipe[]
    const { data } = await supabase.from('recipes').select('*').eq('book_id', id).order('position').order('created_at')
    return (data ?? []) as Recipe[]
  }, [id])
  const [recipe, setRecipe] = useState<Partial<Recipe> | null>(null)

  async function save() {
    setBusy(true)
    const row = { title: b.title || 'Recipe book', description: b.description || null, colour: b.colour, audience_tag: b.audience_tag || null, file_path: b.file_path || null }
    const res = id ? await supabase.from('recipe_books').update(row).eq('id', id).select().single() : await supabase.from('recipe_books').insert(row).select().single()
    setBusy(false)
    if (res.error) { setMsg(res.error.message); return false }
    setId(res.data.id); setMsg('Saved'); setTimeout(() => setMsg(''), 2000); return true
  }
  async function pdf(f: File) {
    setBusy(true); try { setB({ ...b, file_path: await uploadLibrary(profile!.id, f) }); setMsg('PDF added. Press Save.') } catch (e) { setMsg((e as Error).message) } setBusy(false)
  }
  async function del() {
    if (!id || !confirm('Delete this recipe book and its recipes? Clients will no longer see it.')) return
    await supabase.from('recipe_books').delete().eq('id', id); onClose()
  }

  return (
    <Modal title={book ? 'Edit recipe book' : 'New recipe book'} onClose={onClose}>
      {recipe ? <RecipeEditor bookId={id} r={recipe} coachId={profile!.id} onDone={() => { setRecipe(null); reload() }} /> : <>
        <label className="field">Title<input value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} placeholder="e.g. Busy Gal Eats" /></label>
        <label className="field">About this book (optional)<textarea rows={2} value={b.description} onChange={(e) => setB({ ...b, description: e.target.value })} /></label>
        <div className="field" style={{ fontWeight: 600, fontSize: 15 }}>Cover
          <div className="chips" style={{ marginTop: 6 }}>{Object.entries(BOOK_COLOURS).map(([k, [bg, ink]]) => <button type="button" key={k} aria-pressed={b.colour === k} onClick={() => setB({ ...b, colour: k })} className="chip" style={{ background: bg, color: ink, outline: b.colour === k ? '2px solid var(--berry)' : 'none', outlineOffset: 2 }}>{k}</button>)}</div>
        </div>
        <div className="field" style={{ fontWeight: 600, fontSize: 15 }}>Who sees it
          <div className="chips" style={{ marginTop: 6 }}>{['', ...CLIENT_TAGS].map((t) => <button type="button" key={t} className={`chip ${b.audience_tag === t ? 'on' : ''}`} onClick={() => setB({ ...b, audience_tag: t })}>{t || 'Everyone'}</button>)}</div>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="btn ghost sm" style={{ cursor: 'pointer' }}><Icon name="clip" size={16} />{b.file_path ? 'Replace PDF' : 'Upload a PDF'}<input type="file" accept="application/pdf" className="hide" onChange={(e) => e.target.files?.[0] && pdf(e.target.files[0])} /></label>
          {b.file_path && <span className="small muted">PDF attached <button className="btn quiet sm" onClick={() => setB({ ...b, file_path: '' })}>Remove</button></span>}
        </div>
        <div className="row"><button className="btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>{msg && <span className="small" style={{ color: 'var(--plum)', fontWeight: 600 }}>{msg}</span>}</div>

        <h3 style={{ marginTop: 8 }}>Recipes</h3>
        {!id ? <div className="small muted">Save the book first, then add recipes.</div> : <>
          {recipes?.map((r) => <button key={r.id} className="item" onClick={() => setRecipe(r)}><span style={{ flex: 1 }}><b>{r.title}</b><br /><span className="small muted">{r.kcal ? `${r.kcal} kcal · ` : ''}{r.protein ? `${r.protein} g protein` : 'No macros yet'}</span></span></button>)}
          <button className="btn quiet sm" style={{ alignSelf: 'flex-start' }} onClick={() => setRecipe({})}>+ Add a recipe</button>
        </>}
        {id && <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={del}>Delete book</button>}
      </>}
    </Modal>
  )
}

function RecipeEditor({ bookId, r, coachId, onDone }: { bookId: string; r: Partial<Recipe>; coachId: string; onDone: () => void }) {
  const [f, setF] = useState({ title: r.title ?? '', serves: r.serves ?? '', kcal: r.kcal ?? '', protein: r.protein ?? '', carbs: r.carbs ?? '', fat: r.fat ?? '', fibre: r.fibre ?? '', ingredients: r.ingredients ?? '', method: r.method ?? '', photo_path: r.photo_path ?? '' })
  const [err, setErr] = useState('')
  const n = (v: unknown) => (v === '' || v == null ? null : Number(v))
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const row = { book_id: bookId, title: f.title, serves: n(f.serves), kcal: n(f.kcal), protein: n(f.protein), carbs: n(f.carbs), fat: n(f.fat), fibre: n(f.fibre), ingredients: f.ingredients || null, method: f.method || null, photo_path: f.photo_path || null }
    const res = r.id ? await supabase.from('recipes').update(row).eq('id', r.id) : await supabase.from('recipes').insert(row)
    if (res.error) setErr(res.error.message); else onDone()
  }
  async function photo(file: File) {
    try { setF({ ...f, photo_path: await uploadLibrary(coachId, file) }) } catch (e) { setErr((e as Error).message) }
  }
  async function del() { if (r.id && confirm('Delete this recipe?')) { await supabase.from('recipes').delete().eq('id', r.id); onDone() } }
  const num = (k: keyof typeof f, label: string) => <label className="field small">{label}<input inputMode="decimal" value={String(f[k] ?? '')} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  return (
    <form className="stack" onSubmit={save}>
      <label className="field">Recipe<input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(80px, 1fr))', gap: 8 }}>
        {num('serves', 'Serves')}{num('kcal', 'Calories')}{num('protein', 'Protein g')}{num('carbs', 'Carbs g')}{num('fat', 'Fat g')}{num('fibre', 'Fibre g')}
      </div>
      <div className="small muted" style={{ marginTop: -8 }}>Macros are per serve.</div>
      <label className="field">Ingredients<textarea rows={5} value={f.ingredients} onChange={(e) => setF({ ...f, ingredients: e.target.value })} placeholder="One per line" /></label>
      <label className="field">Method<textarea rows={5} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} /></label>
      <label className="btn ghost sm" style={{ alignSelf: 'flex-start', cursor: 'pointer' }}><Icon name="clip" size={16} />{f.photo_path ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" className="hide" onChange={(e) => e.target.files?.[0] && photo(e.target.files[0])} /></label>
      {err && <div className="error">{err}</div>}
      <div className="row"><button type="button" className="btn ghost" onClick={onDone}>Cancel</button><button className="btn" style={{ flex: 1 }}>Save recipe</button>{r.id && <button type="button" className="iconbtn" aria-label="Delete recipe" onClick={del}><Icon name="trash" /></button>}</div>
    </form>
  )
}
