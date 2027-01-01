import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { forTags } from '../lib/viewAs'
import { useLoad } from '../lib/data'
import { addDays, isoDay, nice } from '../lib/dates'
import { Link } from 'react-router-dom'
import { MACROS, MEALS, recipeMacros, targetsFor, total, type FoodLog, type PlanItem, type Recipe, type RecipeBook } from '../lib/food'
import { RecipeView } from '../components/RecipeBooks'
import { Icon, Loading, Modal } from '../components/ui'
import { FoodAdd } from '../components/FoodAdd'
import { BookCover, BookView } from '../components/RecipeBooks'

export default function Food() {
  const { profile: p } = useAuth()
  const [day, setDay] = useState(isoDay())
  const { data, reload } = useLoad(async () => {
    const [logs, recent, bookRows, plan, training] = await Promise.all([
      supabase.from('food_logs').select('*').eq('client_id', p!.id).eq('day', day).order('created_at'),
      supabase.from('food_logs').select('*').eq('client_id', p!.id).order('created_at', { ascending: false }).limit(60),
      supabase.from('recipe_books').select('*').order('position').order('created_at'),
      supabase.from('meal_plan_items').select('*, recipe:recipes(*)').eq('client_id', p!.id).eq('day', day).order('created_at'),
      supabase.from('workout_days').select('id').eq('client_id', p!.id).eq('on_date', day).limit(1),
    ])
    const books = forTags((bookRows.data ?? []) as RecipeBook[], p!.tags)
    const seen = new Set<string>()
    const uniq = ((recent.data ?? []) as FoodLog[]).filter((r) => { const k = r.name + r.amount; if (seen.has(k)) return false; seen.add(k); return true }).slice(0, 15)
    const planItems = ((plan.data ?? []) as (PlanItem & { recipe: Recipe | null })[]).filter((i) => i.recipe && books.some((b) => b.id === i.recipe!.book_id))
    return { logs: (logs.data ?? []) as FoodLog[], recent: uniq, books, plan: planItems, rest: !(training.data ?? []).length }
  }, [day])
  const [adding, setAdding] = useState('')
  const [book, setBook] = useState<RecipeBook | null>(null)
  const [open, setOpen] = useState<Recipe | null>(null)
  const [busyId, setBusyId] = useState('')
  if (!data || !p) return <Loading />
  const t = total(data.logs)
  const dayTargets = targetsFor(p, data.rest)
  const hasRest = !!p.rest_targets && Object.keys(p.rest_targets).length > 0
  const targets = MACROS.filter((m) => dayTargets[m.key])
  const loggedNames = new Set(data.logs.map((l) => l.meal + '|' + l.name))
  async function logPlanned(i: PlanItem & { recipe: Recipe | null }) {
    setBusyId(i.id)
    await supabase.from('food_logs').insert({ client_id: p!.id, day, meal: i.meal, name: i.recipe!.title, amount: `${Number(i.servings)} serve${Number(i.servings) === 1 ? '' : 's'}`, ...recipeMacros(i.recipe!, i.servings) })
    setBusyId(''); reload()
  }
  const isToday = day === isoDay()

  async function remove(l: FoodLog) { await supabase.from('food_logs').delete().eq('id', l.id); reload() }

  return (
    <>
      <div><p className="kicker">Food</p><h1 style={{ fontSize: 34, marginTop: 6 }}>Nourish <em className="accent">yourself</em></h1></div>

      {p.nutrition_notes && (
        <div className="card tight" style={{ background: 'var(--petal)' }}>
          <p className="kicker" style={{ margin: 0 }}>Your focus from Sammie</p>
          <div style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{p.nutrition_notes}</div>
        </div>
      )}

      {(p.track_food || targets.length > 0) && (
        <div className="card tight stack" style={{ gap: 12 }}>
          <div className="between">
            <button className="iconbtn" aria-label="Previous day" onClick={() => setDay(isoDay(addDays(new Date(day + 'T12:00:00'), -1)))}><Icon name="back" /></button>
            <span style={{ textAlign: 'center' }}><b>{isToday ? 'Today' : nice(day + 'T12:00:00', { weekday: 'long', day: 'numeric', month: 'short' })}</b>{hasRest && <span className="small muted" style={{ display: 'block' }}>{data.rest ? 'Rest day targets' : 'Training day targets'}</span>}</span>
            <button className="iconbtn" aria-label="Next day" disabled={isToday} onClick={() => setDay(isoDay(addDays(new Date(day + 'T12:00:00'), 1)))} style={{ transform: 'scaleX(-1)' }}><Icon name="back" /></button>
          </div>
          {targets.map((m) => {
            const goal = Number(dayTargets[m.key])
            const have = t[m.key]
            const pct = Math.min(100, (have / goal) * 100)
            return (
              <div key={m.key}>
                <div className="between small"><b>{m.label}</b><span>{Math.round(have)} / {goal} {m.unit}</span></div>
                <div style={{ height: 8, background: 'var(--blush)', borderRadius: 99, marginTop: 4 }}><div style={{ width: `${pct}%`, height: '100%', background: m.key === 'fibre' ? 'var(--chocolate)' : 'var(--berry)', borderRadius: 99 }} /></div>
              </div>
            )
          })}
        </div>
      )}

      <div className="card tight stack" style={{ gap: 6 }}>
        <div className="between"><h2>{isToday ? "Today's plan" : 'Planned meals'}</h2><Link to="/food/plan" className="btn sm">Plan my week</Link></div>
        {data.plan.length === 0 ? <div className="small muted">Pick Sammie's recipes for the week and see your totals add up as you go.</div> : MEALS.map((meal) => {
          const items = data.plan.filter((i) => i.meal === meal)
          if (!items.length) return null
          return items.map((i) => {
            const m = recipeMacros(i.recipe!, i.servings)
            const logged = loggedNames.has(i.meal + '|' + i.recipe!.title)
            return (
              <div key={i.id} className="item" style={{ padding: '10px 0' }}>
                <button className="rowbtn" style={{ flex: 1, minWidth: 0 }} onClick={() => setOpen(i.recipe)}>
                  <span className="small muted">{meal}</span><br /><b>{i.recipe!.title}</b><br /><span className="small muted">{Math.round(m.kcal)} kcal · {m.protein} g protein</span>
                </button>
                {p.track_food && (logged ? <span className="small" style={{ color: 'var(--plum)', fontWeight: 600 }}>Logged ✓</span> : <button className="btn ghost sm" disabled={busyId === i.id} onClick={() => logPlanned(i)}>Log it</button>)}
              </div>
            )
          })
        })}
      </div>

      {p.track_food && MEALS.map((meal) => {
        const items = data.logs.filter((l) => l.meal === meal)
        return (
          <div key={meal} className="card tight">
            <div className="between"><h2>{meal}</h2><span className="small muted">{items.length ? `${Math.round(total(items).kcal)} kcal` : ''}</span></div>
            {items.map((l) => (
              <div key={l.id} className="item" style={{ padding: '10px 0' }}>
                <span style={{ flex: 1, minWidth: 0 }}>{l.name}<br /><span className="small muted">{[l.amount, `${Math.round(l.kcal)} kcal`, `${l.protein} g protein`].filter(Boolean).join(' · ')}</span></span>
                <button className="iconbtn" aria-label={`Remove ${l.name}`} onClick={() => remove(l)}><Icon name="x" size={18} /></button>
              </div>
            ))}
            <button className="btn quiet sm" style={{ marginTop: 8 }} onClick={() => setAdding(meal)}><Icon name="plus" size={16} />Add food</button>
          </div>
        )
      })}

      <div>
        <h2 style={{ marginBottom: 10 }}>Recipe books</h2>
        {data.books.length === 0 ? <div className="card tight small muted">Sammie's recipe books will show up here.</div> : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>{data.books.map((b) => <BookCover key={b.id} b={b} small onClick={() => setBook(b)} />)}</div>
        )}
      </div>

      {adding && <FoodAdd clientId={p.id} day={day} meal={adding} recent={data.recent} onClose={() => setAdding('')} onAdded={reload} />}
      {book && <BookView b={book} onClose={() => setBook(null)} />}
      {open && <Modal title={open.title} onClose={() => setOpen(null)}><RecipeView r={open} clientId={p.id} onLogged={reload} /></Modal>}
    </>
  )
}
