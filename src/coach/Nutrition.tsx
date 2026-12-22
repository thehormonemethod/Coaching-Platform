import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import { CLIENT_TAGS } from '../lib/defaults'
import { BOOK_COLOURS, PLAN_MEALS, RECIPE_TAGS, type Recipe, type RecipeBook } from '../lib/food'
import { Empty, Icon, Loading, Modal, useSigned } from '../components/ui'
import { BookCover } from '../components/RecipeBooks'

async function uploadLibrary(coachId: string, file: File) {
  const path = `${coachId}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
  const { error } = await supabase.storage.from('library').upload(path, file, { contentType: file.type })
  if (error) throw new Error(error.message)
  return path
}

/** Recipe books: make them, upload a PDF, or add recipes one by one. Choose who sees each. */
export default function Nutrition() {
  const { profile } = useAuth()
  const { data: all, reload } = useLoad(async () => {
    const [b, r] = await Promise.all([
      supabase.from('recipe_books').select('*').order('position').order('created_at'),
      supabase.from('recipes').select('*').order('position').order('created_at'),
    ])
    return { books: (b.data ?? []) as RecipeBook[], recipes: (r.data ?? []) as Recipe[] }
  })
  const [edit, setEdit] = useState<RecipeBook | 'new' | null>(null)
  const [recipe, setRecipe] = useState<Partial<Recipe> | null>(null)
  const [bookTab, setBookTab] = useState('')
  if (!all) return <Loading />
  const data = all.books
  const shownBook = data.find((b) => b.id === bookTab) ?? data[0]
  const shown = all.recipes.filter((r) => r.book_id === shownBook?.id)
  return (
    <div className="wrap">
      <div className="between">
        <div><p className="kicker">Nutrition</p><h1 style={{ marginTop: 6 }}>Recipe <em className="accent">books</em></h1></div>
        <span className="row" style={{ flexWrap: 'wrap' }}><button className="btn ghost" onClick={() => setEdit('new')}>+ New recipe book</button>{data.length > 0 && <button className="btn" onClick={() => setRecipe({ book_id: shownBook?.id })}>+ New recipe</button>}</span>
      </div>
      <div className="small muted" style={{ marginTop: -8 }}>Macro and fibre targets are set per client, on their Nutrition tab.</div>
      {data.length === 0 ? <div className="card"><Empty>Make your first recipe book. Upload a PDF you've already made, or add recipes one at a time.</Empty></div> : (
        <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
          {data.map((b) => <BookCover key={b.id} b={b} onClick={() => setEdit(b)} />)}
        </div>
      )}
      {data.length > 0 && (
        <div className="card">
          <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div className="chips">{data.map((b) => <button key={b.id} className={`chip ${b.id === shownBook?.id ? 'on' : ''}`} onClick={() => setBookTab(b.id)}>{b.title}</button>)}</div>
            <span className="small muted">{shown.length} recipe{shown.length === 1 ? '' : 's'}</span>
          </div>
          {shown.length === 0 ? <Empty>No recipes in this book yet. Press + New recipe.</Empty> : (
            <div className="recipe-grid">{shown.map((r) => <RecipeTile key={r.id} r={r} onClick={() => setRecipe(r)} />)}</div>
          )}
        </div>
      )}
      {edit && <BookEditor book={edit === 'new' ? null : edit} onClose={() => { setEdit(null); reload() }} />}
      {recipe && <RecipePanel r={recipe} books={data} coachId={profile!.id} onClose={(changed) => { setRecipe(null); if (changed) reload() }} />}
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
      {recipe && <RecipePanel r={{ book_id: id, ...recipe }} books={[{ id, title: b.title || 'This book' } as RecipeBook]} coachId={profile!.id} onClose={(changed) => { setRecipe(null); if (changed) reload() }} />}
      {<>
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

/** The recipe editor: slides in from the side. */
export function RecipePanel({ r, books, coachId, onClose }: { r: Partial<Recipe>; books: RecipeBook[]; coachId: string; onClose: (changed: boolean) => void }) {
  const [f, setF] = useState({
    title: r.title ?? '', book_id: r.book_id ?? books[0]?.id ?? '', serves: r.serves ?? '', minutes: r.minutes ?? '',
    kcal: r.kcal ?? '', protein: r.protein ?? '', carbs: r.carbs ?? '', fat: r.fat ?? '', fibre: r.fibre ?? '',
    ingredients: r.ingredients ?? '', method: r.method ?? '', photo_path: r.photo_path ?? '', video_url: r.video_url ?? '',
    meals: r.meals ?? [], tags: r.tags ?? [],
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const photo = useSigned('library', f.photo_path || null)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(false) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const n = (v: unknown) => (v === '' || v == null ? null : Number(v))
  const toggle = (k: 'meals' | 'tags', v: string) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] })
  async function save() {
    if (!f.title.trim()) { setErr('Give the recipe a name'); return }
    if (!f.book_id) { setErr('Make a recipe book first, then add recipes to it'); return }
    if (f.video_url && !/^https:\/\//i.test(f.video_url.trim())) { setErr('The video link should start with https://'); return }
    setBusy(true); setErr('')
    const row = { book_id: f.book_id, title: f.title.trim(), serves: n(f.serves), minutes: n(f.minutes), kcal: n(f.kcal), protein: n(f.protein), carbs: n(f.carbs), fat: n(f.fat), fibre: n(f.fibre), ingredients: f.ingredients || null, method: f.method || null, photo_path: f.photo_path || null, video_url: f.video_url.trim() || null, meals: f.meals, tags: f.tags }
    const res = r.id ? await supabase.from('recipes').update(row).eq('id', r.id) : await supabase.from('recipes').insert(row)
    setBusy(false)
    if (res.error) setErr(res.error.message); else onClose(true)
  }
  async function pickPhoto(file: File) {
    try { setF({ ...f, photo_path: await uploadLibrary(coachId, file) }) } catch (e) { setErr((e as Error).message) }
  }
  async function del() { if (r.id) { await supabase.from('recipes').delete().eq('id', r.id); onClose(true) } }
  const num = (k: 'serves' | 'minutes' | 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre', label: string) => (
    <label className="field small">{label}<input inputMode="decimal" value={String(f[k] ?? '')} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  )
  return (
    <div className="panel-back" onClick={() => onClose(false)}>
      <aside className="panel" role="dialog" aria-modal="true" aria-label={r.id ? 'Edit recipe' : 'New recipe'} onClick={(e) => e.stopPropagation()}>
        <div className="between"><h1 style={{ fontSize: 30 }}>{r.id ? 'Edit' : 'New'} <em className="accent">recipe</em></h1><button className="iconbtn" aria-label="Close" onClick={() => onClose(false)}><Icon name="x" /></button></div>
        <div className="panel-body">
          <label className="recipe-photo" style={photo ? { backgroundImage: `url(${photo})` } : undefined}>
            {!photo && <span className="row small"><Icon name="clip" size={16} />Add a photo</span>}
            {photo && <span className="btn ghost sm" style={{ background: '#fff' }}>Change photo</span>}
            <input type="file" accept="image/*" className="hide" onChange={(e) => e.target.files?.[0] && pickPhoto(e.target.files[0])} />
          </label>
          <label className="field">Name<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Sheet pan salmon and veg" /></label>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
            <label className="field small">Recipe book<select value={f.book_id} onChange={(e) => setF({ ...f, book_id: e.target.value })}>{books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label>
            {num('minutes', 'Minutes')}{num('serves', 'Serves')}
          </div>
          <div className="field small">Which meals it's for<span className="muted" style={{ fontWeight: 400, display: 'block' }}>Clients can pick it for these meals when they plan their week.</span>
            <div className="chips" style={{ marginTop: 6 }}>{PLAN_MEALS.map((m) => <button type="button" key={m} className={`chip ${f.meals.includes(m) ? 'on' : ''}`} aria-pressed={f.meals.includes(m)} onClick={() => toggle('meals', m)}>{m}</button>)}</div>
          </div>
          <div className="field small">Tags
            <div className="chips" style={{ marginTop: 6 }}>{RECIPE_TAGS.map((t) => <button type="button" key={t} className={`chip ${f.tags.includes(t) ? 'on' : ''}`} aria-pressed={f.tags.includes(t)} onClick={() => toggle('tags', t)}>{t}</button>)}</div>
          </div>
          <div className="field small">Macros per serve
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8, marginTop: 4 }}>{num('kcal', 'Calories')}{num('protein', 'Protein g')}{num('carbs', 'Carbs g')}{num('fat', 'Fat g')}{num('fibre', 'Fibre g')}</div>
          </div>
          <label className="field">Ingredients<textarea rows={6} value={f.ingredients} onChange={(e) => setF({ ...f, ingredients: e.target.value })} placeholder="One per line" /></label>
          <label className="field">Method<textarea rows={6} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} placeholder="One step per line. Steps are numbered for clients." /></label>
          <label className="field">Video link (optional)<input value={f.video_url} onChange={(e) => setF({ ...f, video_url: e.target.value })} placeholder="Instagram or TikTok link" /></label>
          {err && <div className="error">{err}</div>}
        </div>
        <div className="panel-foot">
          {r.id && (sure
            ? <span className="row" style={{ marginRight: 'auto' }}><span className="small">Delete this recipe?</span><button className="btn ghost sm" onClick={() => setSure(false)}>No</button><button className="btn sm" onClick={del}>Yes, delete</button></span>
            : <button className="btn ghost" style={{ marginRight: 'auto' }} onClick={() => setSure(true)}><Icon name="trash" size={16} />Delete</button>)}
          <button className="btn ghost" onClick={() => onClose(false)}>Cancel</button>
          <button className="btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save recipe'}</button>
        </div>
      </aside>
    </div>
  )
}

function RecipeTile({ r, onClick }: { r: Recipe; onClick: () => void }) {
  const photo = useSigned('library', r.photo_path)
  return (
    <button className="recipe-tile" onClick={onClick}>
      <span className="recipe-tile-img" style={photo ? { backgroundImage: `url(${photo})` } : undefined} />
      <span style={{ padding: '10px 12px', display: 'grid', gap: 2, textAlign: 'left' }}>
        <b>{r.title}</b>
        <span className="small muted">{[r.minutes ? `${r.minutes} min` : '', r.kcal ? `${r.kcal} kcal` : '', r.protein ? `${r.protein} g protein` : ''].filter(Boolean).join(' · ') || 'Add macros'}</span>
        {(r.meals?.length ?? 0) > 0 && <span className="small" style={{ color: 'var(--plum)' }}>{r.meals!.join(', ')}</span>}
      </span>
    </button>
  )
}
